import { describe, expect, it } from 'vitest';
import { CITIES } from '../../data/cities';
import {
  buildFirmAccountingStatements,
  computeForecastAccuracy,
  exportRoomReportsToCsv
} from '../accounting';
import { assignBotPersonality, createDefaultPolicy } from '../bots';
import { applyBankAction } from '../bankActions';
import {
  calculateZakat,
  canRequestQardAlHasan,
  createIjaraContract,
  createRahnPledge,
  createSalamContract,
  IJARA_RENT_PER_ROUND
} from '../islamicBank';
import { assertLedgerBalanced } from '../ledger';
import { resolveRound } from '../round';
import type { FirmDecision, FirmState, GameState, PlayerState, RoomSettings } from '../types';

function makeStage3State(): GameState {
  const city = CITIES.tashkent;
  const settings: RoomSettings = {
    roomCode: 'ST3TST',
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
    seed: 303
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
        quality: 1.0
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

describe('Bozor Stage 3 engine (Ijara, Salam, Rahn, Sales Tax, Zakat, Accounting, CSV)', () => {
  it('applies a valid online-compatible Murabaha action and rejects actions after the report phase', () => {
    const state = makeStage3State();
    const result = applyBankAction(state, 'player_0', {
      kind: 'murabaha',
      units: 100,
      installments: 2
    });

    expect(result.nextState?.firms[0].inventory).toBe(100);
    expect(result.nextState?.treasuryBalance).toBeLessThan(state.treasuryBalance);
    expect(result.nextState?.pendingBankLedger).toHaveLength(1);
    if (result.nextState?.pendingBankLedger) {
      assertLedgerBalanced(result.nextState.pendingBankLedger);
    }

    const closed = applyBankAction({ ...state, phase: 'report' }, 'player_0', {
      kind: 'murabaha',
      units: 100,
      installments: 2
    });
    expect(closed).toEqual({ nextState: null, errorKey: 'game_phase_report' });
  });

  it('applies sales tax, Ijara rent, and forecast accuracy with ledger === 0', () => {
    const state = makeStage3State();
    state.firms[0].ijaraContracts = [createIjaraContract('ij_1', 'firm_0', 1)];
    const policy = {
      ...createDefaultPolicy('neoclassic'),
      salesTaxRate: 0.1
    };

    const decisions: Record<string, FirmDecision> = {
      firm_0: {
        firmId: 'firm_0',
        price: 6_000,
        quantity: 3_500,
        advertising: 200_000,
        quality: 1.0,
        forecastUnits: 3_400,
        forecastProfit: 2_000_000
      },
      firm_1: { firmId: 'firm_1', price: 6_000, quantity: 3_500, advertising: 200_000, quality: 1.0 },
      firm_2: { firmId: 'firm_2', price: 6_000, quantity: 3_500, advertising: 200_000, quality: 1.0 },
      firm_3: { firmId: 'firm_3', price: 6_000, quantity: 3_500, advertising: 200_000, quality: 1.0 }
    };

    const res = resolveRound(state, decisions, [], policy);
    assertLedgerBalanced(res.report.ledger);

    const fr0 = res.report.firmReports.find((r) => r.firmId === 'firm_0')!;
    expect(fr0.ijaraRentPaid).toBe(IJARA_RENT_PER_ROUND);
    expect(fr0.salesTaxPaid).toBe(Math.floor(fr0.revenue * 0.1));
    expect(fr0.forecastAccuracyPct).toBe(
      Math.round(computeForecastAccuracy(
        decisions.firm_0.forecastUnits,
        decisions.firm_0.forecastProfit,
        fr0.totalUnitsSold,
        fr0.netProfit
      )! * 100)
    );

    const p0 = res.nextPlayers.find((p) => p.id === 'player_0')!;
    expect(p0.forecastCount).toBe(1);

    const stmts = buildFirmAccountingStatements(res.nextFirms[0], fr0, 3_000);
    expect(stmts.balanceSheet.totalAssets).toBeGreaterThan(0);
    expect(stmts.pnl.salesTax).toBe(fr0.salesTaxPaid);

    const csv = exportRoomReportsToCsv({ ...state, reports: [res.report] });
    expect(csv).toContain('sales_tax');
    expect(csv).toContain('Bozor #1');
  });

  it('delivers Salam prepaid units in deliveryRound and unlocks Rahn higher Qard threshold', () => {
    const state = makeStage3State();
    state.currentRound = 2;
    state.firms[0].salamContracts = [createSalamContract('sal_1', 'firm_0', 1, 1_000, 3_000)];
    state.firms[0].cash = 30_000_000;

    // Without Rahn, 30M >= 25M threshold -> blocked
    expect(canRequestQardAlHasan(state.firms[0]).allowed).toBe(false);

    // With Rahn pledge, threshold becomes 35M -> allowed
    state.firms[0].inventory = 1_000;
    state.firms[0].rahnPledges = [createRahnPledge('rahn_1', 'firm_0', 2, 1_000, 3_000)];
    expect(canRequestQardAlHasan(state.firms[0]).allowed).toBe(true);

    const decisions: Record<string, FirmDecision> = {};
    for (const f of state.firms) {
      decisions[f.id] = { firmId: f.id, price: 6_000, quantity: 2_000, advertising: 0, quality: 1.0 };
    }
    const res = resolveRound(state, decisions, []);
    assertLedgerBalanced(res.report.ledger);
    expect(res.nextFirms[0].salamContracts![0].delivered).toBe(true);
  });

  it('computes Zakat cleanly respecting Nisab and Hawl', () => {
    const below = calculateZakat({
      businessCash: 40_000_000,
      inventoryValue: 10_000_000,
      personalCash: 5_000_000,
      mudarabaBalance: 0,
      shortTermPayables: 0,
      nisabUzs: 85_000_000,
      hawlCompleted: true
    });
    expect(below.meetsNisab).toBe(false);
    expect(below.zakatDue).toBe(0);

    const noHawl = calculateZakat({
      businessCash: 90_000_000,
      inventoryValue: 10_000_000,
      personalCash: 0,
      mudarabaBalance: 0,
      shortTermPayables: 0,
      nisabUzs: 85_000_000,
      hawlCompleted: false
    });
    expect(noHawl.meetsNisab).toBe(true);
    expect(noHawl.zakatDue).toBe(0);

    const due = calculateZakat({
      businessCash: 90_000_000,
      inventoryValue: 10_000_000,
      personalCash: 10_000_000,
      mudarabaBalance: 0,
      shortTermPayables: 10_000_000,
      nisabUzs: 85_000_000,
      hawlCompleted: true
    });
    expect(due.netZakatableWealth).toBe(100_000_000);
    expect(due.zakatDue).toBe(2_500_000);

    expect(computeForecastAccuracy(1000, 5_000_000, 1000, 5_000_000)).toBe(1);
  });
});