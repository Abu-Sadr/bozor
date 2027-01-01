import type {
  DealOffer,
  DirectMessage,
  FirmDealProposal,
  FirmDecision,
  GameState,
  PlayerPurchaseOrder,
  RoomSettings
} from '../engine/types';
import { buildInitialRoomState, migrateGameState } from './localTransport';
import { ensureAnonSession, getSupabaseClient } from './supabaseClient';
import type { PublicRoomSummary, RoomTransport, TransportMessage } from './types';

export class SupabaseFunctionError extends Error {
  constructor(functionName: string, message: string, readonly status?: number, readonly detail = message) {
    super(`Supabase ${functionName} failed: ${message}`);
  }
}

export class RoomCreationError extends Error {
  constructor(readonly stage: 'session' | 'state' | 'request', readonly status?: number, readonly nameRejected = false) {
    super('Online room creation failed at ' + stage);
  }
}

export class SupabaseTransport implements RoomTransport {
  async heartbeatRoom(roomCode: string, playerId: string): Promise<void> {
    await this.invoke('resolve-round', { action: 'presence_heartbeat', roomCode, playerId });
  }

  async listPublicRooms(): Promise<PublicRoomSummary[]> {
    const { data, error } = await this.requireClient().rpc('list_public_rooms');
    if (error) throw new Error(`Unable to load public rooms: ${error.message}`);
    if (!Array.isArray(data)) return [];
    return data.flatMap((row: Record<string, unknown>) => {
      if (
        typeof row.room_code !== 'string' || typeof row.room_name !== 'string' ||
        typeof row.city_id !== 'string' || typeof row.industry_id !== 'string' ||
        typeof row.case_id !== 'string' ||
        typeof row.current_round !== 'number' || typeof row.total_rounds !== 'number' ||
        typeof row.phase !== 'string' || typeof row.firm_count !== 'number' ||
        typeof row.human_players !== 'number' || typeof row.updated_at !== 'string'
      ) return [];
      return [{
        roomCode: row.room_code, roomName: row.room_name, cityId: row.city_id,
        industryId: row.industry_id, caseId: row.case_id, currentRound: row.current_round,
        totalRounds: row.total_rounds, phase: row.phase, firmCount: row.firm_count,
        humanPlayers: row.human_players, updatedAt: row.updated_at
      }];
    });
  }

  private requireClient() {
    const sb = getSupabaseClient();
    if (!sb) {
      throw new Error('Supabase env vars (VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY) are missing.');
    }
    return sb;
  }

  private async invoke<T>(
    functionName: string,
    body: Record<string, unknown>
  ): Promise<T> {
    const { data, error } = await this.requireClient().functions.invoke<T>(functionName, { body });
    if (error) {
      const status = error.context instanceof Response ? error.context.status : undefined;
      let detail = error.message;
      if (error.context instanceof Response) {
        try { detail += ' ' + await error.context.clone().text(); } catch { /* response body is unavailable */ }
      }
      throw new SupabaseFunctionError(functionName, error.message, status, detail);
    }
    if (data === null) {
      throw new Error(`Supabase ${functionName} returned an empty response.`);
    }
    return data;
  }

  async createRoom(
    settings: RoomSettings,
    hostPlayerId: string,
    hostName: string,
    hostFirmName: string
  ): Promise<GameState> {
    let uid: string;
    try {
      uid = await ensureAnonSession();
    } catch {
      throw new RoomCreationError('session');
    }
    let initialState: GameState;
    try {
      initialState = buildInitialRoomState(settings, hostPlayerId, hostName, hostFirmName);
    } catch {
      throw new RoomCreationError('state');
    }
    try {
      const data = await this.invoke<{ state: GameState }>('resolve-round', {
        action: 'create_room',
        authUserId: uid,
        initialState
      });
      if (!data.state) throw new RoomCreationError('request');
      return data.state;
    } catch (error) {
      const nameRejected = error instanceof SupabaseFunctionError && /prohibited_language|invalid_display_name/i.test(error.detail);
      throw new RoomCreationError('request', error instanceof SupabaseFunctionError ? error.status : undefined, nameRejected);
    }
  }

  async join(
    roomCode: string,
    playerId: string,
    playerName: string,
    firmName: string
  ): Promise<GameState | null> {
    const uid = await ensureAnonSession();

    let data: { state: GameState };
    try {
      data = await this.invoke<{ state: GameState }>('resolve-round', {
        action: 'join_room',
        roomCode,
        authUserId: uid,
        playerId,
        playerName,
        firmName
      });
    } catch (error) {
      if (error instanceof SupabaseFunctionError && error.status === 404) return null;
      throw error;
    }

    if (!data.state) {
      throw new Error('Supabase joined the room without returning its game state.');
    }
    return migrateGameState(data.state);
  }

  async submitDecision(
    roomCode: string,
    playerId: string,
    decision: FirmDecision,
    forceAdvance = false
  ): Promise<GameState> {
    const data = await this.invoke<{ state: GameState }>('resolve-round', {
        action: 'submit_decision',
        roomCode,
        playerId,
        decision,
        forceAdvance
    });
    const state = migrateGameState(data.state);
    if (!state) {
      throw new Error('Supabase accepted the business decision without returning valid room state.');
    }
    return state;
  }

  async updateLiveDecision(
    roomCode: string,
    playerId: string,
    decision: FirmDecision
  ): Promise<void> {
    await this.invoke('resolve-round', {
      action: 'live_decision',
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
    await this.invoke('resolve-round', {
        action: 'submit_purchases',
        roomCode,
        playerId,
        purchases
    });
  }

  async sendDirectMessage(roomCode: string, message: DirectMessage): Promise<void> {
    await this.invoke('resolve-round', {
        action: 'direct_message',
        roomCode,
        message
    });
  }

  async sendFirmDealProposal(
    roomCode: string,
    proposal: FirmDealProposal,
    senderPlayerId: string
  ): Promise<void> {
    await this.invoke('respond-deal', {
      action: 'create_firm_proposal',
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
    await this.invoke('respond-deal', {
      action: 'respond_firm_proposal',
      roomCode,
      proposalId,
      responderPlayerId,
      accepted
    });
  }

  async sendDealOffer(roomCode: string, offer: DealOffer): Promise<void> {
    await this.invoke('respond-deal', {
        action: 'create_offer',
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
    await this.invoke('respond-deal', {
        action: 'respond_offer',
        roomCode,
        offerId,
        responderId,
        accepted
    });
  }

  async resolveRoundRemote(roomCode: string): Promise<GameState | null> {
    const data = await this.invoke<{ state: GameState }>('resolve-round', {
      action: 'resolve_round',
      roomCode
    });
    if (!data.state) {
      throw new Error('Supabase resolved the round without returning its game state.');
    }
    return migrateGameState(data.state);
  }

  async advanceRoundRemote(roomCode: string, playerId: string): Promise<GameState | null> {
    const data = await this.invoke<{ state: GameState }>('resolve-round', {
      action: 'next_round',
      roomCode,
      playerId
    });
    if (!data.state) {
      throw new Error('Supabase advanced the round without returning its game state.');
    }
    return migrateGameState(data.state);
  }

  async updateBotLiveDecisionsRemote(
    roomCode: string,
    hostPlayerId: string
  ): Promise<GameState | null> {
    const data = await this.invoke<{ state: GameState }>('resolve-round', {
      action: 'update_bot_decisions',
      roomCode,
      hostPlayerId
    });
    if (!data.state) {
      throw new Error('Supabase updated bot decisions without returning valid room state.');
    }
    return migrateGameState(data.state);
  }

  async sendMessage(msg: TransportMessage): Promise<void> {
    this.requireClient();
    let action: string;
    let payload: Record<string, unknown>;
    if (msg.type === 'SADAQA_SUBMIT') {
      action = 'sadaqa_submit';
      payload = { playerId: msg.playerId, amount: msg.amount };
    } else if (msg.type === 'ZAKAT_PAY') {
      action = 'zakat_pay';
      payload = { playerId: msg.playerId, amount: msg.amount };
    } else if (msg.type === 'MUHTASIB_SIGNAL') {
      action = 'muhtasib_signal';
      payload = {
        reporterPlayerId: msg.reporterPlayerId,
        targetFirmId: msg.targetFirmId,
        reason: msg.reason
      };
    } else if (msg.type === 'ELECTION_VOTE') {
      action = 'election_vote';
      payload = {
        voterPlayerId: msg.voterPlayerId,
        candidatePlayerId: msg.candidatePlayerId
      };
    } else if (msg.type === 'FINALIZE_ELECTION') {
      action = 'finalize_election';
      payload = {};
    } else if (msg.type === 'NEXT_ROUND_READY') {
      action = 'next_round';
      payload = { playerId: msg.playerId };
    } else if (msg.type === 'RESTART_READY') {
      action = 'restart_game';
      payload = { playerId: msg.playerId };
    } else if (msg.type === 'LEAVE_ROOM') {
      action = 'leave_room';
      payload = { playerId: msg.playerId };
    } else if (msg.type === 'MAYOR_POLICY') {
      action = 'mayor_policy';
      payload = { playerId: msg.playerId, proposed: msg.proposed };
    } else if (msg.type === 'TEACHER_CONTROL') {
      action = 'teacher_control';
      payload = { isPaused: msg.isPaused, shock: msg.shock };
    } else if (msg.type === 'BANK_ACTION') {
      action = 'bank_action';
      payload = { playerId: msg.playerId, payload: msg.payload };
    } else {
      throw new Error(`Online transport does not support ${msg.type}.`);
    }
    await this.invoke('resolve-round', { action, roomCode: msg.roomCode, ...payload });
  }

  broadcastState(_state: GameState): void {
    // Authoritative state is broadcast by Postgres Realtime from server
  }

  subscribe(
    roomCode: string,
    onUpdate: (state: GameState) => void,
    onMessage?: (msg: TransportMessage) => void,
    onError?: (error: Error) => void
  ): () => void {
    const sb = getSupabaseClient();
    if (!sb) return () => {};

    let channel: ReturnType<typeof sb.channel> | null = null;
    let cancelled = false;
    void (async () => {
      const { data: room, error: roomError } = await sb
        .from('rooms')
        .select('id')
        .eq('room_code', roomCode)
        .single();
      if (cancelled) return;
      if (roomError || !room) {
        onError?.(roomError ?? new Error('Realtime room lookup failed.'));
        return;
      }

      const roomId = room.id;
      channel = sb
        .channel(`room_${roomCode}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'rooms',
            filter: `room_code=eq.${roomCode}`
          },
          (payload) => {
            const snapshot = (payload.new as { state_snapshot?: unknown }).state_snapshot;
            const migrated = migrateGameState(snapshot);
            if (migrated) onUpdate(migrated);
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'direct_messages',
            filter: `room_id=eq.${roomId}`
          },
          (payload) => {
            const row = payload.new as Record<string, unknown>;
            const createdAt =
              typeof row.created_at === 'string' ? Date.parse(row.created_at) : Number.NaN;
            if (
              typeof row.id !== 'string' ||
              typeof row.round !== 'number' ||
              typeof row.sender_client_id !== 'string' ||
              typeof row.recipient_client_id !== 'string' ||
              typeof row.body !== 'string' ||
              !Number.isFinite(createdAt)
            ) {
              return;
            }
            const message: DirectMessage = {
              id:
                typeof row.client_message_id === 'string'
                  ? row.client_message_id
                  : row.id,
              roomCode,
              round: row.round,
              fromPlayerId: row.sender_client_id,
              toPlayerId: row.recipient_client_id,
              text: row.body,
              createdAt
            };
            onMessage?.({ type: 'DIRECT_MESSAGE_SYNC', roomCode, message });
          }
        )
        .on(
          'postgres_changes',
          {
            event: '*',
            schema: 'public',
            table: 'deal_proposals',
            filter: `room_id=eq.${roomId}`
          },
          (payload) => {
            if (payload.eventType === 'DELETE') {
              const oldRow = payload.old as Record<string, unknown>;
              if (typeof oldRow.id === 'string') {
                onMessage?.({
                  type: 'FIRM_DEAL_PROPOSAL_REMOVED',
                  roomCode,
                  proposalId: oldRow.id
                });
              }
              return;
            }
            const row = payload.new as Record<string, unknown>;
            if (
              typeof row.id !== 'string' ||
              typeof row.round !== 'number' ||
              typeof row.from_firm_id !== 'string' ||
              typeof row.to_firm_id !== 'string' ||
              typeof row.kind !== 'string' ||
              typeof row.terms_summary !== 'string' ||
              !['merger', 'acquisition', 'mudaraba_partner', 'custom_agreement'].includes(row.kind) ||
              !['pending', 'accepted', 'rejected'].includes(String(row.status))
            ) {
              return;
            }
            const amount = row.amount === null ? undefined : Number(row.amount);
            if (amount !== undefined && (!Number.isSafeInteger(amount) || amount < 0)) return;
            const proposal: FirmDealProposal = {
              id: row.id,
              round: row.round,
              fromFirmId: row.from_firm_id,
              toFirmId: row.to_firm_id,
              kind: row.kind as FirmDealProposal['kind'],
              termsSummary: row.terms_summary,
              amount,
              status: row.status as FirmDealProposal['status']
            };
            onMessage?.({ type: 'FIRM_DEAL_PROPOSAL_SYNC', roomCode, proposal });
          }
        )
        .subscribe((status, error) => {
          if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
            onError?.(error ?? new Error(`Realtime subscription ${status.toLowerCase()}.`));
          }
        });
    })().catch((error: unknown) => {
      if (!cancelled) {
        onError?.(error instanceof Error ? error : new Error('Realtime subscription failed.'));
      }
    });
    return () => {
      cancelled = true;
      if (channel) void sb.removeChannel(channel);
    };
  }
}

export const supabaseTransport = new SupabaseTransport();
