import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import { CITIES } from '../../data/cities';
import { buildFirmAccountingStatements, exportRoomReportsToCsv } from '../accounting';
import { assignBotPersonality, createDefaultPolicy } from '../bots';
import { createIjaraContract, IJARA_RENT_PER_ROUND } from '../islamicBank';
import { assertLedgerBalanced } from '../ledger';
import { executeMusharakaDeal } from '../mna';
import { shouldElectBeforeRound } from '../roomLifecycle';
import { computeLeaderboard, resolveRound } from '../round';
import type { DealOffer, FirmDecision, FirmState, GameState, PlayerState, RoomSettings } from '../types';

const persistedValues = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (key: string) => persistedValues.get(key) ?? null,
  setItem: (key: string, value: string) => persistedValues.set(key, value),
  removeItem: (key: string) => persistedValues.delete(key),
  clear: () => persistedValues.clear(),
  key: (index: number) => Array.from(persistedValues.keys())[index] ?? null,
  get length() {
    return persistedValues.size;
  }
});

const { useAppStore } = await import('../../store/useAppStore');

function makeFixtureState(overrides?: Partial<GameState>): GameState {
  const city = CITIES.tashkent;
  const settings: RoomSettings = {
    roomCode: 'BUGFIX',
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
    seed: 555,
    electionsEnabled: true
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
      inventory: 0,
      capacity: city.capacityDefault,
      adStock: 0,
      quality: 1.0,
      status: 'active',
      lastDecision: {
        firmId,
        price: 6_000,
        quantity: 3_500,
        advertising: 200_000,
        quality: 1.0,
        declaredQuality: 1.0
      },
      lastRevenue: 0,
      lastNetProfit: 0,
      lastUnitsSold: 0,
      lastMarketShare: 0,
      murabahaContracts: [],
      mudarabaContracts: [],
      qardContracts: [],
      ijaraContracts: [],
      salamContracts: [],
      rahnPledges: []
    });
    players.push({
      id: playerId,
      name: i === 0 ? 'Sardor' : `AI-${i}`,
      isBot: i > 0,
      isHost: i === 0,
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
    settings,
    phase: 'business',
    currentRound: 1,
    phaseDeadlineMs: Date.now() + 60_000,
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
    eventLog: [],
    ...overrides
  };
}

afterEach(() => {
  useAppStore.setState({ gameState: null, appliedToTurnDecision: null });
});

afterAll(() => {
  vi.unstubAllGlobals();
});

describe('Bugfix regression suite', () => {
  it('deducts salesTax from endingCash in sync with ledger and accounting statements', () => {
    const state = makeFixtureState({
      policy: { ...createDefaultPolicy('neoclassic'), salesTaxRate: 0.1 }
    });
    const decisions: Record<string, FirmDecision> = {};
    for (const f of state.firms) {
      decisions[f.id] = { ...f.lastDecision };
    }

    const res = resolveRound(state, decisions, []);
    assertLedgerBalanced(res.report.ledger);

    const fr0 = res.report.firmReports[0];
    expect(fr0.salesTaxPaid).toBe(Math.floor(fr0.revenue * 0.1));
    const stmts = buildFirmAccountingStatements(res.nextFirms[0], fr0, 3_000);
    // Cash change must match revenue - raw - fixed - ad - storage - ijara - salesTax - profitTax
    const expectedCash =
      50_000_000 +
      fr0.revenue -
      fr0.rawMaterialCost -
      fr0.fixedCost -
      fr0.advertisingCost -
      fr0.storageCost -
      (fr0.ijaraRentPaid ?? 0) -
      (fr0.salesTaxPaid ?? 0) -
      fr0.taxPaid;
    expect(fr0.endingCash).toBe(expectedCash);
    expect(stmts.pnl.salesTax).toBe(fr0.salesTaxPaid);
  });

  it('scales rawMaterialCost by decision.quality', () => {
    const state = makeFixtureState();
    const decisions: Record<string, FirmDecision> = {};
    for (const f of state.firms) {
      decisions[f.id] =
        f.id === 'firm_0'
          ? { ...f.lastDecision, quantity: 1_000, quality: 1.3, declaredQuality: 1.3 }
          : { ...f.lastDecision };
    }

    const res = resolveRound(state, decisions, []);
    const fr0 = res.report.firmReports[0];
    expect(fr0.rawMaterialCost).toBe(1_000 * Math.round(3_000 * 1.3));
  });

  it('uses active Ijara contracts for capacity bonus, charges rent only while active, and expires cleanly', () => {
    const state = makeFixtureState();
    // Keep raw-material affordability from limiting production in the second round.
    state.firms[0].cash = 100_000_000;
    const ij = { ...createIjaraContract('ij_exp', 'firm_0', 1), roundsRemaining: 1 };
    state.firms[0].ijaraContracts = [ij];
    const baseCapacity = state.firms[0].capacity;

    const decisions: Record<string, FirmDecision> = {};
    for (const f of state.firms) {
      decisions[f.id] =
        f.id === 'firm_0'
          ? { ...f.lastDecision, quantity: baseCapacity + 1_500 }
          : { ...f.lastDecision };
    }

    const r1 = resolveRound(state, decisions, []);
    expect(r1.report.firmReports[0].produced).toBe(baseCapacity + 1_500);
    expect(r1.report.firmReports[0].ijaraRentPaid).toBe(IJARA_RENT_PER_ROUND);
    expect(r1.nextFirms[0].ijaraContracts![0].active).toBe(false);
    expect(r1.nextFirms[0].ijaraContracts![0].roundsRemaining).toBe(0);
    expect(r1.nextFirms[0].capacity).toBe(baseCapacity);

    // Round 2: expired Ijara does not charge rent or expand capacity beyond baseCapacity
    const state2 = {
      ...state,
      currentRound: 2,
      firms: r1.nextFirms,
      players: r1.nextPlayers
    };
    const r2 = resolveRound(state2, decisions, []);
    expect(r2.report.firmReports[0].produced).toBe(baseCapacity);
    expect(r2.report.firmReports[0].ijaraRentPaid).toBe(0);
  });

  it('detects ghash from current-round decisions and caps Muhtasib refund at actual endingCash', () => {
    const state = makeFixtureState();
    // Low cash + high fixed cost so firm finishes near/at loss; declaredQuality > quality triggers ghash
    state.firms[0].cash = 9_000_000;
    state.firms[0].lastDecision = {
      firmId: 'firm_0',
      price: 6_000,
      quantity: 500,
      advertising: 0,
      quality: 1.0,
      declaredQuality: 1.0
    };

    const decisions: Record<string, FirmDecision> = {
      firm_0: {
        firmId: 'firm_0',
        price: 3_100, // low price -> loss after 8M fixed cost
        quantity: 500,
        advertising: 0,
        quality: 0.8,
        declaredQuality: 1.3
      },
      firm_1: { ...state.firms[1].lastDecision },
      firm_2: { ...state.firms[2].lastDecision },
      firm_3: { ...state.firms[3].lastDecision }
    };

    const res = resolveRound(state, decisions, []);
    assertLedgerBalanced(res.report.ledger);
    const ghashSanction = (res.report.sanctions ?? []).find(
      (s) => s.targetFirmId === 'firm_0' && s.violation === 'ghash'
    );
    expect(ghashSanction).toBeDefined();
    expect(res.nextFirms[0].cash).toBeGreaterThanOrEqual(0);
    expect(res.report.firmReports[0].endingCash).toBe(res.nextFirms[0].cash);

    const refundTx = res.report.ledger.find(
      (tx) => tx.type === 'muhtasib_refund' && tx.entries.some((e) => e.accountId === 'firm:firm_0')
    );
    if (ghashSanction!.refundAmount > 0) {
      expect(refundTx).toBeDefined();
      const firmEntry = refundTx!.entries.find((e) => e.accountId === 'firm:firm_0')!;
      expect(Math.abs(firmEntry.amount)).toBe(ghashSanction!.refundAmount);
    } else {
      expect(refundTx).toBeUndefined();
    }
  });

  it('keeps Musharaka co-owner active (non-bankrupt) and includes share in leaderboard', () => {
    const state = makeFixtureState();
    const offer: DealOffer = {
      id: 'off_mush_co',
      roomCode: 'BUGFIX',
      kind: 'musharaka',
      fromPlayerId: 'player_0',
      fromFirmId: 'firm_0',
      toPlayerId: 'player_1',
      toFirmId: 'firm_1',
      roundCreated: 1,
      expiresRound: 3,
      status: 'pending',
      comment: 'Co-ownership test',
      musharakaSenderShare: 0.6,
      managerIsSender: true
    };
    const merged = executeMusharakaDeal(state, offer, 'mush_co');
    expect(merged.nextState.firms.find((firm) => firm.id === 'firm_0')?.fixedCost).toBe(12_000_000);
    const decisions: Record<string, FirmDecision> = {};
    for (const f of merged.nextState.firms) {
      if (f.status === 'active') decisions[f.id] = { ...f.lastDecision };
    }
    const res = resolveRound(merged.nextState, decisions, []);
    const partnerPlayer = res.nextPlayers.find((p) => p.id === 'player_1')!;
    expect(partnerPlayer.isBankrupt).toBe(false);

    const lb = computeLeaderboard(res.nextPlayers, res.nextFirms);
    const partnerEntry = lb.find((e) => e.playerId === 'player_1')!;
    expect(partnerEntry.isBankrupt).toBe(false);
    expect(partnerEntry.endingCapital).toBeGreaterThan(partnerPlayer.personalCash);
  });

  it('neutralizes CSV formula injection strings without altering negative numbers', () => {
    const state = makeFixtureState();
    state.firms[0].name = '=CMD|calc';
    state.reports = [
      {
        round: 1,
        policyUsed: state.policy,
        firmReports: [
          {
            firmId: 'firm_0',
            firmName: '=CMD|calc',
            effectivePrice: 6_000,
            produced: 1_000,
            availableStock: 1_000,
            humanUnitsSold: 0,
            botUnitsSold: 500,
            spilloverUnitsSold: 0,
            totalUnitsSold: 500,
            unmetDemand: 0,
            spoiledUnits: 75,
            endingInventory: 425,
            revenue: 3_000_000,
            rawMaterialCost: 3_000_000,
            fixedCost: 8_000_000,
            advertisingCost: 0,
            storageCost: 75_000,
            preTaxProfit: -8_075_000,
            taxPaid: 0,
            mudarabaInvestorSharePaid: 0,
            netProfit: -8_075_000,
            endingCash: 41_925_000,
            marketShare: 1,
            numericalElasticity: -1.2,
            bestPriceEstimate: 6_000,
            bestPriceExpectedProfit: -5_000_000,
            wentBankrupt: false
          }
        ],
        macro: {
          round: 1,
          gdp: 0,
          priceIndex: 1,
          inflationRate: 0,
          giniWealth: 0,
          hhi: 10_000,
          treasuryBalance: 100_000_000,
          unmetDemandShare: 0,
          visibleShortageUnits: 0
        },
        ledger: []
      }
    ];

    const csv = exportRoomReportsToCsv(state);
    expect(csv).toContain("'=CMD|calc");
    expect(csv).toContain('-8075000');
  });

  it('respects electionInterval === 5 without firing at round 3 and supports repeated applySandboxToTurn', () => {
    const state = makeFixtureState();
    state.settings.electionInterval = 5;
    state.settings.totalRounds = 5;
    expect(shouldElectBeforeRound(state.settings, 3)).toBe(false);
    expect(shouldElectBeforeRound(state.settings, 5)).toBe(true);

    useAppStore.setState({ gameState: state, localPlayerId: 'player_0', onlineMode: false });
    useAppStore.getState().applySandboxToTurn(7_000, 2_500, 100_000);
    const first = useAppStore.getState().appliedToTurnDecision!;
    expect(first.price).toBe(7_000);
    expect(useAppStore.getState().gameState?.pendingDecisions.firm_0.price).toBe(7_000);

    // Simulate GameRoomPage clearing draft, then user applies a second time in the same round
    useAppStore.getState().clearAppliedDecision();
    useAppStore.getState().applySandboxToTurn(8_500, 2_000, 200_000);
    const second = useAppStore.getState().appliedToTurnDecision!;
    expect(second.appliedNonce).toBeGreaterThan(first.appliedNonce);
    expect(second.price).toBe(8_500);
    expect(useAppStore.getState().gameState?.pendingDecisions.firm_0.price).toBe(8_500);
  });
});
