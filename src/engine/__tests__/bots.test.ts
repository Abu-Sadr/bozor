import { describe, expect, it } from 'vitest';
import { getEffectiveCityIndustry } from '../../data/industries';
import { buildInitialRoomState } from '../../transport/localTransport';
import { decideBotFirmMove, optimizeBotLiveDecision, updateBotLiveDecisions } from '../bots';
import type { RoomSettings } from '../types';

const settings: RoomSettings = {
  roomCode: 'BOTLIVE',
  cityId: 'tashkent',
  industryId: 'bakery',
  firmCount: 4,
  rulerPreset: 'neoclassic',
  timerSeconds: 300,
  electionInterval: 3,
  learningMode: false,
  totalRounds: 5,
  botDifficulty: 'smart',
  seed: 42
};

describe('live bot decisions', () => {
  it('re-optimizes active bots for the current market and respects the price ceiling', () => {
    const state = buildInitialRoomState(settings, 'human', 'Human', 'Human firm');
    for (const bot of state.firms.filter((firm) => firm.isBot)) {
      bot.lastDecision = { ...bot.lastDecision, quantity: 0 };
    }
    state.policy.priceCeilingEnabled = true;
    state.policy.priceCeiling = 4_000;
    const city = getEffectiveCityIndustry(settings.cityId, settings.industryId);

    const updated = updateBotLiveDecisions(state, city, 1.1);
    const bots = updated.firms.filter((firm) => firm.isBot && firm.status === 'active');
    expect(bots.length).toBeGreaterThan(0);
    expect(updated.phase).toBe('business');
    expect(updated.reports).toEqual(state.reports);
    for (const bot of bots) {
      const decision = updated.pendingDecisions[bot.id];
      expect(decision).toBeDefined();
      expect(decision.price).toBeLessThanOrEqual(4_000);
      expect(decision.quantity).toBeLessThanOrEqual(bot.capacity);
    }
  });

  it('respects 20, 35, and 60 second bot review intervals', () => {
    const state = buildInitialRoomState(settings, 'human', 'Human', 'Human firm');
    const bots = state.firms.filter((firm) => firm.isBot);
    for (const [index, bot] of bots.entries()) {
      bot.botDifficulty = (['smart', 'normal', 'easy'] as const)[index];
      bot.cash = 0;
      bot.lastDecision = { ...bot.lastDecision, quantity: 0 };
    }
    const city = getEffectiveCityIndustry(settings.cityId, settings.industryId);
    const start = 100_000;
    const first = updateBotLiveDecisions(state, city, 1, start);
    expect(first.botDecisionUpdatedAt?.[bots[0].id]).toBe(start);
    expect(first.botDecisionUpdatedAt?.[bots[1].id]).toBe(start);
    expect(first.botDecisionUpdatedAt?.[bots[2].id]).toBe(start);

    const beforeTwenty = updateBotLiveDecisions(first, city, 1, start + 19_999);
    expect(beforeTwenty.botDecisionUpdatedAt?.[bots[0].id]).toBe(start);
    const atTwenty = updateBotLiveDecisions(beforeTwenty, city, 1, start + 20_000);
    expect(atTwenty.botDecisionUpdatedAt?.[bots[0].id]).toBe(start + 20_000);
    expect(atTwenty.botDecisionUpdatedAt?.[bots[1].id]).toBe(start);

    const atThirtyFive = updateBotLiveDecisions(atTwenty, city, 1, start + 35_000);
    expect(atThirtyFive.botDecisionUpdatedAt?.[bots[1].id]).toBe(start + 35_000);
    expect(atThirtyFive.botDecisionUpdatedAt?.[bots[2].id]).toBe(start);
    const atSixty = updateBotLiveDecisions(atThirtyFive, city, 1, start + 60_000);
    expect(atSixty.botDecisionUpdatedAt?.[bots[2].id]).toBe(start + 60_000);
  });

  it('does not plan production or advertising beyond an insolvent bot firm cash balance', () => {
    const state = buildInitialRoomState(settings, 'human', 'Human', 'Human firm');
    const bot = state.firms.find((firm) => firm.isBot)!;
    bot.cash = 0;
    const city = getEffectiveCityIndustry(settings.cityId, settings.industryId);

    const updated = updateBotLiveDecisions(state, city);
    expect(updated.pendingDecisions[bot.id].quantity).toBe(0);
    expect(updated.pendingDecisions[bot.id].advertising).toBe(0);
  });

  it('adapts its offer when a human competitor changes their price', () => {
    const state = buildInitialRoomState(settings, 'human', 'Human', 'Human firm');
    const humanFirm = state.firms[0];
    const bot = state.firms.find((firm) => firm.isBot)!;
    for (const firm of state.firms) {
      if (firm.isBot && firm.id !== bot.id) firm.status = 'bankrupt';
    }
    const city = getEffectiveCityIndustry(settings.cityId, settings.industryId);
    const cheapCompetition = {
      ...state.pendingDecisions,
      [humanFirm.id]: { ...humanFirm.lastDecision, price: 1_000 }
    };
    const expensiveCompetition = {
      ...state.pendingDecisions,
      [humanFirm.id]: { ...humanFirm.lastDecision, price: 24_000 }
    };

    const undercutMarketDecision = optimizeBotLiveDecision(
      bot, state.firms, cheapCompetition, city, state.policy, 1, 'smart'
    );
    const premiumMarketDecision = optimizeBotLiveDecision(
      bot, state.firms, expensiveCompetition, city, state.policy, 1, 'smart'
    );

    expect([
      undercutMarketDecision.price,
      undercutMarketDecision.quantity,
      undercutMarketDecision.advertising
    ]).not.toEqual([
      premiumMarketDecision.price,
      premiumMarketDecision.quantity,
      premiumMarketDecision.advertising
    ]);
  });

  it('raises price and plans more output after a reported shortage', () => {
    const state = buildInitialRoomState(settings, 'human', 'Human', 'Human firm');
    const bot = state.firms.find((firm) => firm.isBot)!;
    bot.lastDecision = { ...bot.lastDecision, price: 6_000, quantity: 3_600 };
    bot.lastNetProfit = 1_000_000;
    bot.lastUnitsSold = 3_600;
    bot.lastUnmetDemand = 500;
    bot.inventory = 10;
    const city = getEffectiveCityIndustry(settings.cityId, settings.industryId);

    const decision = decideBotFirmMove(bot, state.firms, city, 2, settings.seed, 'smart');
    expect(decision.price).toBeGreaterThan(bot.lastDecision.price);
    expect(decision.quantity).toBeGreaterThan(bot.lastUnitsSold);
    expect(decision.quantity).toBeLessThanOrEqual(bot.capacity);

    const liveDecision = optimizeBotLiveDecision(
      bot,
      state.firms,
      state.pendingDecisions,
      city,
      state.policy,
      2,
      'smart'
    );
    expect(liveDecision.price).toBeGreaterThan(bot.lastDecision.price);
    expect(liveDecision.quantity).toBeGreaterThan(bot.lastDecision.quantity);
    expect(liveDecision.quantity).toBeLessThanOrEqual(bot.capacity);
  });
});
