import { normalizeRoomTiming, roundDurationMs } from '../engine/constants';
import { normalizeDirectMessage } from '../engine/directMessages';
import { buildInitialRoomState } from '../engine/roomLifecycle';
export { buildInitialRoomState } from '../engine/roomLifecycle';
import type {
  DealOffer,
  DirectMessage,
  FirmDealProposal,
  FirmDecision,
  GameState,
  PlayerPurchaseOrder,
  RoomSettings
} from '../engine/types';
import type { PublicRoomSummary, RoomTransport, TransportMessage } from './types';

const ROOM_STORAGE_PREFIX = 'bozor_room_v1_';
const CHANNEL_NAME = 'bozor_local_transport_v1';

export function migrateGameState(raw: unknown): GameState | null {
  if (!raw || typeof raw !== 'object') return null;
  const record = raw as Record<string, unknown>;
  const candidate = raw as Partial<GameState>;
  if (!candidate.settings || !candidate.firms || !candidate.players) {
    return null;
  }
  const directMessages = Array.isArray(record.directMessages)
    ? record.directMessages.flatMap((message) => {
        const normalized = normalizeDirectMessage(message, candidate.settings!.roomCode);
        return normalized ? [normalized] : [];
      })
    : [];
  const dealProposals = Array.isArray(record.dealProposals)
    ? (record.dealProposals as FirmDealProposal[])
    : [];
  return {
    ...(candidate as GameState),
    schemaVersion: 1,
    phaseDeadlineMs:
      candidate.phaseDeadlineMs ??
      (candidate.phase === 'business' || candidate.phase === 'consumer'
        ? Date.now() + roundDurationMs(candidate.settings.timerSeconds)
        : null),
    settings: {
      ...candidate.settings,
      ...normalizeRoomTiming(candidate.settings),
      electionsEnabled: candidate.settings.electionsEnabled ?? false
    },
    pendingSadaqa: candidate.pendingSadaqa ?? [],
    pendingBankLedger: candidate.pendingBankLedger ?? [],
    dealOffers: candidate.dealOffers ?? [],
    directMessages,
    dealProposals,
    muhtasibReports: candidate.muhtasibReports ?? [],
    activeEvents: candidate.activeEvents ?? [],
    mayorHistory: candidate.mayorHistory ?? [],
    nextRoundReadyPlayerIds: candidate.nextRoundReadyPlayerIds ?? [],
    restartReadyPlayerIds: candidate.restartReadyPlayerIds ?? [],
    eventLog: candidate.eventLog ?? []
  };
}

export class LocalTransport implements RoomTransport {
  private channel: BroadcastChannel | null = null;

  async heartbeatRoom(_roomCode: string, _playerId: string): Promise<void> {
    // Local rooms use BroadcastChannel and have no server presence record.
  }

  async listPublicRooms(): Promise<PublicRoomSummary[]> {
    return [];
  }

  private getChannel(): BroadcastChannel | null {
    if (typeof BroadcastChannel === 'undefined') return null;
    if (!this.channel) {
      this.channel = new BroadcastChannel(CHANNEL_NAME);
    }
    return this.channel;
  }

  private saveRoom(state: GameState): void {
    try {
      localStorage.setItem(
        `${ROOM_STORAGE_PREFIX}${state.settings.roomCode}`,
        JSON.stringify(state)
      );
    } catch {
      // Ignore storage quota errors
    }
  }

  public loadRoom(roomCode: string): GameState | null {
    try {
      const raw = localStorage.getItem(`${ROOM_STORAGE_PREFIX}${roomCode}`);
      if (!raw) return null;
      return migrateGameState(JSON.parse(raw));
    } catch {
      return null;
    }
  }

  async sendMessage(msg: TransportMessage): Promise<void> {
    this.getChannel()?.postMessage(msg);
  }

  async createRoom(
    settings: RoomSettings,
    hostPlayerId: string,
    hostName: string,
    hostFirmName: string
  ): Promise<GameState> {
    const state = buildInitialRoomState(settings, hostPlayerId, hostName, hostFirmName);
    this.saveRoom(state);
    this.broadcastState(state);
    return state;
  }

  async join(
    roomCode: string,
    playerId: string,
    playerName: string,
    firmName: string
  ): Promise<GameState | null> {
    const existing = this.loadRoom(roomCode);
    if (!existing) return null;

    this.sendMessage({
      type: 'JOIN_REQUEST',
      roomCode,
      playerId,
      playerName,
      firmName
    });

    const alreadyIn = existing.players.some((p) => p.id === playerId);
    if (alreadyIn) return existing;

    const botIndex = existing.players.findIndex((p) => p.isBot);
    if (botIndex >= 0) {
      const botPlayer = existing.players[botIndex];
      const nextPlayers = existing.players.map((p, idx) =>
        idx === botIndex ? { ...p, id: playerId, name: playerName, isBot: false } : p
      );
      const nextFirms = existing.firms.map((f) =>
        f.id === botPlayer.firmId
          ? { ...f, ownerId: playerId, name: firmName, isBot: false, botPersonality: undefined }
          : f
      );
      const joinedState: GameState = {
        ...existing,
        players: nextPlayers,
        firms: nextFirms
      };
      this.saveRoom(joinedState);
      this.broadcastState(joinedState);
      return joinedState;
    }
    return existing;
  }

  async submitDecision(
    roomCode: string,
    playerId: string,
    decision: FirmDecision
  ): Promise<void> {
    this.sendMessage({
      type: 'DECISION_SUBMIT',
      roomCode,
      playerId,
      decision
    });
  }

  async updateLiveDecision(
    roomCode: string,
    playerId: string,
    decision: FirmDecision
  ): Promise<void> {
    this.sendMessage({
      type: 'LIVE_DECISION',
      roomCode,
      playerId,
      decision
    });
  }

  async submitConsumerAction(
    roomCode: string,
    playerId: string,
    purchases: PlayerPurchaseOrder[]
  ): Promise<void> {
    this.sendMessage({
      type: 'CONSUMER_SUBMIT',
      roomCode,
      playerId,
      purchases
    });
  }

  async sendDirectMessage(roomCode: string, message: DirectMessage): Promise<void> {
    this.sendMessage({
      type: 'DIRECT_MESSAGE',
      roomCode,
      message
    });
  }

  async sendFirmDealProposal(
    roomCode: string,
    proposal: FirmDealProposal,
    senderPlayerId: string
  ): Promise<void> {
    this.sendMessage({
      type: 'FIRM_DEAL_PROPOSAL',
      roomCode,
      proposal,
      senderPlayerId
    });
  }

  async respondFirmDealProposal(
    roomCode: string,
    proposalId: string,
    responderPlayerId: string,
    accepted: boolean
  ): Promise<void> {
    this.sendMessage({
      type: 'FIRM_DEAL_RESPONSE',
      roomCode,
      proposalId,
      responderPlayerId,
      accepted
    });
  }

  async sendDealOffer(roomCode: string, offer: DealOffer): Promise<void> {
    this.sendMessage({
      type: 'DEAL_OFFER',
      roomCode,
      offer
    });
  }

  async respondDealOffer(
    roomCode: string,
    offerId: string,
    responderId: string,
    accepted: boolean
  ): Promise<void> {
    this.sendMessage({
      type: 'DEAL_RESPONSE',
      roomCode,
      offerId,
      responderId,
      accepted
    });
  }

  broadcastState(state: GameState): void {
    this.saveRoom(state);
    this.sendMessage({ type: 'STATE_SYNC', state });
  }

  subscribe(
    roomCode: string,
    onUpdate: (state: GameState) => void,
    onMessage?: (msg: TransportMessage) => void,
    _onError?: (error: Error) => void
  ): () => void {
    const ch = this.getChannel();
    const handleBc = (event: MessageEvent<TransportMessage>) => {
      const msg = event.data;
      if (!msg) return;
      if (msg.type === 'STATE_SYNC' && msg.state.settings.roomCode === roomCode) {
        onUpdate(msg.state);
      } else if ('roomCode' in msg && msg.roomCode === roomCode) {
        onMessage?.(msg);
      }
    };

    const handleStorage = (event: StorageEvent) => {
      if (event.key === `${ROOM_STORAGE_PREFIX}${roomCode}` && event.newValue) {
        try {
          const parsed = migrateGameState(JSON.parse(event.newValue));
          if (parsed) onUpdate(parsed);
        } catch {
          // ignore
        }
      }
    };

    ch?.addEventListener('message', handleBc);
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', handleStorage);
    }

    return () => {
      ch?.removeEventListener('message', handleBc);
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', handleStorage);
      }
    };
  }
}

export const localTransport = new LocalTransport();
