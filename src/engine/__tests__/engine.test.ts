import { describe, expect, it } from 'vitest';
import { CITIES } from '../../data/cities';
import { assignBotPersonality, createDefaultPolicy, decideBotFirmMove } from '../bots';
import { computeMarketDemand, computeNumericalElasticity } from '../demand';
import { previewMurabaha } from '../islamicBank';
import { assertLedgerBalanced, splitAmount, splitInstallments } from '../ledger';
import { resolveRound } from '../round';
import type { FirmDecision, FirmState, GameState, PlayerState, RoomSettings } from '../types';

function makeTestGameState(
  cityId: keyof typeof CITIES = 'tashkent',
  firmCount: 4 | 6 | 8 | 10 = 6,
  seed: number = 42
): GameState {
  const city = CITIES[cityId];
  const policy = createDefaultPolicy('neoclassic');
  const settings: RoomSettings = {
    roomCode: 'TEST01',
    cityId,
    industryId: 'bakery',
    firmCount,
    rulerPreset: 'neoclassic',
    timerSeconds: 300,
    electionInterval: 3,
    learningMode: true,
    totalRounds: 5,
    botDifficulty: 'normal',
    seed
  };

  const firms: FirmState[] = [];
  const players: PlayerState[] = [];

  for (let i = 0; i < firmCount; i++) {
    const firmId = `firm_${i}`;
    const playerId = `player_${i}`;
    const isBot = i > 0;
    firms.push({
      id: firmId,
      ownerId: playerId,
      name: isBot ? `Bot Bakery ${i}` : 'Player Bakery',
      isBot,
      botPersonality: isBot ? assignBotPersonality(i) : undefined,
      botDifficulty: isBot ? 'normal' : undefined,
      cash: 50_000_000,
      inventory: 0,
      capacity: city.capacityDefault,
      adStock: 0,
      quality: 1,
      status: 'active',
      lastDecision: {
        firmId,
        price: city.avc * 2,
        quantity: 3_600,
        advertising: 300_000,
        quality: 1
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
      name: isBot ? `Bot ${i}` : 'Sardor',
      isBot,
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
    policy,
    treasuryBalance: 100_000_000,
    mudarabaPoolBalance: 0,
    sadaqaPoolBalance: 20_000_000,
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

describe('Bozor economic engine (Stage 1)', () => {
  it('produces identical results for identical inputs and seed', () => {
    const stateA = makeTestGameState('samarkand', 6, 12345);
    const stateB = makeTestGameState('samarkand', 6, 12345);

    const decisionsA: Record<string, FirmDecision> = {};
    const decisionsB: Record<string, FirmDecision> = {};

    for (const f of stateA.firms) {
      decisionsA[f.id] = decideBotFirmMove(f, stateA.firms, CITIES.samarkand, 1, 12345, 'normal');
    }
    for (const f of stateB.firms) {
      decisionsB[f.id] = decideBotFirmMove(f, stateB.firms, CITIES.samarkand, 1, 12345, 'normal');
    }

    const resA = resolveRound(stateA, decisionsA, []);
    const resB = resolveRound(stateB, decisionsB, []);

    expect(resA.report.macro).toEqual(resB.report.macro);
    expect(resA.report.firmReports).toEqual(resB.report.firmReports);
    expect(resA.nextFirms).toEqual(resB.nextFirms);
  });

  it('calibrates rational bots to earn 3-15% of starting capital per round in all 4 cities', () => {
    const cityIds: Array<keyof typeof CITIES> = ['tashkent', 'samarkand', 'bukhara', 'fergana'];
    for (const cityId of cityIds) {
      const state = makeTestGameState(cityId, 6, 999);
      const city = CITIES[cityId];
      const decisions: Record<string, FirmDecision> = {};
      for (const f of state.firms) {
        decisions[f.id] = decideBotFirmMove(f, state.firms, city, 1, 999, 'normal');
      }

      const res = resolveRound(state, decisions, []);
      const avgBotNetProfit =
        res.report.firmReports.reduce((s, r) => s + r.netProfit, 0) /
        res.report.firmReports.length;
      const returnPct = (avgBotNetProfit / 50_000_000) * 100;

      expect(returnPct).toBeGreaterThanOrEqual(3);
      expect(returnPct).toBeLessThanOrEqual(15);
    }
  });

  it('results in a loss when selling price equals AVC', () => {
    const state = makeTestGameState('tashkent', 6, 77);
    const city = CITIES.tashkent;
    const decisions: Record<string, FirmDecision> = {};
    for (const f of state.firms) {
      decisions[f.id] = {
        firmId: f.id,
        price: f.id === 'firm_0' ? city.avc : city.avc * 2,
        quantity: 3_000,
        advertising: 200_000,
        quality: 1
      };
    }

    const res = resolveRound(state, decisions, []);
    const targetReport = res.report.firmReports.find((r) => r.firmId === 'firm_0')!;
    expect(targetReport.netProfit).toBeLessThan(0);
  });

  it('price increase lowers demand, and stronger in Bukhara than in Tashkent', () => {
    const policy = createDefaultPolicy('neoclassic');

    const computeDropRatio = (cityId: keyof typeof CITIES) => {
      const city = CITIES[cityId];
      const comps = Array.from({ length: 5 }, (_, i) => ({
        firmId: `c_${i}`,
        price: city.avc * 2,
        effectivePrice: city.avc * 2,
        advertising: 300_000,
        adStockPrev: 0,
        quality: 1,
        availableStock: 10_000,
        fixedCost: city.fixedCost,
        avc: city.avc
      }));

      const baseTarget = {
        firmId: 'target',
        price: city.avc * 2,
        effectivePrice: city.avc * 2,
        advertising: 300_000,
        adStockPrev: 0,
        quality: 1,
        availableStock: 10_000,
        fixedCost: city.fixedCost,
        avc: city.avc
      };

      const highPrice = Math.round(city.avc * 2 * 1.25);
      const q1 = computeMarketDemand(city, [baseTarget, ...comps], policy, 1, 6)['target'];
      const q2 = computeMarketDemand(
        city,
        [{ ...baseTarget, price: highPrice, effectivePrice: highPrice }, ...comps],
        policy,
        1,
        6
      )['target'];

      const elasticity = computeNumericalElasticity(city, baseTarget, comps, policy, 1, 6);
      return { dropRatio: (q1 - q2) / q1, elasticity };
    };

    const tashkent = computeDropRatio('tashkent');
    const bukhara = computeDropRatio('bukhara');

    expect(tashkent.dropRatio).toBeGreaterThan(0);
    expect(bukhara.dropRatio).toBeGreaterThan(tashkent.dropRatio);
    expect(Math.abs(bukhara.elasticity)).toBeGreaterThan(Math.abs(tashkent.elasticity));
  });

  it('creates visible shortage when price ceiling is below equilibrium', () => {
    const state = makeTestGameState('tashkent', 6, 55);
    const city = CITIES.tashkent;
    const decisions: Record<string, FirmDecision> = {};
    for (const f of state.firms) {
      decisions[f.id] = {
        firmId: f.id,
        price: city.avc * 2,
        quantity: 2_500, // constrained supply vs ceiling surge
        advertising: 0,
        quality: 1
      };
    }

    const ceilingPolicy = {
      ...createDefaultPolicy('neoclassic'),
      priceCeilingEnabled: true,
      priceCeiling: 3_500 // well below 6,000 equilibrium
    };

    const res = resolveRound(state, decisions, [], ceilingPolicy);
    expect(res.report.macro.visibleShortageUnits).toBeGreaterThan(0);
    expect(res.report.macro.unmetDemandShare).toBeGreaterThan(0);
  });

  it('applies 20% profit tax giving x0.8 (+/-1 UZS) and keeps ledger balanced strictly at 0', () => {
    const state = makeTestGameState('tashkent', 6, 33);
    const decisions: Record<string, FirmDecision> = {};
    for (const f of state.firms) {
      decisions[f.id] = {
        firmId: f.id,
        price: 6_000,
        quantity: 4_000,
        advertising: 300_000,
        quality: 1
      };
    }

    const policy20 = {
      ...createDefaultPolicy('neoclassic'),
      profitTaxRate: 0.2
    };

    const res = resolveRound(state, decisions, [], policy20);
    assertLedgerBalanced(res.report.ledger);

    for (const fr of res.report.firmReports) {
      expect(Number.isInteger(fr.netProfit)).toBe(true);
      expect(Number.isInteger(fr.taxPaid)).toBe(true);
      if (fr.preTaxProfit > 0) {
        const expected = fr.preTaxProfit * 0.8;
        expect(Math.abs(fr.netProfit - expected)).toBeLessThanOrEqual(1);
      }
    }
  });

  it('splits integer amounts and Murabaha installments cleanly without riba or rounding loss', () => {
    const split = splitAmount(1_000_003, 0.3);
    expect(split.part + split.remainder).toBe(1_000_003);

    const schedule = splitInstallments(10_000_000, 3);
    expect(schedule).toEqual([3_333_333, 3_333_333, 3_333_334]);
    expect(schedule.reduce((a, b) => a + b, 0)).toBe(10_000_000);

    const murabaha = previewMurabaha(1_000, 3_000, 6, createDefaultPolicy('neoclassic'));
    expect(murabaha.supplierCost).toBe(3_000_000);
    expect(murabaha.bankMarkup).toBe(300_000);
    expect(murabaha.schedule.reduce((a, b) => a + b, 0)).toBe(murabaha.totalAmount);
  });
});