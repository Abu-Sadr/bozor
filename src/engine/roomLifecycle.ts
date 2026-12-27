import { CITIES } from '../data/cities';
import { getEffectiveCityIndustry } from '../data/industries';
import { assignBotPersonality, createDefaultPolicy } from './bots';
import { normalizeRoomTiming, roundDurationMs } from './constants';
import { generateRoundEvent } from './muhtasib';
import {
  createElectionCandidates,
  evolveKeynesianBotPolicy,
  resolveElection
} from './politics';
import type {
  ElectionState,
  FirmState,
  GameState,
  PlayerState,
  RoomSettings
} from './types';

export function buildInitialRoomState(
  settings: RoomSettings,
  hostPlayerId: string,
  hostName: string,
  hostFirmName: string
): GameState {
  const cityBase = CITIES[settings.cityId];
  const effCity = getEffectiveCityIndustry(settings.cityId, settings.industryId ?? 'bakery');
  const policy = createDefaultPolicy(settings.rulerPreset);

  if (settings.caseId === 'price_ceiling') {
    policy.priceCeilingEnabled = true;
    policy.priceCeiling = Math.round(effCity.priceRef * 0.7);
  }

  const firms: FirmState[] = [];
  const players: PlayerState[] = [];

  for (let i = 0; i < settings.firmCount; i++) {
    const isHost = i === 0;
    const playerId = isHost ? hostPlayerId : `bot_player_${i}_${settings.roomCode}`;
    const firmId = `firm_${i}_${settings.roomCode}`;
    const botPersonality = isHost ? undefined : assignBotPersonality(i);

    firms.push({
      id: firmId,
      ownerId: playerId,
      name: isHost ? hostFirmName : `Bozor #${i + 1}`,
      isBot: !isHost,
      botPersonality,
      botDifficulty: isHost ? undefined : settings.botDifficulty,
      cash: 50_000_000,
      inventory: 0,
      capacity: effCity.capacityDefault,
      fixedCost: effCity.fixedCost,
      adStock: 0,
      quality: 1.0,
      status: 'active',
      lastDecision: {
        firmId,
        price: effCity.priceRef,
        quantity: Math.round(effCity.capacityDefault * 0.3),
        advertising: 300_000,
        quality: 1.0,
        declaredQuality: 1.0
      },
      lastRevenue: 0,
      lastNetProfit: 0,
      lastUnitsSold: 0,
      lastMarketShare: 0,
      murabahaContracts: [],
      mudarabaContracts: [],
      qardContracts: []
    });

    players.push({
      id: playerId,
      name: isHost ? hostName : `AI-${i}`,
      isBot: !isHost,
      isHost,
      firmId,
      personalCash: 0,
      mudarabaFundBalance: 0,
      sadaqaGiven: 0,
      trustScore: 100,
      forecastAccuracySum: 0,
      forecastCount: 0,
      isBankrupt: false,
      lastSubsidyReceived: 0,
      lastDividendReceived: 0
    });
  }

  return {
    schemaVersion: 1,
    settings: { ...settings, ...normalizeRoomTiming(settings) },
    phase: 'business',
    currentRound: 1,
    phaseDeadlineMs: Date.now() + roundDurationMs(settings.timerSeconds),
    policy,
    pendingPolicyNextRound: null,
    currentMayorPlayerId: null,
    mayorTermStartRound: 1,
    mayorBaselineMacro: null,
    mayorHistory: [],
    electionState: null,
    treasuryBalance: 100_000_000 + cityBase.fixedCost * 0,
    mudarabaPoolBalance: 0,
    sadaqaPoolBalance: 25_000_000,
    prevPriceIndex: 1.0,
    firms,
    players,
    pendingDecisions: {},
    pendingPurchases: [],
    pendingSadaqa: [],
    pendingBankLedger: [],
    dealOffers: [],
    directMessages: [],
    dealProposals: [],
    muhtasibReports: [],
    activeEvents: [],
    readyPlayerIds: [],
    nextRoundReadyPlayerIds: [],
    restartReadyPlayerIds: [],
    reports: [],
    eventLog: [
      {
        schemaVersion: 1,
        roomId: settings.roomCode,
        round: 1,
        type: 'ROOM_CREATED',
        timestamp: Date.now(),
        payload: { cityId: settings.cityId, industryId: settings.industryId, firmCount: settings.firmCount }
      }
    ]
  };
}

export function shouldElectBeforeRound(settings: RoomSettings, round: number): boolean {
  if (!settings.electionsEnabled || round > settings.totalRounds) {
    return false;
  }
  if (settings.electionInterval === 5) {
    return round >= 5 && round % 5 === 0;
  }
  return round >= 3 && (round === 3 || (round - 3) % settings.electionInterval === 0);
}

export function createElectionForNextRound(state: GameState): ElectionState | null {
  const round = state.currentRound + 1;
  if (!shouldElectBeforeRound(state.settings, round)) return null;
  const candidates = createElectionCandidates(state);
  if (candidates.length === 0) return null;
  return { round, status: 'voting', candidates, humanVotes: {}, winnerPlayerId: null };
}

export function completeElection(state: GameState): GameState {
  const election = state.electionState;
  if (!election || election.status !== 'voting') return state;
  const voters = state.players.filter((player) => !player.isBot);
  if (
    !voters.length ||
    !voters.every((player) => Boolean(election.humanVotes[player.id]))
  ) {
    return state;
  }

  const result = resolveElection(state, election);
  return {
    ...state,
    policy: result.nextPolicy,
    pendingPolicyNextRound: null,
    currentMayorPlayerId: result.winner.playerId,
    mayorTermStartRound: election.round,
    mayorBaselineMacro: state.reports[state.reports.length - 1]?.macro ?? null,
    mayorHistory: result.termReport
      ? [...(state.mayorHistory ?? []), result.termReport]
      : state.mayorHistory,
    electionState: result.completedElection
  };
}

export function castRoomElectionVote(
  state: GameState,
  voterPlayerId: string,
  candidatePlayerId: string
): GameState {
  const election = state.electionState;
  const voter = state.players.find((player) => player.id === voterPlayerId);
  if (
    !election ||
    election.status !== 'voting' ||
    !voter ||
    voter.isBot ||
    !election.candidates.some((candidate) => candidate.playerId === candidatePlayerId)
  ) {
    return state;
  }
  return completeElection({
    ...state,
    electionState: {
      ...election,
      humanVotes: { ...election.humanVotes, [voterPlayerId]: candidatePlayerId }
    }
  });
}

export function canAdvanceRoomRound(state: GameState): boolean {
  if (state.phase !== 'report' || state.currentRound >= state.settings.totalRounds) return false;
  const nextRound = state.currentRound + 1;
  const players = state.players.filter((player) => !player.isBot);
  if (!players.length || !players.every((player) =>
    (state.nextRoundReadyPlayerIds ?? []).includes(player.id)
  )) {
    return false;
  }
  return !shouldElectBeforeRound(state.settings, nextRound) ||
    (state.electionState?.round === nextRound && state.electionState.status === 'completed');
}

export function advanceRoomRoundIfReady(state: GameState): GameState {
  if (!canAdvanceRoomRound(state)) return state;
  const currentRound = state.currentRound + 1;
  let nextPolicy = state.pendingPolicyNextRound ?? state.policy;
  if (!state.currentMayorPlayerId && nextPolicy.rulerPreset === 'keynesian') {
    nextPolicy = evolveKeynesianBotPolicy(
      nextPolicy,
      state.reports,
      state.treasuryBalance,
      state.players.length
    );
  }
  const event = state.pendingTeacherEvent
    ? { ...state.pendingTeacherEvent, round: currentRound }
    : generateRoundEvent(state, currentRound);
  return {
    ...state,
    currentRound,
    phase: 'business',
    phaseDeadlineMs: Date.now() + roundDurationMs(state.settings.timerSeconds),
    settings: { ...state.settings, ...normalizeRoomTiming(state.settings) },
    policy: nextPolicy,
    pendingPolicyNextRound: null,
    pendingTeacherEvent: null,
    nextRoundReadyPlayerIds: [],
    activeEvents: [...(state.activeEvents ?? []), event]
  };
}

export function markRoomReadyForNextRound(state: GameState, playerId: string): GameState {
  if (state.phase !== 'report') return state;
  const player = state.players.find((candidate) => candidate.id === playerId);
  if (!player || player.isBot) return state;
  const updated = {
    ...state,
    nextRoundReadyPlayerIds: Array.from(
      new Set([...(state.nextRoundReadyPlayerIds ?? []), playerId])
    )
  };
  return advanceRoomRoundIfReady(updated);
}

export function createRestartedRoomState(state: GameState): GameState {
  const humans = state.players
    .filter((player) => !player.isBot)
    .sort((left, right) => Number(right.isHost) - Number(left.isHost));
  const host = humans.find((player) => player.isHost) ?? humans[0];
  if (!host) return state;
  const hostFirm = state.firms.find((firm) => firm.ownerId === host.id || firm.id === host.firmId);
  const fresh = buildInitialRoomState(
    state.settings,
    host.id,
    host.name,
    hostFirm?.name ?? host.name
  );
  const players = fresh.players.map((seat, index) => {
    const human = humans[index];
    return human
      ? { ...seat, id: human.id, name: human.name, isHost: human.isHost, isBot: false }
      : seat;
  });
  const firms = fresh.firms.map((firm, index) => {
    const player = players[index];
    const human = humans[index];
    const priorFirm = human
      ? state.firms.find((item) => item.ownerId === human.id || item.id === human.firmId)
      : null;
    return {
      ...firm,
      ownerId: player.id,
      name: human ? priorFirm?.name ?? human.name : firm.name,
      isBot: player.isBot,
      botPersonality: player.isBot ? firm.botPersonality : undefined
    };
  });
  const event = generateRoundEvent(fresh, 1);
  return {
    ...fresh,
    players,
    firms,
    activeEvents: [event],
    nextRoundReadyPlayerIds: [],
    restartReadyPlayerIds: [],
    isPaused: false,
    pendingTeacherEvent: null
  };
}

export function markRoomReadyForRestart(state: GameState, playerId: string): GameState {
  if (state.phase !== 'finished') return state;
  const player = state.players.find((candidate) => candidate.id === playerId);
  if (!player || player.isBot) return state;
  const readyState = {
    ...state,
    restartReadyPlayerIds: Array.from(
      new Set([...(state.restartReadyPlayerIds ?? []), playerId])
    )
  };
  const humans = state.players.filter((candidate) => !candidate.isBot);
  if (!humans.length || !humans.every((human) => readyState.restartReadyPlayerIds!.includes(human.id))) {
    return readyState;
  }
  return createRestartedRoomState(readyState);
}

export function markPlayerLeftRoom(state: GameState, playerId: string): GameState {
  const player = state.players.find((candidate) => candidate.id === playerId);
  if (!player || player.isBot) return state;

  const remainingHumans = state.players.filter(
    (candidate) => !candidate.isBot && candidate.id !== playerId
  );
  const firmIndex = state.firms.findIndex(
    (firm) => firm.id === player.firmId || firm.ownerId === playerId
  );
  const botPlayer = {
    ...player,
    isBot: true,
    isHost: false
  };
  const departedFirm = firmIndex >= 0 ? state.firms[firmIndex] : null;
  const botFirm = departedFirm
    ? {
        ...departedFirm,
        isBot: true,
        botDifficulty: state.settings.botDifficulty,
        botPersonality: departedFirm.botPersonality ?? assignBotPersonality(firmIndex)
      }
    : null;
  const promotedHostId = player.isHost ? remainingHumans[0]?.id : undefined;
  const updated: GameState = {
    ...state,
    phaseDeadlineMs: remainingHumans.length === 0 ? null : state.phaseDeadlineMs,
    isPaused: remainingHumans.length === 0 ? false : state.isPaused,
    pendingTeacherEvent: remainingHumans.length === 0 ? null : state.pendingTeacherEvent,
    players: state.players.map((candidate) => {
      if (candidate.id === playerId) return botPlayer;
      if (candidate.id === promotedHostId) return { ...candidate, isHost: true };
      return candidate;
    }),
    firms: botFirm
      ? state.firms.map((firm, index) => (index === firmIndex ? botFirm : firm))
      : state.firms,
    pendingDecisions: departedFirm
      ? Object.fromEntries(
          Object.entries(state.pendingDecisions).filter(([firmId]) => firmId !== departedFirm.id)
        )
      : state.pendingDecisions,
    readyPlayerIds: state.readyPlayerIds.filter((readyId) => readyId !== playerId),
    nextRoundReadyPlayerIds: (state.nextRoundReadyPlayerIds ?? []).filter(
      (readyId) => readyId !== playerId
    ),
    restartReadyPlayerIds: (state.restartReadyPlayerIds ?? []).filter(
      (readyId) => readyId !== playerId
    ),
    electionState: state.electionState
      ? {
          ...state.electionState,
          humanVotes: Object.fromEntries(
            Object.entries(state.electionState.humanVotes).filter(
              ([voterId]) => voterId !== playerId
            )
          )
        }
      : state.electionState
  };

  if (updated.phase === 'business') {
    const activeHumans = updated.players.filter(
      (candidate) => !candidate.isBot && !candidate.isBankrupt
    );
    if (
      activeHumans.length > 0 &&
      activeHumans.every((human) => updated.readyPlayerIds.includes(human.id))
    ) {
      return { ...updated, phase: 'consumer', readyPlayerIds: [] };
    }
  }

  if (updated.phase === 'report') {
    return advanceRoomRoundIfReady(completeElection(updated));
  }

  if (updated.phase === 'finished') {
    const humans = updated.players.filter((candidate) => !candidate.isBot);
    if (
      humans.length > 0 &&
      humans.every((human) => updated.restartReadyPlayerIds?.includes(human.id))
    ) {
      return createRestartedRoomState(updated);
    }
  }
  return updated;
}
