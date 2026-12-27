import { describe, expect, it } from 'vitest';
import { getEffectiveCityIndustry } from '../../data/industries';
import { assignBotPersonality, createDefaultPolicy } from '../bots';
import { assertLedgerBalanced } from '../ledger';
import {
  evaluateBotDealResponse,
  executeBuyoutDeal,
  executeMusharakaDeal,
  forecastMnaImpact
} from '../mna';
import { applyMayorPolicyConstraints, createElectionCandidates, resolveElection } from '../politics';
import { resolveRound } from '../round';
import type { DealOffer, FirmDecision, FirmState, GameState, PlayerState, RoomSettings } from '../types';

function makeStage2State(): GameState {
  const eff = getEffectiveCityIndustry('tashkent', 'bakery');
  const settings: RoomSettings = {
    roomCode: 'ST2TST',
    cityId: 'tashkent',
    industryId: 'bakery',
    caseId: 'free_market',
    firmCount: 4,
    rulerPreset: 'neoclassic',
    timerSeconds: 300,
    electionInterval: 3,
    learningMode: true,
    totalRounds: 5,
    botDifficulty: 'normal',
    seed: 101
  };

  const firms: FirmState[] = [];
  const players: PlayerState[] = [];

  for (let i = 0; i < 4; i++) {
    const firmId = `firm_${i}`;
    const playerId = `player_${i}`;
    firms.push({
      id: firmId,
      ownerId: playerId,
      name: `Bozor #${i + 1}`,
      isBot: i > 0,
      botPersonality: i > 0 ? assignBotPersonality(i) : undefined,
      botDifficulty: i > 0 ? 'normal' : undefined,
      cash: 50_000_000,
      inventory: 500,
      capacity: eff.capacityDefault,
      adStock: 100_000,
      quality: 1.0,
      status: 'active',
      lastDecision: {
        firmId,
        price: 6_000,
        quantity: 3_000,
        advertising: 200_000,
        quality: 1.0
      },
      lastRevenue: 18_000_000,
      lastNetProfit: 3_000_000,
      lastUnitsSold: 3_000,
      lastMarketShare: 0.25,
      murabahaContracts: [],
      mudarabaContracts: [],
      qardContracts: []
    });

    players.push({
      id: playerId,
      name: i === 0 ? 'Sardor' : `AI-${i}`,
      isBot: i > 0,
      isHost: i === 0,
      firmId,
      personalCash: 1_500_000,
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
    settings,
    phase: 'consumer',
    currentRound: 2,
    phaseDeadlineMs: null,
    policy: createDefaultPolicy('neoclassic'),
    treasuryBalance: 100_000_000,
    mudarabaPoolBalance: 0,
    sadaqaPoolBalance: 25_000_000,
    prevPriceIndex: 1.0,
    firms,
    players,
    pendingDecisions: {},
    pendingPurchases: [],
    readyPlayerIds: [],
    reports: [],
    eventLog: []
  };
}

describe('Bozor Stage 2 engine (M&A, Musharaka, Muhtasib, Politics)', () => {
  it('blocks buyout when buyer lacks cash and leaves state intact on rejection', () => {
    const state = makeStage2State();
    const tooExpensiveOffer: DealOffer = {
      id: 'off_1',
      roomCode: 'ST2TST',
      kind: 'buyout',
      fromPlayerId: 'player_0',
      fromFirmId: 'firm_0',
      toPlayerId: 'player_1',
      toFirmId: 'firm_1',
      roundCreated: 2,
      expiresRound: 3,
      status: 'pending',
      comment: 'Buyout test',
      buyoutPrice: 80_000_000
    };

    const blocked = executeBuyoutDeal(state, tooExpensiveOffer, 'test');
    expect(blocked.error).toBe('insufficient_funds');
    expect(blocked.nextState.firms[0].cash).toBe(50_000_000);
    expect(blocked.nextState.firms[1].status).toBe('active');

    const botEval = evaluateBotDealResponse({ ...tooExpensiveOffer, buyoutPrice: 10_000_000 }, state);
    expect(botEval.accepted).toBe(false);
  });

  it('executes buyout deal cleanly with ledger sum === 0 and transfers assets', () => {
    const state = makeStage2State();
    state.firms[0].cash = 90_000_000;
    const offer: DealOffer = {
      id: 'off_buy_ok',
      roomCode: 'ST2TST',
      kind: 'buyout',
      fromPlayerId: 'player_0',
      fromFirmId: 'firm_0',
      toPlayerId: 'player_1',
      toFirmId: 'firm_1',
      roundCreated: 2,
      expiresRound: 3,
      status: 'pending',
      comment: 'Fair buyout',
      buyoutPrice: 60_000_000
    };

    const res = executeBuyoutDeal(state, offer, 'buyout_ok');
    expect(res.error).toBeUndefined();
    assertLedgerBalanced(res.ledger);

    const buyerFirm = res.nextState.firms.find((f) => f.id === 'firm_0')!;
    const targetFirm = res.nextState.firms.find((f) => f.id === 'firm_1')!;
    const seller = res.nextState.players.find((p) => p.id === 'player_1')!;

    expect(buyerFirm.cash).toBe(90_000_000 - 60_000_000 + 50_000_000);
    expect(buyerFirm.inventory).toBe(1_000);
    expect(buyerFirm.capacity).toBe(24_000);
    expect(targetFirm.status).toBe('bankrupt');
    expect(seller.personalCash).toBe(1_500_000 + 60_000_000);
    expect(seller.exitedViaBuyout).toBe(true);
  });

  it('executes Musharaka merger, combines assets, and shares round profit via ledger', () => {
    const state = makeStage2State();
    const forecast = forecastMnaImpact(state.firms, 'firm_0', 'firm_1');
    expect(forecast.mergedMarketShare).toBe(0.5);
    expect(forecast.hhiAfter).toBeGreaterThan(forecast.hhiBefore);

    const offer: DealOffer = {
      id: 'off_mush',
      roomCode: 'ST2TST',
      kind: 'musharaka',
      fromPlayerId: 'player_0',
      fromFirmId: 'firm_0',
      toPlayerId: 'player_1',
      toFirmId: 'firm_1',
      roundCreated: 2,
      expiresRound: 3,
      status: 'pending',
      comment: '50/50 Musharaka',
      musharakaSenderShare: 0.5,
      managerIsSender: true
    };

    const botResp = evaluateBotDealResponse(offer, state);
    expect(botResp.accepted).toBe(true);

    const merged = executeMusharakaDeal(state, offer, 'mush_ok');
    assertLedgerBalanced(merged.ledger);
    const joint = merged.nextState.firms.find((f) => f.id === 'firm_0')!;
    expect(joint.cash).toBe(100_000_000);
    expect(joint.inventory).toBe(1_000);
    expect(joint.musharakaShares?.length).toBe(2);

    const decisions: Record<string, FirmDecision> = {};
    for (const f of merged.nextState.firms) {
      if (f.status === 'active') {
        decisions[f.id] = {
          firmId: f.id,
          price: 6_000,
          quantity: 4_000,
          advertising: 200_000,
          quality: 1.0
        };
      }
    }
    const roundRes = resolveRound(merged.nextState, decisions, []);
    assertLedgerBalanced(roundRes.report.ledger);
    const mushTxs = roundRes.report.ledger.filter((t) => t.type === 'musharaka_share');
    expect(mushTxs.length).toBeGreaterThan(0);
  });

  it('detects Muhtasib ghash & collusion with zero monetary fines and balanced ledger', () => {
    const state = makeStage2State();
    state.directMessages = [
      {
        id: 'dm_1',
        roomCode: 'ST2TST',
        round: 2,
        fromPlayerId: 'player_0',
        toPlayerId: 'player_1',
        text: 'Let us raise prices together',
        createdAt: Date.now()
      }
    ];

    const decisions: Record<string, FirmDecision> = {
      firm_0: { firmId: 'firm_0', price: 9_000, quantity: 3_000, advertising: 0, quality: 0.8, declaredQuality: 1.2 },
      firm_1: { firmId: 'firm_1', price: 9_000, quantity: 3_000, advertising: 0, quality: 1.0, declaredQuality: 1.0 },
      firm_2: { firmId: 'firm_2', price: 6_000, quantity: 3_000, advertising: 0, quality: 1.0, declaredQuality: 1.0 },
      firm_3: { firmId: 'firm_3', price: 6_000, quantity: 3_000, advertising: 0, quality: 1.0, declaredQuality: 1.0 }
    };

    const res = resolveRound(state, decisions, []);
    assertLedgerBalanced(res.report.ledger);
    expect(res.report.sanctions && res.report.sanctions.length).toBeGreaterThan(0);
    const p0 = res.nextPlayers.find((p) => p.id === 'player_0')!;
    expect(p0.trustScore).toBeLessThan(100);
  });

  it('flags boycott language in private messages and deal proposals without monetary penalties', () => {
    const state = makeStage2State();
    const round = state.currentRound;
    state.directMessages = [
      {
        id: 'dm_boycott',
        roomCode: state.settings.roomCode,
        round,
        fromPlayerId: 'player_0',
        toPlayerId: 'player_1',
        text: 'Давайте бойкотировать конкурента',
        createdAt: Date.now()
      }
    ];
    state.dealProposals = [
      {
        id: 'proposal_boycott',
        round,
        fromFirmId: 'firm_0',
        toFirmId: 'firm_1',
        kind: 'custom_agreement',
        termsSummary: 'We will boycott the competitor',
        status: 'accepted'
      }
    ];

    const decisions = Object.fromEntries(
      state.firms.map((firm) => [firm.id, firm.lastDecision])
    ) as Record<string, FirmDecision>;
    const result = resolveRound(state, decisions, []);
    const boycottSanctions = (result.report.sanctions ?? []).filter(
      (sanction) => sanction.violation === 'boycott'
    );

    assertLedgerBalanced(result.report.ledger);
    expect(boycottSanctions.map((sanction) => sanction.targetFirmId).sort()).toEqual([
      'firm_0',
      'firm_1'
    ]);
    expect(boycottSanctions.every((sanction) => sanction.refundAmount === 0)).toBe(true);
  });

  it('enforces mayor tax step constraint (+/-10 p.p.) and resolves elections', () => {
    const state = makeStage2State();
    const constrained = applyMayorPolicyConstraints(
      state.policy,
      { profitTaxRate: 0.5 },
      state.treasuryBalance,
      state.players.length
    );
    expect(constrained.profitTaxRate).toBe(0.22); // 0.12 + max 0.10

    const candidates = createElectionCandidates(state);
    const res = resolveElection(state, {
      round: 3,
      status: 'voting',
      candidates,
      humanVotes: { player_0: 'bot_mayor_keynesian' },
      winnerPlayerId: null
    });
    expect(res.completedElection.status).toBe('completed');
    expect(res.winner.playerId).toBeTruthy();

    const ceramics = getEffectiveCityIndustry('samarkand', 'ceramics');
    expect(ceramics.avc).toBeGreaterThan(3_000);
  });
});