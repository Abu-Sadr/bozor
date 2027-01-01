import type {
  DealOffer,
  DirectMessage,
  FirmDealProposal,
  BankActionPayload,
  FirmDecision,
  GameState,
  HokimPolicy,
  MarketEvent,
  PlayerPurchaseOrder,
  RoomSettings
} from '../engine/types';

export type { BankActionPayload } from '../engine/types';

export interface PublicRoomSummary {
  roomCode: string;
  roomName: string;
  cityId: string;
  industryId: string;
  caseId: string;
  currentRound: number;
  totalRounds: number;
  phase: string;
  firmCount: number;
  humanPlayers: number;
  updatedAt: string;
}

export type TransportMessage =
  | { type: 'STATE_SYNC'; state: GameState }
  | { type: 'JOIN_REQUEST'; roomCode: string; playerId: string; playerName: string; firmName: string }
  | { type: 'LIVE_DECISION'; roomCode: string; playerId: string; decision: FirmDecision }
  | { type: 'DECISION_SUBMIT'; roomCode: string; playerId: string; decision: FirmDecision }
  | { type: 'CONSUMER_SUBMIT'; roomCode: string; playerId: string; purchases: PlayerPurchaseOrder[] }
  | { type: 'SADAQA_SUBMIT'; roomCode: string; playerId: string; amount: number }
  | { type: 'BANK_ACTION'; roomCode: string; playerId: string; payload: BankActionPayload }
  | { type: 'ZAKAT_PAY'; roomCode: string; playerId: string; amount: number }
  | { type: 'DIRECT_MESSAGE'; roomCode: string; message: DirectMessage }
  | { type: 'DIRECT_MESSAGE_SYNC'; roomCode: string; message: DirectMessage }
  | { type: 'DEAL_OFFER'; roomCode: string; offer: DealOffer }
  | { type: 'DEAL_RESPONSE'; roomCode: string; offerId: string; responderId: string; accepted: boolean }
  | { type: 'FIRM_DEAL_PROPOSAL'; roomCode: string; proposal: FirmDealProposal; senderPlayerId: string }
  | { type: 'FIRM_DEAL_RESPONSE'; roomCode: string; proposalId: string; responderPlayerId: string; accepted: boolean }
  | { type: 'FIRM_DEAL_PROPOSAL_SYNC'; roomCode: string; proposal: FirmDealProposal }
  | { type: 'FIRM_DEAL_PROPOSAL_REMOVED'; roomCode: string; proposalId: string }
  | { type: 'MUHTASIB_SIGNAL'; roomCode: string; reporterPlayerId: string; targetFirmId: string; reason: string }
  | { type: 'ELECTION_VOTE'; roomCode: string; voterPlayerId: string; candidatePlayerId: string }
  | { type: 'FINALIZE_ELECTION'; roomCode: string }
  | { type: 'NEXT_ROUND_READY'; roomCode: string; playerId: string }
  | { type: 'RESTART_READY'; roomCode: string; playerId: string }
  | { type: 'LEAVE_ROOM'; roomCode: string; playerId: string }
  | { type: 'MAYOR_POLICY'; roomCode: string; playerId: string; proposed: Partial<HokimPolicy> }
  | { type: 'TEACHER_CONTROL'; roomCode: string; isPaused?: boolean; shock?: MarketEvent | null };

export interface RoomTransport {
  listPublicRooms(): Promise<PublicRoomSummary[]>;
  heartbeatRoom(roomCode: string, playerId: string): Promise<void>;
  createRoom(settings: RoomSettings, hostPlayerId: string, hostName: string, hostFirmName: string): Promise<GameState>;
  join(roomCode: string, playerId: string, playerName: string, firmName: string): Promise<GameState | null>;
  submitDecision(
    roomCode: string,
    playerId: string,
    decision: FirmDecision,
    forceAdvance?: boolean
  ): Promise<void | GameState>;
  updateLiveDecision(roomCode: string, playerId: string, decision: FirmDecision): Promise<void>;
  updateBotLiveDecisionsRemote?(
    roomCode: string,
    hostPlayerId: string
  ): Promise<GameState | null>;
  submitConsumerAction(roomCode: string, playerId: string, purchases: PlayerPurchaseOrder[]): Promise<void>;
  sendDirectMessage(roomCode: string, message: DirectMessage): Promise<void>;
  sendFirmDealProposal(
    roomCode: string,
    proposal: FirmDealProposal,
    senderPlayerId: string
  ): Promise<void>;
  respondFirmDealProposal(
    roomCode: string,
    proposalId: string,
    responderPlayerId: string,
    accepted: boolean
  ): Promise<void>;
  sendDealOffer(roomCode: string, offer: DealOffer): Promise<void>;
  respondDealOffer(roomCode: string, offerId: string, responderId: string, accepted: boolean): Promise<void>;
  resolveRoundRemote?(roomCode: string): Promise<GameState | null>;
  advanceRoundRemote?(roomCode: string, playerId: string): Promise<GameState | null>;
  sendMessage(msg: TransportMessage): Promise<void>;
  broadcastState(state: GameState): void;
  subscribe(
    roomCode: string,
    onUpdate: (state: GameState) => void,
    onMessage?: (msg: TransportMessage) => void,
    onError?: (error: Error) => void
  ): () => void;
}
