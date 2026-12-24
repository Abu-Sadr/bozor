import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { CITIES } from '../data/cities';
import { getEffectiveCityIndustry } from '../data/industries';
import { applyBankAction } from '../engine/bankActions';
import { decideBotFirmMove, updateBotLiveDecisions as calculateBotLiveDecisions } from '../engine/bots';
import {
  advanceRoomRoundIfReady,
  castRoomElectionVote,
  completeElection,
  createElectionForNextRound,
  markPlayerLeftRoom,
  markRoomReadyForNextRound,
  markRoomReadyForRestart
} from '../engine/roomLifecycle';
import { getEffectivePrice } from '../engine/demand';
import { isRoundTimerExpired } from '../engine/timer';
import {
  canRequestQardAlHasan,
  createIjaraContract,
  createMudarabaBusinessContract,
  createMurabahaContract,
  createQardAlHasanContract,
  createRahnPledge,
  createSalamContract
} from '../engine/islamicBank';
import { assertLedgerBalanced, createLedgerTx } from '../engine/ledger';
import { containsProhibitedDealTerms } from '../engine/dealProposals';
import {
  evaluateBotDealResponse,
  executeBuyoutDeal,
  executeMusharakaDeal,
  executeP2pMudarabaDeal,
  forecastMnaImpact
} from '../engine/mna';
import { generateRoundEvent } from '../engine/muhtasib';
import {
  applyMayorPolicyConstraints
} from '../engine/politics';
import { resolveRound } from '../engine/round';
import type {
  CityId,
  DealOffer,
  DealOfferKind,
  DirectMessage,
  FirmDealProposal,
  FirmDealProposalKind,
  FirmDecision,
  GameState,
  HokimPolicy,
  Language,
  MarketEvent,
  PlayerPurchaseOrder,
  RoomSettings,
  ThemeMode
} from '../engine/types';
import { getActiveTransport } from '../transport';
import { localTransport } from '../transport/localTransport';
import { isSupabaseConfigured } from '../transport/supabaseClient';
import type { BankActionPayload, TransportMessage } from '../transport/types';

export type AppRoute =
  | 'sandbox'
  | 'lobby'
  | 'game'
  | 'bank'
  | 'zakat'
  | 'teacher'
  | 'halal'
  | 'mayor'
  | 'settings';

export interface SandboxPresetDraft {
  cityId: CityId;
  fixedCost: number;
  avc: number;
  price: number;
  quantity: number;
  advertising: number;
}

let uidSeq = 0;
function nextUid(prefix: string): string {
  uidSeq += 1;
  return `${prefix}_${Date.now()}_${uidSeq}_${Math.random().toString(36).slice(2, 6)}`;
}

function isValidFirmDealProposal(
  proposal: FirmDealProposal,
  state: GameState,
  senderPlayerId: string
): boolean {
  const fromFirm = state.firms.find((firm) => firm.id === proposal.fromFirmId);
  const toFirm = state.firms.find((firm) => firm.id === proposal.toFirmId);
  const sender = state.players.find((player) => player.id === senderPlayerId);
  const validKind = [
    'merger',
    'acquisition',
    'mudaraba_partner',
    'custom_agreement'
  ].includes(proposal.kind);
  const validAmount =
    proposal.amount === undefined ||
    (Number.isSafeInteger(proposal.amount) && proposal.amount >= 0);
  const mudarabaAmountValid =
    proposal.kind !== 'mudaraba_partner' ||
    (Number.isSafeInteger(proposal.amount) && (proposal.amount ?? 0) > 0);
  return Boolean(
    validKind &&
    typeof proposal.id === 'string' &&
    proposal.id.length > 0 &&
    proposal.id.length <= 120 &&
    proposal.round === state.currentRound &&
      proposal.status === 'pending' &&
      proposal.fromFirmId !== proposal.toFirmId &&
      sender &&
      !sender.isBot &&
      fromFirm?.ownerId === senderPlayerId &&
      fromFirm.status === 'active' &&
      toFirm?.status === 'active' &&
      typeof proposal.termsSummary === 'string' &&
      proposal.termsSummary.trim().length > 0 &&
      proposal.termsSummary.trim().length <= 500 &&
      !containsProhibitedDealTerms(proposal.termsSummary) &&
      validAmount &&
      mudarabaAmountValid
  );
}

function reportRemoteFailure(action: Promise<unknown>, onFailure: () => void): void {
  void action.catch((error: unknown) => {
    console.error('Online action failed', error);
    onFailure();
  });
}

function normalizeLiveDecision(
  gs: GameState,
  playerId: string,
  decision: FirmDecision
): FirmDecision | null {
  if (!decision) return null;
  const player = gs.players.find((item) => item.id === playerId);
  const firm = gs.firms.find((item) => item.id === decision.firmId);
  if (
    !player ||
    !firm ||
    player.firmId !== firm.id ||
    firm.status !== 'active' ||
    (gs.phase !== 'business' && gs.phase !== 'consumer') ||
    gs.isPaused ||
    isRoundTimerExpired(gs.phaseDeadlineMs) ||
    !Number.isSafeInteger(decision.price) ||
    !Number.isSafeInteger(decision.quantity) ||
    !Number.isSafeInteger(decision.advertising) ||
    !Number.isFinite(decision.quality) ||
    (decision.forecastUnits !== undefined && !Number.isFinite(decision.forecastUnits)) ||
    (decision.forecastProfit !== undefined && !Number.isFinite(decision.forecastProfit))
  ) {
    return null;
  }
  return {
    ...decision,
    price: getEffectivePrice(decision.price, gs.policy),
    quantity: Math.max(0, Math.round(decision.quantity)),
    advertising: Math.max(0, Math.round(decision.advertising))
  };
}

function dispatchRemoteBankAction(
  roomCode: string,
  playerId: string,
  payload: BankActionPayload,
  onFailure: () => void
): void {
  reportRemoteFailure(
    getActiveTransport(true).sendMessage({ type: 'BANK_ACTION', roomCode, playerId, payload }),
    onFailure
  );
}

function generateBotChatReply(
  gs: GameState,
  botPlayerId: string,
  incomingText: string,
  lang: Language
): string {
  const botFirm = gs.firms.find((f) => f.ownerId === botPlayerId);
  if (!botFirm) return 'OK.';
  const lower = incomingText.toLowerCase();
  if (lower.includes('цен') || lower.includes('narx') || lower.includes('price')) {
    return lang === 'uz'
      ? `${botFirm.name}: narx bozor va xarajatga qarab belgilanadi. Halol raqobat tarafdorimiz.`
      : `${botFirm.name}: ориентируемся на спрос и свои издержки, придерживаемся честной конкуренции.`;
  }
  if (lower.includes('слиян') || lower.includes('выкуп') || lower.includes('musharaka') || lower.includes('sotib')) {
    return lang === 'uz'
      ? `${botFirm.name}: rasmiy taklif yuboring, iqtisodiy qiymatini hisoblab «Ha/Yo'q» javob beramiz.`
      : `${botFirm.name}: направьте официальную оферту — оценим справедливую стоимость и дадим ответ «Да/Нет».`;
  }
  return lang === 'uz'
    ? `${botFirm.name}: xabar olindi. Joriy zaxira: ${botFirm.inventory} dona.`
    : `${botFirm.name}: сообщение получено. Текущий остаток на складе: ${botFirm.inventory} ед.`;
}

function applyDealOfferOnHost(gs: GameState, offer: DealOffer): GameState {
  const existing = gs.dealOffers ?? [];
  const hasActiveBetweenPair = existing.some(
    (o) =>
      o.status === 'pending' &&
      ((o.fromFirmId === offer.fromFirmId && o.toFirmId === offer.toFirmId) ||
        (o.fromFirmId === offer.toFirmId && o.toFirmId === offer.fromFirmId))
  );
  if (hasActiveBetweenPair) return gs;

  const targetPlayer = gs.players.find((p) => p.id === offer.toPlayerId);
  if (!targetPlayer) return gs;

  const withOffer: GameState = {
    ...gs,
    dealOffers: [...existing, offer]
  };

  if (targetPlayer.isBot) {
    const evalRes = evaluateBotDealResponse(offer, withOffer);
    if (!evalRes.accepted) {
      return {
        ...withOffer,
        dealOffers: (withOffer.dealOffers ?? []).map((o) =>
          o.id === offer.id
            ? { ...o, status: 'rejected' as const, responseNote: evalRes.reason }
            : o
        )
      };
    }
    const execRes =
      offer.kind === 'buyout'
        ? executeBuyoutDeal(withOffer, offer, nextUid('mna_buy'))
        : offer.kind === 'musharaka'
          ? executeMusharakaDeal(withOffer, offer, nextUid('mna_mush'))
          : executeP2pMudarabaDeal(withOffer, offer, nextUid('mna_mud'));

    if (execRes.error) {
      return {
        ...withOffer,
        dealOffers: (withOffer.dealOffers ?? []).map((o) =>
          o.id === offer.id
            ? { ...o, status: 'rejected' as const, responseNote: execRes.error }
            : o
        )
      };
    }
    return {
      ...execRes.nextState,
      dealOffers: (execRes.nextState.dealOffers ?? []).map((o) =>
        o.id === offer.id ? { ...o, responseNote: evalRes.reason } : o
      )
    };
  }

  return withOffer;
}

function applyBankActionOnHost(
  gs: GameState,
  actorPlayerId: string,
  payload: BankActionPayload
): { nextState: GameState | null; errorKey: string | null } {
  if (gs.phase !== 'business' && gs.phase !== 'consumer') {
    return { nextState: null, errorKey: 'game_phase_report' };
  }
  const actor = gs.players.find((p) => p.id === actorPlayerId);
  const firm = gs.firms.find((f) => f.id === actor?.firmId);
  if (!actor || !firm) return { nextState: null, errorKey: null };
  const effCity = getEffectiveCityIndustry(gs.settings.cityId, gs.settings.industryId ?? 'bakery');
  const pendingLedger = gs.pendingBankLedger ?? [];

  if (payload.kind === 'murabaha') {
    if (firm.status !== 'active') return { nextState: null, errorKey: 'bank_qard_err_bankrupt' };
    const contract = createMurabahaContract(
      nextUid(`mur_r${gs.currentRound}`),
      firm.id,
      gs.currentRound,
      payload.units,
      effCity.avc,
      payload.installments,
      gs.policy
    );
    if (gs.treasuryBalance < contract.supplierCost) {
      return { nextState: null, errorKey: 'bank_err_treasury_low' };
    }
    const tx = createLedgerTx(
      nextUid(`tx_mur_buy_r${gs.currentRound}`),
      gs.currentRound,
      'murabaha_purchase',
      `Murabaha: bank purchased ${contract.units} raw units for ${firm.name}`,
      'ext:treasury',
      'ext:suppliers',
      contract.supplierCost
    );
    if (!tx) return { nextState: null, errorKey: null };
    assertLedgerBalanced([tx]);
    return {
      errorKey: null,
      nextState: {
        ...gs,
        treasuryBalance: gs.treasuryBalance - contract.supplierCost,
        pendingBankLedger: [...pendingLedger, tx],
        firms: gs.firms.map((f) =>
          f.id === firm.id
            ? {
                ...f,
                inventory: f.inventory + contract.units,
                murabahaContracts: [...f.murabahaContracts, contract]
              }
            : f
        )
      }
    };
  }

  if (payload.kind === 'mudaraba_biz') {
    if (firm.status !== 'active') return { nextState: null, errorKey: 'bank_qard_err_bankrupt' };
    const safeAmt = Math.max(100_000, Math.round(payload.amount));
    if (gs.treasuryBalance < safeAmt) {
      return { nextState: null, errorKey: 'bank_err_treasury_low' };
    }
    const contract = createMudarabaBusinessContract(
      nextUid(`mud_r${gs.currentRound}`),
      firm.id,
      gs.currentRound,
      safeAmt,
      gs.policy
    );
    const tx = createLedgerTx(
      nextUid(`tx_mud_inv_r${gs.currentRound}`),
      gs.currentRound,
      'mudaraba_invest',
      `Mudaraba capital invested into ${firm.name}`,
      'ext:treasury',
      `firm:${firm.id}`,
      safeAmt
    );
    if (!tx) return { nextState: null, errorKey: null };
    assertLedgerBalanced([tx]);
    return {
      errorKey: null,
      nextState: {
        ...gs,
        treasuryBalance: gs.treasuryBalance - safeAmt,
        pendingBankLedger: [...pendingLedger, tx],
        firms: gs.firms.map((f) =>
          f.id === firm.id
            ? {
                ...f,
                cash: f.cash + safeAmt,
                mudarabaContracts: [...f.mudarabaContracts, contract]
              }
            : f
        )
      }
    };
  }

  if (payload.kind === 'mudaraba_invest') {
    const safeAmt = Math.max(0, Math.round(payload.amount));
    if (safeAmt <= 0 || actor.personalCash < safeAmt) {
      return { nextState: null, errorKey: 'bank_err_wallet_low' };
    }
    const tx = createLedgerTx(
      nextUid(`tx_pmud_in_r${gs.currentRound}`),
      gs.currentRound,
      'mudaraba_invest',
      `${actor.name} invested into Mudaraba account`,
      `player_wallet:${actor.id}`,
      'mudaraba_fund:pool',
      safeAmt
    );
    if (!tx) return { nextState: null, errorKey: null };
    assertLedgerBalanced([tx]);
    return {
      errorKey: null,
      nextState: {
        ...gs,
        mudarabaPoolBalance: gs.mudarabaPoolBalance + safeAmt,
        pendingBankLedger: [...pendingLedger, tx],
        players: gs.players.map((p) =>
          p.id === actor.id
            ? {
                ...p,
                personalCash: p.personalCash - safeAmt,
                mudarabaFundBalance: p.mudarabaFundBalance + safeAmt
              }
            : p
        )
      }
    };
  }

  if (payload.kind === 'mudaraba_withdraw') {
    const safeAmt = Math.min(
      actor.mudarabaFundBalance,
      gs.mudarabaPoolBalance,
      Math.max(0, Math.round(payload.amount))
    );
    if (safeAmt <= 0) {
      return { nextState: null, errorKey: 'bank_err_wallet_low' };
    }
    const tx = createLedgerTx(
      nextUid(`tx_pmud_out_r${gs.currentRound}`),
      gs.currentRound,
      'mudaraba_payout',
      `${actor.name} withdrew from Mudaraba account`,
      'mudaraba_fund:pool',
      `player_wallet:${actor.id}`,
      safeAmt
    );
    if (!tx) return { nextState: null, errorKey: null };
    assertLedgerBalanced([tx]);
    return {
      errorKey: null,
      nextState: {
        ...gs,
        mudarabaPoolBalance: gs.mudarabaPoolBalance - safeAmt,
        pendingBankLedger: [...pendingLedger, tx],
        players: gs.players.map((p) =>
          p.id === actor.id
            ? {
                ...p,
                personalCash: p.personalCash + safeAmt,
                mudarabaFundBalance: p.mudarabaFundBalance - safeAmt
              }
            : p
        )
      }
    };
  }

  if (payload.kind === 'ijara') {
    if (firm.status !== 'active') return { nextState: null, errorKey: 'bank_qard_err_bankrupt' };
    const contract = createIjaraContract(nextUid(`ij_r${gs.currentRound}`), firm.id, gs.currentRound);
    return {
      errorKey: null,
      nextState: {
        ...gs,
        firms: gs.firms.map((f) =>
          f.id === firm.id
            ? { ...f, ijaraContracts: [...(f.ijaraContracts ?? []), contract] }
            : f
        )
      }
    };
  }

  if (payload.kind === 'salam') {
    if (firm.status !== 'active') return { nextState: null, errorKey: 'bank_qard_err_bankrupt' };
    const contract = createSalamContract(
      nextUid(`sal_r${gs.currentRound}`),
      firm.id,
      gs.currentRound,
      payload.units,
      effCity.avc
    );
    if (firm.cash < contract.prepaidAmount) {
      return { nextState: null, errorKey: 'bank_err_wallet_low' };
    }
    const tx = createLedgerTx(
      nextUid(`tx_sal_r${gs.currentRound}`),
      gs.currentRound,
      'salam_prepay',
      `Salam advance payment for ${contract.units} units by ${firm.name}`,
      `firm:${firm.id}`,
      'ext:suppliers',
      contract.prepaidAmount
    );
    if (!tx) return { nextState: null, errorKey: null };
    assertLedgerBalanced([tx]);
    return {
      errorKey: null,
      nextState: {
        ...gs,
        pendingBankLedger: [...pendingLedger, tx],
        firms: gs.firms.map((f) =>
          f.id === firm.id
            ? {
                ...f,
                cash: f.cash - contract.prepaidAmount,
                salamContracts: [...(f.salamContracts ?? []), contract]
              }
            : f
        )
      }
    };
  }

  if (payload.kind === 'rahn') {
    if (firm.status !== 'active' || firm.inventory < payload.units || payload.units <= 0) {
      return { nextState: null, errorKey: 'bank_err_wallet_low' };
    }
    const pledge = createRahnPledge(
      nextUid(`rahn_r${gs.currentRound}`),
      firm.id,
      gs.currentRound,
      payload.units,
      effCity.avc
    );
    return {
      errorKey: null,
      nextState: {
        ...gs,
        firms: gs.firms.map((f) =>
          f.id === firm.id
            ? { ...f, rahnPledges: [...(f.rahnPledges ?? []), pledge] }
            : f
        )
      }
    };
  }

  const eligibility = canRequestQardAlHasan(firm);
  if (!eligibility.allowed) {
    return { nextState: null, errorKey: eligibility.reasonKey };
  }
  const contract = createQardAlHasanContract(
    nextUid(`qard_r${gs.currentRound}`),
    firm.id,
    gs.currentRound,
    payload.amount
  );
  if (gs.sadaqaPoolBalance < contract.principal) {
    return { nextState: null, errorKey: 'bank_err_treasury_low' };
  }
  const tx = createLedgerTx(
    nextUid(`tx_qard_iss_r${gs.currentRound}`),
    gs.currentRound,
    'qard_issue',
    `Qard al-Hasan issued to ${firm.name}`,
    'ext:sadaqa_fund',
    `firm:${firm.id}`,
    contract.principal
  );
  if (!tx) return { nextState: null, errorKey: null };
  assertLedgerBalanced([tx]);
  return {
    errorKey: null,
    nextState: {
      ...gs,
      sadaqaPoolBalance: gs.sadaqaPoolBalance - contract.principal,
      pendingBankLedger: [...pendingLedger, tx],
      firms: gs.firms.map((f) =>
        f.id === firm.id
          ? {
              ...f,
              cash: f.cash + contract.principal,
              qardContracts: [...f.qardContracts, contract]
            }
          : f
      )
    }
  };
}

interface AppStoreState {
  route: AppRoute;
  language: Language;
  theme: ThemeMode;
  sfxEnabled: boolean;
  onlineMode: boolean;
  certifiedEntrepreneur: boolean;
  tutorialDismissed: boolean;
  tutorialModalOpen: boolean;

  localPlayerId: string;
  sandboxDraft: SandboxPresetDraft;
  appliedToTurnDecision: Partial<FirmDecision> | null;

  gameState: GameState | null;
  lastActionError: string | null;

  setRoute: (route: AppRoute) => void;
  setLanguage: (lang: Language) => void;
  setTheme: (theme: ThemeMode) => void;
  setSfxEnabled: (enabled: boolean) => void;
  setOnlineMode: (val: boolean) => void;
  setCertifiedEntrepreneur: (val: boolean) => void;
  setTutorialDismissed: (val: boolean) => void;
  setTutorialModalOpen: (val: boolean) => void;
  setSandboxDraft: (draft: Partial<SandboxPresetDraft>) => void;
  applySandboxToTurn: (price: number, quantity: number, advertising: number) => void;
  clearAppliedDecision: () => void;
  clearActionError: () => void;

  createGameRoom: (
    settings: RoomSettings,
    playerName: string,
    firmName: string
  ) => Promise<void>;
  joinGameRoom: (
    roomCode: string,
    playerName: string,
    firmName: string
  ) => Promise<boolean>;
  handleTransportSync: (state: GameState) => void;
  handleTransportError: () => void;
  handleHostMessage: (msg: TransportMessage) => void;

  submitBusinessDecision: (decision: FirmDecision, forceAdvance?: boolean) => Promise<void>;
  updateLiveDecision: (decision: FirmDecision) => void;
  updateBotLiveDecisions: () => void;
  buyFromFirm: (targetFirmId: string, quantity: number) => void;
  donateSadaqa: (amount: number) => void;
  finishConsumerAndResolveRound: () => void;
  advanceToNextRound: () => void;
  restartGame: () => void;
  leaveRoom: () => Promise<void>;

  sendDirectMessage: (recipientId: string, text: string) => void;
  sendDealOffer: (params: {
    kind: DealOfferKind;
    toPlayerId: string;
    toFirmId: string;
    comment: string;
    buyoutPrice?: number;
    musharakaSenderShare?: number;
    managerIsSender?: boolean;
    mudarabaAmount?: number;
    mudarabaInvestorShare?: number;
  }) => boolean;
  respondToDealOffer: (offerId: string, accepted: boolean) => void;
  sendFirmDealProposal: (
    toFirmId: string,
    kind: FirmDealProposalKind,
    termsSummary: string,
    amount?: number
  ) => boolean;
  respondToFirmDealProposal: (proposalId: string, accepted: boolean) => void;
  signalMuhtasib: (targetFirmId: string, reason: string) => void;
  castElectionVote: (candidatePlayerId: string) => void;
  finalizeElection: () => void;
  saveMayorPolicyForNextRound: (proposed: Partial<HokimPolicy>) => void;

  takeMurabaha: (units: number, installments: number) => boolean;
  takeMudarabaBusinessInvestment: (amount: number) => boolean;
  investPersonalMudaraba: (amount: number) => boolean;
  withdrawPersonalMudaraba: (amount: number) => boolean;
  takeQardAlHasan: (amount: number) => boolean;
  takeIjara: () => boolean;
  takeSalam: (units: number) => boolean;
  pledgeRahn: (units: number) => boolean;
  payZakat: (amount: number) => boolean;
  toggleTeacherPause: () => void;
  injectTeacherShock: (shock: MarketEvent | null) => void;

  resetAllData: () => void;
}

function generatePlayerId(): string {
  return `p_${Math.random().toString(36).slice(2, 10)}`;
}

const DEFAULT_SANDBOX_DRAFT: SandboxPresetDraft = {
  cityId: 'tashkent',
  fixedCost: CITIES.tashkent.fixedCost,
  avc: CITIES.tashkent.avc,
  price: CITIES.tashkent.avc * 2,
  quantity: 3_600,
  advertising: 300_000
};

export const useAppStore = create<AppStoreState>()(
  persist(
    (set, get) => ({
      route: 'sandbox',
      language: 'ru',
      theme: 'light',
      sfxEnabled: false,
      onlineMode: isSupabaseConfigured,
      certifiedEntrepreneur: false,
      tutorialDismissed: false,
      tutorialModalOpen: true,

      localPlayerId: generatePlayerId(),
      sandboxDraft: DEFAULT_SANDBOX_DRAFT,
      appliedToTurnDecision: null,

      gameState: null,
      lastActionError: null,

      setRoute: (route) => set({ route }),
      setLanguage: (language) => set({ language }),
      setTheme: (theme) => set({ theme }),
      setSfxEnabled: (sfxEnabled) => set({ sfxEnabled }),
      setOnlineMode: (onlineMode) => set({ onlineMode: onlineMode && isSupabaseConfigured }),
      setCertifiedEntrepreneur: (certifiedEntrepreneur) => set({ certifiedEntrepreneur }),
      setTutorialDismissed: (tutorialDismissed) => set({ tutorialDismissed }),
      setTutorialModalOpen: (tutorialModalOpen) => set({ tutorialModalOpen }),
      setSandboxDraft: (draft) =>
        set((s) => ({ sandboxDraft: { ...s.sandboxDraft, ...draft } })),
      applySandboxToTurn: (price, quantity, advertising) =>
        set({
          appliedToTurnDecision: {
            price: Math.round(price),
            quantity: Math.round(quantity),
            advertising: Math.round(advertising)
          }
        }),
      clearAppliedDecision: () => set({ appliedToTurnDecision: null }),
      clearActionError: () => set({ lastActionError: null }),

      createGameRoom: async (settings, playerName, firmName) => {
        const pid = get().localPlayerId;
        const transport = getActiveTransport(get().onlineMode);
        const roomSettings = {
          ...settings,
          totalRounds: 5 as const,
          electionsEnabled: get().onlineMode
        };
        const created = await transport.createRoom(roomSettings, pid, playerName, firmName);
        if (get().onlineMode && isSupabaseConfigured) {
          set({ gameState: created, lastActionError: null, route: 'game' });
          return;
        }
        const ev1 = generateRoundEvent(created, 1);
        const withEvent = { ...created, activeEvents: [ev1], isPaused: false };
        localTransport.broadcastState(withEvent);
        set({ gameState: withEvent, lastActionError: null, route: 'game' });
      },

      joinGameRoom: async (roomCode, playerName, firmName) => {
        const pid = get().localPlayerId;
        const transport = getActiveTransport(get().onlineMode);
        const joined = await transport.join(
          roomCode.trim().toUpperCase(),
          pid,
          playerName,
          firmName
        );
        if (!joined) return false;
        set({ gameState: joined, lastActionError: null, route: 'game' });
        return true;
      },

      handleTransportSync: (state) => {
        set({
          gameState: {
            ...state,
            settings: { ...state.settings, totalRounds: 5 }
          }
        });
      },

      handleTransportError: () => {
        set({ lastActionError: 'online_action_failed' });
      },

      handleHostMessage: (msg) => {
        const gs = get().gameState;
        const localId = get().localPlayerId;
        if (!gs) return;
        if (msg.type === 'DIRECT_MESSAGE_SYNC') {
          const messages = gs.directMessages ?? [];
          if (!messages.some((message) => message.id === msg.message.id)) {
            set({
              gameState: {
                ...gs,
                directMessages: [...messages, msg.message]
              }
            });
          }
          return;
        }
        if (msg.type === 'FIRM_DEAL_PROPOSAL_SYNC') {
          const proposals = gs.dealProposals ?? [];
          const current = proposals.find((proposal) => proposal.id === msg.proposal.id);
          set({
            gameState: {
              ...gs,
              dealProposals: current
                ? proposals.map((proposal) =>
                    proposal.id === msg.proposal.id ? msg.proposal : proposal
                  )
                : [...proposals, msg.proposal]
            }
          });
          return;
        }
        if (msg.type === 'FIRM_DEAL_PROPOSAL_REMOVED') {
          set({
            gameState: {
              ...gs,
              dealProposals: (gs.dealProposals ?? []).filter(
                (proposal) => proposal.id !== msg.proposalId
              )
            }
          });
          return;
        }
        const localPlayer = gs.players.find((p) => p.id === localId);
        if (!localPlayer?.isHost) return;

        if (msg.type === 'JOIN_REQUEST') {
          if (gs.players.some((p) => p.id === msg.playerId)) return;
          const botIdx = gs.players.findIndex((p) => p.isBot);
          if (botIdx < 0) return;
          const botP = gs.players[botIdx];
          const updated: GameState = {
            ...gs,
            players: gs.players.map((p, idx) =>
              idx === botIdx
                ? { ...p, id: msg.playerId, name: msg.playerName, isBot: false }
                : p
            ),
            firms: gs.firms.map((f) =>
              f.id === botP.firmId
                ? { ...f, ownerId: msg.playerId, name: msg.firmName, isBot: false, botPersonality: undefined }
                : f
            )
          };
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'LIVE_DECISION') {
          const safeDecision = normalizeLiveDecision(gs, msg.playerId, msg.decision);
          if (!safeDecision) return;
          const updated: GameState = {
            ...gs,
            pendingDecisions: {
              ...gs.pendingDecisions,
              [safeDecision.firmId]: safeDecision
            }
          };
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'DECISION_SUBMIT') {
          if (gs.phase !== 'business') return;
          const nextPending = { ...gs.pendingDecisions, [msg.decision.firmId]: msg.decision };
          const nextReady = Array.from(new Set([...gs.readyPlayerIds, msg.playerId]));
          const humanPlayers = gs.players.filter((p) => !p.isBot && !p.isBankrupt);
          const allHumansReady = humanPlayers.every((p) => nextReady.includes(p.id));
          const updated: GameState = {
            ...gs,
            pendingDecisions: nextPending,
            readyPlayerIds: allHumansReady ? [] : nextReady,
            phase: allHumansReady ? 'consumer' : gs.phase,
            phaseDeadlineMs: gs.phaseDeadlineMs
          };
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'CONSUMER_SUBMIT') {
          if (gs.phase !== 'consumer') return;
          const updated: GameState = {
            ...gs,
            pendingPurchases: [...gs.pendingPurchases, ...msg.purchases]
          };
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'SADAQA_SUBMIT') {
          if (gs.phase !== 'consumer') return;
          const updated: GameState = {
            ...gs,
            pendingSadaqa: [
              ...(gs.pendingSadaqa ?? []),
              { playerId: msg.playerId, amount: Math.max(0, Math.round(msg.amount)) }
            ]
          };
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'BANK_ACTION') {
          const res = applyBankActionOnHost(gs, msg.playerId, msg.payload);
          if (res.nextState) {
            set({ gameState: res.nextState });
            localTransport.broadcastState(res.nextState);
          }
        } else if (msg.type === 'ZAKAT_PAY') {
          const payer = gs.players.find((p) => p.id === msg.playerId);
          const amt = Math.max(0, Math.round(msg.amount));
          if (!payer || amt <= 0 || payer.personalCash < amt) return;
          const tx = createLedgerTx(
            nextUid(`zak_r${gs.currentRound}`),
            gs.currentRound,
            'zakat',
            `Zakat contribution by ${payer.name}`,
            `player_wallet:${payer.id}`,
            'ext:sadaqa_fund',
            amt
          );
          if (!tx) return;
          assertLedgerBalanced([tx]);
          const updated: GameState = {
            ...gs,
            sadaqaPoolBalance: gs.sadaqaPoolBalance + amt,
            pendingBankLedger: [...(gs.pendingBankLedger ?? []), tx],
            players: gs.players.map((p) =>
              p.id === payer.id
                ? {
                    ...p,
                    personalCash: p.personalCash - amt,
                    zakatPaidTotal: (p.zakatPaidTotal ?? 0) + amt,
                    sadaqaGiven: p.sadaqaGiven + amt
                  }
                : p
            )
          };
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'DIRECT_MESSAGE') {
          const sender = gs.players.find((p) => p.id === msg.message.fromPlayerId);
          const recipient = gs.players.find((p) => p.id === msg.message.toPlayerId);
          if (
            msg.roomCode !== gs.settings.roomCode ||
            !sender ||
            sender.isBot ||
            !recipient ||
            sender.id === recipient.id ||
            !msg.message.text.trim() ||
            msg.message.text.length > 300
          ) {
            return;
          }
          const list = [...(gs.directMessages ?? [])];
          const isNewMessage = !list.some((message) => message.id === msg.message.id);
          if (isNewMessage) {
            list.push(msg.message);
          }
          if (isNewMessage && recipient.isBot) {
            list.push({
              id: nextUid('dm'),
              roomCode: gs.settings.roomCode,
              round: gs.currentRound,
              fromPlayerId: recipient.id,
              toPlayerId: msg.message.fromPlayerId,
              text: generateBotChatReply(gs, recipient.id, msg.message.text, get().language),
              createdAt: Date.now()
            });
          }
          const updated = { ...gs, directMessages: list };
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'FIRM_DEAL_PROPOSAL') {
          const proposal = msg.proposal;
          const toFirm = gs.firms.find((firm) => firm.id === proposal.toFirmId);
          const recipient = gs.players.find((player) => player.id === toFirm?.ownerId);
          const pendingExists = (gs.dealProposals ?? []).some(
            (item) =>
              item.status === 'pending' &&
              ((item.fromFirmId === proposal.fromFirmId && item.toFirmId === proposal.toFirmId) ||
                (item.fromFirmId === proposal.toFirmId && item.toFirmId === proposal.fromFirmId))
          );
          if (
            msg.roomCode !== gs.settings.roomCode ||
            !isValidFirmDealProposal(proposal, gs, msg.senderPlayerId) ||
            !recipient ||
            pendingExists ||
            (gs.dealProposals ?? []).some((item) => item.id === proposal.id)
          ) {
            return;
          }
          const updated: GameState = {
            ...gs,
            dealProposals: [
              ...(gs.dealProposals ?? []),
              { ...proposal, status: recipient.isBot ? 'rejected' : 'pending' }
            ]
          };
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'FIRM_DEAL_RESPONSE') {
          const proposal = (gs.dealProposals ?? []).find((item) => item.id === msg.proposalId);
          const toFirm = gs.firms.find((firm) => firm.id === proposal?.toFirmId);
          if (
            msg.roomCode !== gs.settings.roomCode ||
            !proposal ||
            proposal.status !== 'pending' ||
            toFirm?.ownerId !== msg.responderPlayerId
          ) {
            return;
          }
          const updated = {
            ...gs,
            dealProposals: (gs.dealProposals ?? []).map((item) =>
              item.id === proposal.id
                ? { ...item, status: msg.accepted ? 'accepted' as const : 'rejected' as const }
                : item
            )
          };
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'DEAL_OFFER') {
          const updated = applyDealOfferOnHost(gs, msg.offer);
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'DEAL_RESPONSE') {
          const offer = (gs.dealOffers ?? []).find((o) => o.id === msg.offerId);
          if (!offer || offer.status !== 'pending' || offer.toPlayerId !== msg.responderId) return;
          let updated: GameState;
          if (!msg.accepted) {
            updated = {
              ...gs,
              dealOffers: (gs.dealOffers ?? []).map((o) =>
                o.id === offer.id ? { ...o, status: 'rejected' as const } : o
              )
            };
          } else {
            const execRes =
              offer.kind === 'buyout'
                ? executeBuyoutDeal(gs, offer, nextUid('mna_buy'))
                : offer.kind === 'musharaka'
                  ? executeMusharakaDeal(gs, offer, nextUid('mna_mush'))
                  : executeP2pMudarabaDeal(gs, offer, nextUid('mna_mud'));
            updated = execRes.error
              ? {
                  ...gs,
                  dealOffers: (gs.dealOffers ?? []).map((o) =>
                    o.id === offer.id
                      ? { ...o, status: 'rejected' as const, responseNote: execRes.error }
                      : o
                  )
                }
              : execRes.nextState;
          }
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'MUHTASIB_SIGNAL') {
          const updated: GameState = {
            ...gs,
            muhtasibReports: [
              ...(gs.muhtasibReports ?? []),
              {
                reporterPlayerId: msg.reporterPlayerId,
                targetFirmId: msg.targetFirmId,
                round: gs.currentRound,
                reason: msg.reason
              }
            ]
          };
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'ELECTION_VOTE') {
          if (msg.roomCode !== gs.settings.roomCode) return;
          const voted = castRoomElectionVote(gs, msg.voterPlayerId, msg.candidatePlayerId);
          const updated = advanceRoomRoundIfReady(voted);
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'NEXT_ROUND_READY') {
          if (msg.roomCode !== gs.settings.roomCode) return;
          const updated = markRoomReadyForNextRound(gs, msg.playerId);
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'RESTART_READY') {
          if (msg.roomCode !== gs.settings.roomCode) return;
          const updated = markRoomReadyForRestart(gs, msg.playerId);
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'LEAVE_ROOM') {
          if (msg.roomCode !== gs.settings.roomCode) return;
          const updated = markPlayerLeftRoom(gs, msg.playerId);
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'FINALIZE_ELECTION') {
          if (msg.roomCode !== gs.settings.roomCode) return;
          const updated = advanceRoomRoundIfReady(completeElection(gs));
          if (updated === gs) return;
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'MAYOR_POLICY') {
          if (gs.currentMayorPlayerId !== msg.playerId) return;
          const constrained = applyMayorPolicyConstraints(
            gs.policy,
            msg.proposed,
            gs.treasuryBalance,
            gs.players.length
          );
          const updated: GameState = {
            ...gs,
            pendingPolicyNextRound: constrained
          };
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        } else if (msg.type === 'TEACHER_CONTROL') {
          const updated: GameState = {
            ...gs,
            isPaused: msg.isPaused ?? gs.isPaused,
            pendingTeacherEvent: msg.shock !== undefined ? msg.shock : gs.pendingTeacherEvent
          };
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        }
      },

      submitBusinessDecision: async (decision, forceAdvance = false) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs || gs.phase !== 'business') return;
        const me = gs.players.find((p) => p.id === pid);
        if (!me) return;
        const safeDecision = {
          ...decision,
          price: getEffectivePrice(decision.price, gs.policy)
        };

        if (get().onlineMode && isSupabaseConfigured) {
          const transport = getActiveTransport(true);
          try {
            const updated = await transport.submitDecision(
              gs.settings.roomCode,
              pid,
              safeDecision,
              forceAdvance
            );
            if (updated) set({ gameState: updated });
          } catch (error) {
            console.error('Online business decision failed', error);
            set({ lastActionError: 'online_action_failed' });
            return;
          }
          return;
        }

        if (!me.isHost) {
          await localTransport.submitDecision(gs.settings.roomCode, pid, safeDecision);
          set({
            gameState: {
              ...gs,
              readyPlayerIds: Array.from(new Set([...gs.readyPlayerIds, pid]))
            }
          });
          return;
        }

        if (
          forceAdvance &&
          !isRoundTimerExpired(gs.phaseDeadlineMs)
        ) return;

        const nextPending = { ...gs.pendingDecisions };
        if (!gs.readyPlayerIds.includes(pid) || !forceAdvance) {
          nextPending[safeDecision.firmId] = safeDecision;
        }

        if (forceAdvance) {
          for (const p of gs.players) {
            if (!p.isBot && !p.isBankrupt && !nextPending[p.firmId]) {
              const f = gs.firms.find((item) => item.id === p.firmId);
              if (f) nextPending[f.id] = { ...f.lastDecision };
            }
          }
        }

        const nextReady = Array.from(new Set([...gs.readyPlayerIds, pid]));
        const humanPlayers = gs.players.filter((p) => !p.isBot && !p.isBankrupt);
        const allHumansReady = forceAdvance || humanPlayers.every((p) => nextReady.includes(p.id));

        const updated: GameState = {
          ...gs,
          pendingDecisions: nextPending,
          readyPlayerIds: allHumansReady ? [] : nextReady,
          phase: allHumansReady ? 'consumer' : gs.phase,
          phaseDeadlineMs: gs.phaseDeadlineMs
        };
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      updateLiveDecision: (decision) => {
        const gs = get().gameState;
        const playerId = get().localPlayerId;
        if (!gs || !playerId) return;
        const safeDecision = normalizeLiveDecision(gs, playerId, decision);
        if (!safeDecision) return;
        const me = gs.players.find((player) => player.id === playerId);
        if (!me) return;
        const updated: GameState = {
          ...gs,
          pendingDecisions: {
            ...gs.pendingDecisions,
            [safeDecision.firmId]: safeDecision
          }
        };
        set({ gameState: updated });

        if (get().onlineMode && isSupabaseConfigured) {
          reportRemoteFailure(
            getActiveTransport(true).updateLiveDecision(
              gs.settings.roomCode,
              playerId,
              safeDecision
            ),
            () => set({ lastActionError: 'online_action_failed' })
          );
        } else if (!me.isHost) {
          reportRemoteFailure(
            localTransport.updateLiveDecision(gs.settings.roomCode, playerId, safeDecision),
            () => set({ lastActionError: 'online_action_failed' })
          );
        } else {
          localTransport.broadcastState(updated);
        }
      },

      updateBotLiveDecisions: () => {
        const gs = get().gameState;
        const playerId = get().localPlayerId;
        const me = gs?.players.find((player) => player.id === playerId);
        if (
          !gs ||
          !me?.isHost ||
          (gs.phase !== 'business' && gs.phase !== 'consumer') ||
          gs.isPaused ||
          isRoundTimerExpired(gs.phaseDeadlineMs)
        ) {
          return;
        }

        if (get().onlineMode && isSupabaseConfigured) {
          const action = getActiveTransport(true).updateBotLiveDecisionsRemote?.(
            gs.settings.roomCode,
            playerId
          );
          if (action) {
            reportRemoteFailure(
              action.then((updated) => {
                if (updated) set({ gameState: updated });
              }),
              () => set({ lastActionError: 'online_action_failed' })
            );
          }
          return;
        }

        const currentEvent = gs.activeEvents?.find((event) => event.round === gs.currentRound);
        const city = getEffectiveCityIndustry(
          gs.settings.cityId,
          gs.settings.industryId ?? 'bakery',
          currentEvent?.costMultiplier ?? 1
        );
        const updated = calculateBotLiveDecisions(
          gs,
          city,
          currentEvent?.demandMultiplier ?? 1
        );
        if (updated === gs) return;
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      buyFromFirm: (targetFirmId, quantity) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs || gs.phase !== 'consumer') return;
        const me = gs.players.find((p) => p.id === pid);
        if (!me || me.firmId === targetFirmId) return;

        const order: PlayerPurchaseOrder = {
          buyerPlayerId: pid,
          targetFirmId,
          quantity: Math.max(1, Math.round(quantity))
        };

        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !me.isHost) {
          reportRemoteFailure(
            transport.submitConsumerAction(gs.settings.roomCode, pid, [order]),
            () => set({ lastActionError: 'online_action_failed' })
          );
          set({
            gameState: {
              ...gs,
              pendingPurchases: [...gs.pendingPurchases, order]
            }
          });
          return;
        }

        const updated: GameState = {
          ...gs,
          pendingPurchases: [...gs.pendingPurchases, order]
        };
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      donateSadaqa: (amount) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs || gs.phase !== 'consumer') return;
        const intAmt = Math.max(0, Math.round(amount));
        const me = gs.players.find((p) => p.id === pid);
        if (!me || intAmt <= 0) return;

        const city = CITIES[gs.settings.cityId];
        const projectedSubsidy =
          gs.treasuryBalance >= gs.policy.residentSubsidy ? gs.policy.residentSubsidy : 0;
        const queuedSadaqa = (gs.pendingSadaqa ?? [])
          .filter((s) => s.playerId === pid)
          .reduce((sum, s) => sum + s.amount, 0);
        const maxAvailable = me.personalCash + city.walletBase + projectedSubsidy - queuedSadaqa;

        if (maxAvailable < intAmt) {
          set({ lastActionError: 'bank_err_wallet_low' });
          return;
        }

        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !me.isHost) {
          reportRemoteFailure(
            transport.sendMessage({
              type: 'SADAQA_SUBMIT',
              roomCode: gs.settings.roomCode,
              playerId: pid,
              amount: intAmt
            }),
            () => set({ lastActionError: 'online_action_failed' })
          );
          set({
            gameState: {
              ...gs,
              pendingSadaqa: [...(gs.pendingSadaqa ?? []), { playerId: pid, amount: intAmt }]
            },
            lastActionError: null
          });
          return;
        }

        const updated: GameState = {
          ...gs,
          pendingSadaqa: [...(gs.pendingSadaqa ?? []), { playerId: pid, amount: intAmt }]
        };
        set({ gameState: updated, lastActionError: null });
        localTransport.broadcastState(updated);
      },

      finishConsumerAndResolveRound: () => {
        const gs = get().gameState;
        if (
          !gs ||
          gs.phase !== 'consumer' ||
          !isRoundTimerExpired(gs.phaseDeadlineMs)
        ) return;

        if (get().onlineMode && isSupabaseConfigured) {
          const transport = getActiveTransport(true);
          const action = transport.resolveRoundRemote?.(gs.settings.roomCode);
          if (action) {
            reportRemoteFailure(
              action.then((next) => {
                if (next) set({ gameState: next });
              }),
              () => set({ lastActionError: 'online_action_failed' })
            );
          }
          return;
        }

        const effCity = getEffectiveCityIndustry(gs.settings.cityId, gs.settings.industryId ?? 'bakery');

        const completeDecisions: Record<string, FirmDecision> = { ...gs.pendingDecisions };
        for (const f of gs.firms) {
          if (f.status !== 'active') continue;
          if (f.isBot) {
            completeDecisions[f.id] = gs.pendingDecisions[f.id] ?? decideBotFirmMove(
              f,
              gs.firms,
              effCity,
              gs.currentRound,
              gs.settings.seed,
              gs.settings.botDifficulty
            );
          } else if (!completeDecisions[f.id]) {
            completeDecisions[f.id] = { ...f.lastDecision };
          }
        }

        const result = resolveRound(gs, completeDecisions, gs.pendingPurchases);
        const bankTxs = (gs.pendingBankLedger ?? []).filter((t) => t.round === gs.currentRound);
        const mergedReport = {
          ...result.report,
          ledger: [...bankTxs, ...result.report.ledger]
        };
        assertLedgerBalanced(mergedReport.ledger);

        const nextDealOffers = (gs.dealOffers ?? []).map((o) =>
          o.status === 'pending' && gs.currentRound >= o.expiresRound
            ? { ...o, status: 'expired' as const }
            : o
        );

        const nextReports = [...gs.reports, mergedReport];
        const isLastRound = gs.currentRound >= gs.settings.totalRounds;
        const electionState = isLastRound
          ? null
          : createElectionForNextRound({
              ...gs,
              players: result.nextPlayers,
              reports: nextReports
            });

        const updated: GameState = {
          ...gs,
          phase: isLastRound ? 'finished' : 'report',
          phaseDeadlineMs: null,
          treasuryBalance: result.nextTreasury,
          mudarabaPoolBalance: result.nextMudarabaPool,
          sadaqaPoolBalance: result.nextSadaqaPool,
          prevPriceIndex: result.nextPriceIndex,
          firms: result.nextFirms,
          players: result.nextPlayers,
          pendingDecisions: {},
          pendingPurchases: [],
          pendingSadaqa: [],
          pendingBankLedger: [],
          dealOffers: nextDealOffers,
          electionState,
          readyPlayerIds: [],
          nextRoundReadyPlayerIds: [],
          reports: nextReports,
          eventLog: [
            ...gs.eventLog,
            {
              schemaVersion: 1,
              roomId: gs.settings.roomCode,
              round: gs.currentRound,
              type: 'ROUND_RESOLVED',
              timestamp: Date.now(),
              payload: { gdp: mergedReport.macro.gdp }
            }
          ]
        };

        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      advanceToNextRound: () => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        const me = gs?.players.find((player) => player.id === pid);
        if (!gs || !me || gs.phase !== 'report') return;

        if (get().onlineMode && isSupabaseConfigured) {
          const transport = getActiveTransport(true);
          const action = transport.advanceRoundRemote?.(gs.settings.roomCode, pid);
          if (action) {
            reportRemoteFailure(
              action.then((next) => {
                if (next) set({ gameState: next });
              }),
              () => set({ lastActionError: 'online_action_failed' })
            );
          }
          return;
        }

        if (!me.isHost) {
          void localTransport.sendMessage({
            type: 'NEXT_ROUND_READY',
            roomCode: gs.settings.roomCode,
            playerId: pid
          });
          return;
        }
        const updated = markRoomReadyForNextRound(gs, pid);
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      restartGame: () => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        const me = gs?.players.find((player) => player.id === pid);
        if (!gs || !me || gs.phase !== 'finished') return;
        if (get().onlineMode && isSupabaseConfigured) {
          reportRemoteFailure(
            getActiveTransport(true).sendMessage({
              type: 'RESTART_READY',
              roomCode: gs.settings.roomCode,
              playerId: pid
            }),
            () => set({ lastActionError: 'online_action_failed' })
          );
          return;
        }
        if (!me.isHost) {
          void localTransport.sendMessage({
            type: 'RESTART_READY',
            roomCode: gs.settings.roomCode,
            playerId: pid
          });
          return;
        }
        const updated = markRoomReadyForRestart(gs, pid);
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      leaveRoom: async () => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        const me = gs?.players.find((player) => player.id === pid);
        if (!gs || !me || me.isBot) return;

        if (get().onlineMode && isSupabaseConfigured) {
          try {
            await getActiveTransport(true).sendMessage({
              type: 'LEAVE_ROOM',
              roomCode: gs.settings.roomCode,
              playerId: pid
            });
          } catch {
            set({ lastActionError: 'online_action_failed' });
            return;
          }
        } else if (!me.isHost) {
          await localTransport.sendMessage({
            type: 'LEAVE_ROOM',
            roomCode: gs.settings.roomCode,
            playerId: pid
          });
        } else {
          const updated = markPlayerLeftRoom(gs, pid);
          set({ gameState: updated });
          localTransport.broadcastState(updated);
        }

        set({ route: 'lobby', gameState: null, appliedToTurnDecision: null });
      },

      sendDirectMessage: (recipientId, text) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        const trimmed = text.trim();
        if (!gs || !trimmed) return;
        const me = gs.players.find((p) => p.id === pid);
        const recipient = gs.players.find((player) => player.id === recipientId);
        if (!me || !recipient || me.id === recipient.id || trimmed.length > 300) return;

        const message: DirectMessage = {
          id: nextUid('dm'),
          roomCode: gs.settings.roomCode,
          round: gs.currentRound,
          fromPlayerId: pid,
          toPlayerId: recipientId,
          text: trimmed,
          createdAt: Date.now()
        };

        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !me.isHost) {
          reportRemoteFailure(
            transport.sendDirectMessage(gs.settings.roomCode, message),
            () => set({ lastActionError: 'online_action_failed' })
          );
          set({
            gameState: {
              ...gs,
              directMessages: [...(gs.directMessages ?? []), message]
            }
          });
          return;
        }

        const list = [...(gs.directMessages ?? []), message];
        if (recipient?.isBot) {
          list.push({
            id: nextUid('dm'),
            roomCode: gs.settings.roomCode,
            round: gs.currentRound,
            fromPlayerId: recipient.id,
            toPlayerId: pid,
            text: generateBotChatReply(gs, recipient.id, trimmed, get().language),
            createdAt: Date.now()
          });
        }
        const updated: GameState = { ...gs, directMessages: list };
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      sendDealOffer: (params) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return false;
        const me = gs.players.find((p) => p.id === pid);
        const myFirm = gs.firms.find((f) => f.id === me?.firmId);
        if (!me || !myFirm || myFirm.status !== 'active') return false;

        const existingPending = (gs.dealOffers ?? []).some(
          (o) =>
            o.status === 'pending' &&
            ((o.fromFirmId === myFirm.id && o.toFirmId === params.toFirmId) ||
              (o.fromFirmId === params.toFirmId && o.toFirmId === myFirm.id))
        );
        if (existingPending) {
          set({ lastActionError: 'drawer_offer_spam_err' });
          return false;
        }

        if (params.kind === 'buyout' && (params.buyoutPrice ?? 0) > myFirm.cash) {
          set({ lastActionError: 'bank_err_wallet_low' });
          return false;
        }

        const forecast = forecastMnaImpact(gs.firms, myFirm.id, params.toFirmId);
        const offer: DealOffer = {
          id: nextUid('offer'),
          roomCode: gs.settings.roomCode,
          kind: params.kind,
          fromPlayerId: pid,
          fromFirmId: myFirm.id,
          toPlayerId: params.toPlayerId,
          toFirmId: params.toFirmId,
          roundCreated: gs.currentRound,
          expiresRound: gs.currentRound + 2,
          status: 'pending',
          comment: params.comment.trim(),
          buyoutPrice: params.buyoutPrice ? Math.round(params.buyoutPrice) : undefined,
          musharakaSenderShare: params.musharakaSenderShare,
          managerIsSender: params.managerIsSender,
          mudarabaAmount: params.mudarabaAmount ? Math.round(params.mudarabaAmount) : undefined,
          mudarabaInvestorShare: params.mudarabaInvestorShare,
          hhiForecast: forecast.hhiAfter,
          mergedShareForecast: forecast.mergedMarketShare
        };

        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !me.isHost) {
          reportRemoteFailure(
            transport.sendDealOffer(gs.settings.roomCode, offer),
            () => set({ lastActionError: 'online_action_failed' })
          );
          set({
            gameState: {
              ...gs,
              dealOffers: [...(gs.dealOffers ?? []), offer]
            },
            lastActionError: null
          });
          return true;
        }

        const updated = applyDealOfferOnHost(gs, offer);
        set({ gameState: updated, lastActionError: null });
        localTransport.broadcastState(updated);
        return true;
      },

      respondToDealOffer: (offerId, accepted) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return;
        const me = gs.players.find((p) => p.id === pid);
        if (!me) return;

        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !me.isHost) {
          reportRemoteFailure(
            transport.respondDealOffer(gs.settings.roomCode, offerId, pid, accepted),
            () => set({ lastActionError: 'online_action_failed' })
          );
          return;
        }

        const offer = (gs.dealOffers ?? []).find((o) => o.id === offerId);
        if (!offer || offer.status !== 'pending' || offer.toPlayerId !== pid) return;

        let updated: GameState;
        if (!accepted) {
          updated = {
            ...gs,
            dealOffers: (gs.dealOffers ?? []).map((o) =>
              o.id === offer.id ? { ...o, status: 'rejected' as const } : o
            )
          };
        } else {
          const execRes =
            offer.kind === 'buyout'
              ? executeBuyoutDeal(gs, offer, nextUid('mna_buy'))
              : offer.kind === 'musharaka'
                ? executeMusharakaDeal(gs, offer, nextUid('mna_mush'))
                : executeP2pMudarabaDeal(gs, offer, nextUid('mna_mud'));
          updated = execRes.error
            ? {
                ...gs,
                dealOffers: (gs.dealOffers ?? []).map((o) =>
                  o.id === offer.id
                    ? { ...o, status: 'rejected' as const, responseNote: execRes.error }
                    : o
                )
              }
            : execRes.nextState;
        }

        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      sendFirmDealProposal: (toFirmId, kind, termsSummary, amount) => {
        const gs = get().gameState;
        const playerId = get().localPlayerId;
        if (!gs) return false;
        const sender = gs.players.find((player) => player.id === playerId);
        const senderFirm = gs.firms.find((firm) => firm.id === sender?.firmId);
        const targetFirm = gs.firms.find((firm) => firm.id === toFirmId);
        const targetOwner = gs.players.find((player) => player.id === targetFirm?.ownerId);
        if (!sender || !senderFirm || !targetFirm || !targetOwner || senderFirm.id === targetFirm.id) {
          return false;
        }

        const cleanTerms = termsSummary.trim();
        if (containsProhibitedDealTerms(cleanTerms)) {
          set({ lastActionError: 'drawer_deal_terms_restricted' });
          return false;
        }

        const proposal: FirmDealProposal = {
          id: nextUid('proposal'),
          round: gs.currentRound,
          fromFirmId: senderFirm.id,
          toFirmId: targetFirm.id,
          kind,
          termsSummary: cleanTerms,
          amount,
          status: 'pending'
        };
        if (!isValidFirmDealProposal(proposal, gs, playerId)) {
          set({ lastActionError: 'drawer_deal_invalid' });
          return false;
        }

        const duplicatePending = (gs.dealProposals ?? []).some(
          (item) =>
            item.status === 'pending' &&
            ((item.fromFirmId === senderFirm.id && item.toFirmId === targetFirm.id) ||
              (item.fromFirmId === targetFirm.id && item.toFirmId === senderFirm.id))
        );
        if (duplicatePending) {
          set({ lastActionError: 'drawer_offer_spam_err' });
          return false;
        }

        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !sender.isHost) {
          reportRemoteFailure(
            transport.sendFirmDealProposal(gs.settings.roomCode, proposal, sender.id),
            () => {
              const current = get().gameState;
              if (!current) return;
              set({
                gameState: {
                  ...current,
                  dealProposals: (current.dealProposals ?? []).filter(
                    (item) => item.id !== proposal.id
                  )
                },
                lastActionError: 'online_action_failed'
              });
            }
          );
          set({
            gameState: {
              ...gs,
              dealProposals: [...(gs.dealProposals ?? []), proposal]
            },
            lastActionError: null
          });
          return true;
        }

        const updated: GameState = {
          ...gs,
          dealProposals: [
            ...(gs.dealProposals ?? []),
            { ...proposal, status: targetOwner.isBot ? 'rejected' : 'pending' }
          ]
        };
        set({ gameState: updated, lastActionError: null });
        localTransport.broadcastState(updated);
        return true;
      },

      respondToFirmDealProposal: (proposalId, accepted) => {
        const gs = get().gameState;
        const playerId = get().localPlayerId;
        if (!gs) return;
        const player = gs.players.find((item) => item.id === playerId);
        const proposal = (gs.dealProposals ?? []).find((item) => item.id === proposalId);
        const toFirm = gs.firms.find((firm) => firm.id === proposal?.toFirmId);
        if (!player || !proposal || proposal.status !== 'pending' || toFirm?.ownerId !== player.id) {
          return;
        }

        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !player.isHost) {
          reportRemoteFailure(
            transport.respondFirmDealProposal(gs.settings.roomCode, proposal.id, player.id, accepted),
            () => set({ lastActionError: 'online_action_failed' })
          );
          return;
        }

        const updated = {
          ...gs,
          dealProposals: (gs.dealProposals ?? []).map((item) =>
            item.id === proposal.id
              ? { ...item, status: accepted ? 'accepted' as const : 'rejected' as const }
              : item
          )
        };
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      signalMuhtasib: (targetFirmId, reason) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return;
        const me = gs.players.find((p) => p.id === pid);
        if (!me) return;

        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !me.isHost) {
          reportRemoteFailure(
            transport.sendMessage({
              type: 'MUHTASIB_SIGNAL',
              roomCode: gs.settings.roomCode,
              reporterPlayerId: pid,
              targetFirmId,
              reason
            }),
            () => set({ lastActionError: 'online_action_failed' })
          );
          return;
        }

        const updated: GameState = {
          ...gs,
          muhtasibReports: [
            ...(gs.muhtasibReports ?? []),
            { reporterPlayerId: pid, targetFirmId, round: gs.currentRound, reason }
          ]
        };
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      castElectionVote: (candidatePlayerId) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs || !gs.electionState || gs.electionState.status !== 'voting') return;
        const me = gs.players.find((p) => p.id === pid);
        if (!me) return;

        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !me.isHost) {
          reportRemoteFailure(
            transport.sendMessage({
              type: 'ELECTION_VOTE',
              roomCode: gs.settings.roomCode,
              voterPlayerId: pid,
              candidatePlayerId
            }),
            () => set({ lastActionError: 'online_action_failed' })
          );
          return;
        }

        const updated = advanceRoomRoundIfReady(castRoomElectionVote(gs, pid, candidatePlayerId));
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      finalizeElection: () => {
        const gs = get().gameState;
        if (!gs || !gs.electionState || gs.electionState.status !== 'voting') return;
        if (get().onlineMode && isSupabaseConfigured) {
          reportRemoteFailure(
            getActiveTransport(true).sendMessage({
              type: 'FINALIZE_ELECTION',
              roomCode: gs.settings.roomCode
            }),
            () => set({ lastActionError: 'online_action_failed' })
          );
          return;
        }
        const updated = advanceRoomRoundIfReady(completeElection(gs));
        if (updated === gs) return;
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      saveMayorPolicyForNextRound: (proposed) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return;
        const me = gs.players.find((p) => p.id === pid);
        if (!me || gs.currentMayorPlayerId !== pid) return;

        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !me.isHost) {
          reportRemoteFailure(
            transport.sendMessage({
              type: 'MAYOR_POLICY',
              roomCode: gs.settings.roomCode,
              playerId: pid,
              proposed
            }),
            () => set({ lastActionError: 'online_action_failed' })
          );
          return;
        }

        const constrained = applyMayorPolicyConstraints(
          gs.policy,
          proposed,
          gs.treasuryBalance,
          gs.players.length
        );
        const updated: GameState = {
          ...gs,
          pendingPolicyNextRound: constrained
        };
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      takeMurabaha: (units, installments) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return false;
        const me = gs.players.find((p) => p.id === pid);
        if (!me) return false;
        const payload: BankActionPayload = { kind: 'murabaha', units, installments };
        if (get().onlineMode && isSupabaseConfigured) {
          dispatchRemoteBankAction(gs.settings.roomCode, pid, payload, () =>
            set({ lastActionError: 'online_action_failed' })
          );
          return true;
        }
        if (!me.isHost) {
          localTransport.sendMessage({ type: 'BANK_ACTION', roomCode: gs.settings.roomCode, playerId: pid, payload });
          return true;
        }
        const res = applyBankAction(gs, pid, payload);
        if (!res.nextState) { set({ lastActionError: res.errorKey }); return false; }
        set({ gameState: res.nextState, lastActionError: null });
        localTransport.broadcastState(res.nextState);
        return true;
      },

      takeMudarabaBusinessInvestment: (amount) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return false;
        const me = gs.players.find((p) => p.id === pid);
        if (!me) return false;
        const payload: BankActionPayload = { kind: 'mudaraba_biz', amount };
        if (get().onlineMode && isSupabaseConfigured) {
          dispatchRemoteBankAction(gs.settings.roomCode, pid, payload, () =>
            set({ lastActionError: 'online_action_failed' })
          );
          return true;
        }
        if (!me.isHost) {
          localTransport.sendMessage({ type: 'BANK_ACTION', roomCode: gs.settings.roomCode, playerId: pid, payload });
          return true;
        }
        const res = applyBankAction(gs, pid, payload);
        if (!res.nextState) { set({ lastActionError: res.errorKey }); return false; }
        set({ gameState: res.nextState, lastActionError: null });
        localTransport.broadcastState(res.nextState);
        return true;
      },

      investPersonalMudaraba: (amount) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return false;
        const me = gs.players.find((p) => p.id === pid);
        if (!me) return false;
        const payload: BankActionPayload = { kind: 'mudaraba_invest', amount };
        if (get().onlineMode && isSupabaseConfigured) {
          dispatchRemoteBankAction(gs.settings.roomCode, pid, payload, () =>
            set({ lastActionError: 'online_action_failed' })
          );
          return true;
        }
        if (!me.isHost) {
          localTransport.sendMessage({ type: 'BANK_ACTION', roomCode: gs.settings.roomCode, playerId: pid, payload });
          return true;
        }
        const res = applyBankAction(gs, pid, payload);
        if (!res.nextState) { set({ lastActionError: res.errorKey }); return false; }
        set({ gameState: res.nextState, lastActionError: null });
        localTransport.broadcastState(res.nextState);
        return true;
      },

      withdrawPersonalMudaraba: (amount) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return false;
        const me = gs.players.find((p) => p.id === pid);
        if (!me) return false;
        const payload: BankActionPayload = { kind: 'mudaraba_withdraw', amount };
        if (get().onlineMode && isSupabaseConfigured) {
          dispatchRemoteBankAction(gs.settings.roomCode, pid, payload, () =>
            set({ lastActionError: 'online_action_failed' })
          );
          return true;
        }
        if (!me.isHost) {
          localTransport.sendMessage({ type: 'BANK_ACTION', roomCode: gs.settings.roomCode, playerId: pid, payload });
          return true;
        }
        const res = applyBankAction(gs, pid, payload);
        if (!res.nextState) { set({ lastActionError: res.errorKey }); return false; }
        set({ gameState: res.nextState, lastActionError: null });
        localTransport.broadcastState(res.nextState);
        return true;
      },

      takeQardAlHasan: (amount) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return false;
        const me = gs.players.find((p) => p.id === pid);
        if (!me) return false;
        const payload: BankActionPayload = { kind: 'qard', amount };
        if (get().onlineMode && isSupabaseConfigured) {
          dispatchRemoteBankAction(gs.settings.roomCode, pid, payload, () =>
            set({ lastActionError: 'online_action_failed' })
          );
          return true;
        }
        if (!me.isHost) {
          localTransport.sendMessage({ type: 'BANK_ACTION', roomCode: gs.settings.roomCode, playerId: pid, payload });
          return true;
        }
        const res = applyBankAction(gs, pid, payload);
        if (!res.nextState) { set({ lastActionError: res.errorKey }); return false; }
        set({ gameState: res.nextState, lastActionError: null });
        localTransport.broadcastState(res.nextState);
        return true;
      },

      takeIjara: () => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return false;
        const me = gs.players.find((p) => p.id === pid);
        if (!me) return false;
        const payload: BankActionPayload = { kind: 'ijara' };
        if (get().onlineMode && isSupabaseConfigured) {
          dispatchRemoteBankAction(gs.settings.roomCode, pid, payload, () =>
            set({ lastActionError: 'online_action_failed' })
          );
          return true;
        }
        if (!me.isHost) {
          localTransport.sendMessage({ type: 'BANK_ACTION', roomCode: gs.settings.roomCode, playerId: pid, payload });
          return true;
        }
        const res = applyBankAction(gs, pid, payload);
        if (!res.nextState) { set({ lastActionError: res.errorKey }); return false; }
        set({ gameState: res.nextState, lastActionError: null });
        localTransport.broadcastState(res.nextState);
        return true;
      },

      takeSalam: (units) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return false;
        const me = gs.players.find((p) => p.id === pid);
        if (!me) return false;
        const payload: BankActionPayload = { kind: 'salam', units };
        if (get().onlineMode && isSupabaseConfigured) {
          dispatchRemoteBankAction(gs.settings.roomCode, pid, payload, () =>
            set({ lastActionError: 'online_action_failed' })
          );
          return true;
        }
        if (!me.isHost) {
          localTransport.sendMessage({ type: 'BANK_ACTION', roomCode: gs.settings.roomCode, playerId: pid, payload });
          return true;
        }
        const res = applyBankAction(gs, pid, payload);
        if (!res.nextState) { set({ lastActionError: res.errorKey }); return false; }
        set({ gameState: res.nextState, lastActionError: null });
        localTransport.broadcastState(res.nextState);
        return true;
      },

      pledgeRahn: (units) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return false;
        const me = gs.players.find((p) => p.id === pid);
        if (!me) return false;
        const payload: BankActionPayload = { kind: 'rahn', units };
        if (get().onlineMode && isSupabaseConfigured) {
          dispatchRemoteBankAction(gs.settings.roomCode, pid, payload, () =>
            set({ lastActionError: 'online_action_failed' })
          );
          return true;
        }
        if (!me.isHost) {
          localTransport.sendMessage({ type: 'BANK_ACTION', roomCode: gs.settings.roomCode, playerId: pid, payload });
          return true;
        }
        const res = applyBankAction(gs, pid, payload);
        if (!res.nextState) { set({ lastActionError: res.errorKey }); return false; }
        set({ gameState: res.nextState, lastActionError: null });
        localTransport.broadcastState(res.nextState);
        return true;
      },

      payZakat: (amount) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return false;
        const me = gs.players.find((p) => p.id === pid);
        const safeAmt = Math.max(0, Math.round(amount));
        if (!me || safeAmt <= 0 || me.personalCash < safeAmt) {
          set({ lastActionError: 'bank_err_wallet_low' });
          return false;
        }
        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !me.isHost) {
          reportRemoteFailure(
            transport.sendMessage({
              type: 'ZAKAT_PAY',
              roomCode: gs.settings.roomCode,
              playerId: pid,
              amount: safeAmt
            }),
            () => set({ lastActionError: 'online_action_failed' })
          );
          return true;
        }
        const tx = createLedgerTx(
          nextUid(`zak_r${gs.currentRound}`),
          gs.currentRound,
          'zakat',
          `Zakat contribution by ${me.name}`,
          `player_wallet:${me.id}`,
          'ext:sadaqa_fund',
          safeAmt
        );
        if (!tx) return false;
        assertLedgerBalanced([tx]);
        const updated: GameState = {
          ...gs,
          sadaqaPoolBalance: gs.sadaqaPoolBalance + safeAmt,
          pendingBankLedger: [...(gs.pendingBankLedger ?? []), tx],
          players: gs.players.map((p) =>
            p.id === me.id
              ? {
                  ...p,
                  personalCash: p.personalCash - safeAmt,
                  zakatPaidTotal: (p.zakatPaidTotal ?? 0) + safeAmt,
                  sadaqaGiven: p.sadaqaGiven + safeAmt
                }
              : p
          )
        };
        set({ gameState: updated, lastActionError: null });
        localTransport.broadcastState(updated);
        return true;
      },

      toggleTeacherPause: () => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return;
        const me = gs.players.find((p) => p.id === pid);
        const nextPaused = !gs.isPaused;
        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !me?.isHost) {
          reportRemoteFailure(
            transport.sendMessage({
              type: 'TEACHER_CONTROL',
              roomCode: gs.settings.roomCode,
              isPaused: nextPaused
            }),
            () => set({ lastActionError: 'online_action_failed' })
          );
          return;
        }
        const updated: GameState = { ...gs, isPaused: nextPaused };
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      injectTeacherShock: (shock) => {
        const gs = get().gameState;
        const pid = get().localPlayerId;
        if (!gs) return;
        const me = gs.players.find((p) => p.id === pid);
        const transport = getActiveTransport(get().onlineMode);
        if ((get().onlineMode && isSupabaseConfigured) || !me?.isHost) {
          reportRemoteFailure(
            transport.sendMessage({ type: 'TEACHER_CONTROL', roomCode: gs.settings.roomCode, shock }),
            () => set({ lastActionError: 'online_action_failed' })
          );
          return;
        }
        const updated: GameState = { ...gs, pendingTeacherEvent: shock };
        set({ gameState: updated });
        localTransport.broadcastState(updated);
      },

      resetAllData: () => {
        if (typeof localStorage !== 'undefined') {
          Object.keys(localStorage).forEach((k) => {
            if (k.startsWith('bozor_')) {
              localStorage.removeItem(k);
            }
          });
        }
        set({
          route: 'sandbox',
          certifiedEntrepreneur: false,
          tutorialDismissed: false,
          tutorialModalOpen: true,
          sandboxDraft: DEFAULT_SANDBOX_DRAFT,
          appliedToTurnDecision: null,
          gameState: null,
          lastActionError: null
        });
      }
    }),
    {
      name: 'bozor_app_store_v1',
      partialize: (state) => ({
        language: state.language,
        theme: state.theme,
        sfxEnabled: state.sfxEnabled,
        onlineMode: state.onlineMode,
        certifiedEntrepreneur: state.certifiedEntrepreneur,
        tutorialDismissed: state.tutorialDismissed,
        localPlayerId: state.localPlayerId,
        sandboxDraft: state.sandboxDraft,
        gameState: state.gameState
      }),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as Partial<AppStoreState> | undefined;
        const persistedGame = persisted?.gameState;
        return {
          ...currentState,
          ...persisted,
          gameState: persistedGame
            ? {
                ...persistedGame,
                settings: { ...persistedGame.settings, totalRounds: 5 }
              }
            : persistedGame === null
              ? null
              : currentState.gameState,
          onlineMode: isSupabaseConfigured && (persisted?.onlineMode ?? currentState.onlineMode)
        };
      }
    }
  )
);