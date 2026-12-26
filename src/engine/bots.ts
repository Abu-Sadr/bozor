import { createRng, deriveSeed } from './rng';
import { computeMarketDemand, getEffectivePrice } from './demand';
import type {
  BotDifficulty,
  BotPersonality,
  CityConfig,
  FirmDecision,
  FirmState,
  GameState,
  HokimPolicy,
  RulerPreset
} from './types';

export function createDefaultPolicy(preset: RulerPreset = 'neoclassic'): HokimPolicy {
  if (preset === 'keynesian') {
    return {
      rulerName: 'ruler_keynesian',
      rulerPreset: 'keynesian',
      profitTaxRate: 0.18,
      priceCeilingEnabled: false,
      priceCeiling: null,
      residentSubsidy: 120_000,
      murabahaMarkupPerUnit: 250,
      mudarabaBankShare: 0.3
    };
  }
  return {
    rulerName: 'ruler_neoclassic',
    rulerPreset: 'neoclassic',
    profitTaxRate: 0.12,
    priceCeilingEnabled: false,
    priceCeiling: null,
    residentSubsidy: 0,
    murabahaMarkupPerUnit: 300,
    mudarabaBankShare: 0.3
  };
}

const PERSONALITY_LIST: BotPersonality[] = ['discounter', 'premium', 'cautious'];

export function assignBotPersonality(index: number): BotPersonality {
  return PERSONALITY_LIST[index % PERSONALITY_LIST.length];
}

/** Fallback move for rounds where the host has not published a live bot decision. */
export function decideBotFirmMove(
  firm: FirmState,
  allFirms: FirmState[],
  city: CityConfig,
  round: number,
  seed: number,
  difficulty: BotDifficulty
): FirmDecision {
  const rng = createRng(deriveSeed(seed, round, firm.id.length, Math.round(firm.cash)));
  const personality = firm.botPersonality ?? 'cautious';
  const prev = firm.lastDecision;
  const fixedCost = firm.fixedCost ?? city.fixedCost;

  const activeCompetitors = allFirms.filter((f) => f.status === 'active' && f.id !== firm.id);
  const avgCompPrice =
    activeCompetitors.length > 0
      ? Math.round(
          activeCompetitors.reduce((sum, c) => sum + c.lastDecision.price, 0) /
            activeCompetitors.length
        )
      : city.avc * 2;

  let price: number;
  if (round === 1) {
    const base = city.avc * 2;
    if (personality === 'discounter') price = Math.round(base * 0.95);
    else if (personality === 'premium') price = Math.round(base * 1.08);
    else price = base;
  } else {
    const prevProfit = firm.lastNetProfit;
    const noiseFactor =
      difficulty === 'easy' ? 0.06 : difficulty === 'normal' ? 0.03 : 0.015;
    const noise = 1 + (rng() * 2 - 1) * noiseFactor;

    const hadShortage =
      (firm.lastUnmetDemand ?? 0) > 0 ||
      (firm.lastUnitsSold > 0 && firm.inventory <= Math.max(50, firm.lastUnitsSold * 0.05));
    let step = 1.0;
    if (hadShortage) {
      step = personality === 'premium' ? 1.05 : 1.03;
    } else if (prevProfit < 0) {
      step = personality === 'discounter' ? 0.95 : 1.05;
    } else if (firm.inventory > firm.lastUnitsSold * 0.25) {
      step = 0.95;
    } else if (firm.inventory === 0 && firm.lastUnitsSold > 0) {
      step = 1.05;
    } else {
      step = rng() > 0.5 ? 1.05 : 0.95;
    }

    let target = Math.round(prev.price * step * noise);
    if (personality === 'discounter') {
      target = Math.min(target, Math.round(avgCompPrice * 1.02));
    } else if (personality === 'premium') {
      target = Math.max(target, Math.round(avgCompPrice * 0.98));
    }

    const minSafe = Math.round(city.avc * 1.15);
    const maxSafe = Math.round(city.avc * 4.0);
    price = Math.max(minSafe, Math.min(maxSafe, Math.round(target / 50) * 50));
  }

  const baseQty =
    round === 1
      ? personality === 'discounter'
        ? 4_200
        : personality === 'premium'
          ? 3_200
          : 3_600
      : Math.max(
          800,
          Math.round(
            (firm.lastUnitsSold > 0
              ? (firm.lastUnitsSold + (firm.lastUnmetDemand ?? 0)) * 1.05
              : 3_200) - firm.inventory * 0.8
          )
        );

  const maxAffordableQty = Math.max(0, Math.floor((firm.cash - fixedCost * 0.5) / city.avc));
  const quantity = Math.max(0, Math.min(firm.capacity, baseQty, maxAffordableQty));

  let advertising = 300_000;
  if (personality === 'premium') advertising = 600_000;
  else if (personality === 'discounter') advertising = 200_000;
  if (firm.cash < fixedCost + quantity * city.avc + advertising) {
    advertising = 0;
  }

  return {
    firmId: firm.id,
    price,
    quantity,
    advertising,
    quality: 1.0
  };
}

export function optimizeBotLiveDecision(
  firm: FirmState,
  allFirms: FirmState[],
  currentDecisions: Record<string, FirmDecision>,
  city: CityConfig,
  policy: HokimPolicy,
  round: number,
  difficulty: BotDifficulty,
  demandMultiplier = 1,
  unitsAlreadyBought = 0
): FirmDecision {
  const current = currentDecisions[firm.id] ?? firm.lastDecision;
  const fixedCost = firm.fixedCost ?? city.fixedCost;
  const activeFirms = allFirms.filter((candidate) => candidate.status === 'active');
  const competitorPrices = activeFirms
    .filter((candidate) => candidate.id !== firm.id)
    .map((candidate) =>
      getEffectivePrice(
        (currentDecisions[candidate.id] ?? candidate.lastDecision).price,
        policy
      )
    );
  const averageCompetitorPrice = competitorPrices.length
    ? competitorPrices.reduce((sum, price) => sum + price, 0) / competitorPrices.length
    : city.avc * 2;
  const priceLimit = policy.priceCeilingEnabled && policy.priceCeiling !== null
    ? Math.max(1, Math.min(city.avc * 4, policy.priceCeiling))
    : Math.round(city.avc * 4);
  const shortagePressure =
    (firm.lastUnmetDemand ?? 0) > 0 ||
    (firm.lastUnitsSold > 0 && firm.inventory <= Math.max(50, firm.lastUnitsSold * 0.05));
  const minPrice = Math.min(
    priceLimit,
    Math.max(1, Math.round(city.avc * 1.05), shortagePressure ? Math.round(current.price * 1.03) : 0)
  );
  const quality = Math.max(0.1, current.quality || 1);
  const ijaraRent = (firm.ijaraContracts ?? [])
    .filter((contract) => contract.active && contract.roundsRemaining > 0)
    .reduce((sum, contract) => sum + contract.rentPerRound, 0);
  const reservedRent = Math.min(firm.cash, ijaraRent);
  const priceFactors = difficulty === 'easy'
    ? [0.9, 1, 1.1]
    : difficulty === 'smart'
      ? [0.8, 0.9, 0.95, 1, 1.05, 1.1, 1.2]
      : [0.85, 0.925, 1, 1.075, 1.15];
  const quantityFractions = difficulty === 'easy'
    ? [0.5, 1]
    : difficulty === 'smart'
      ? [0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1]
      : [0.25, 0.5, 0.75, 1];
  const advertisingFactors = difficulty === 'easy'
    ? [0, 1]
    : difficulty === 'smart'
      ? [0, 0.25, 0.5, 1, 1.5, 2]
      : [0, 0.5, 1, 1.5];
  const priceAnchors = [current.price, averageCompetitorPrice, city.avc * 2];
  const prices = Array.from(new Set([
    ...priceAnchors.map((price) => Math.round(price / 50) * 50),
    ...priceAnchors.flatMap((anchor) =>
      priceFactors.map((factor) => Math.round((anchor * factor) / 50) * 50)
    )
  ])).map((price) => Math.max(minPrice, Math.min(priceLimit, price)));
  const maxQuantity = Math.max(
    0,
    Math.min(
      firm.capacity,
      Math.floor(
        Math.max(0, firm.cash - fixedCost - reservedRent) /
          Math.max(1, city.avc * quality)
      )
    )
  );
  const recentDemandTarget = Math.max(
    0,
    Math.round((firm.lastUnitsSold + (firm.lastUnmetDemand ?? 0)) * 1.05 - firm.inventory * 0.8)
  );
  const quantities = Array.from(new Set([
    Math.max(0, Math.min(maxQuantity, Math.round(current.quantity))),
    Math.min(maxQuantity, recentDemandTarget),
    ...quantityFractions.map((fraction) => Math.round(maxQuantity * fraction))
  ]));
  const maxAdvertising = Math.max(0, firm.cash - fixedCost - reservedRent);
  const ads = Array.from(new Set([
    Math.max(0, Math.min(maxAdvertising, Math.round(current.advertising))),
    ...advertisingFactors.map((factor) =>
      Math.max(0, Math.min(maxAdvertising, Math.round(300_000 * factor)))
    )
  ]));
  const reservedSales = Math.max(0, Math.round(unitsAlreadyBought));
  const demandCache = new Map<string, number>();

  const getDemand = (price: number, advertising: number): number => {
    const key = `${price}:${advertising}`;
    const cached = demandCache.get(key);
    if (cached !== undefined) return cached;
    const candidate: FirmDecision = { ...current, price, advertising };
    const demandInputs = activeFirms.map((candidateFirm) => {
      const decision = candidateFirm.id === firm.id
        ? candidate
        : currentDecisions[candidateFirm.id] ?? candidateFirm.lastDecision;
      return {
        firmId: candidateFirm.id,
        price: decision.price,
        effectivePrice: getEffectivePrice(decision.price, policy),
        advertising: decision.advertising,
        adStockPrev: candidateFirm.adStock,
        quality: decision.quality || candidateFirm.quality || 1,
        availableStock:
          candidateFirm.inventory +
          Math.min(candidateFirm.capacity, Math.max(0, decision.quantity)),
        fixedCost: candidateFirm.fixedCost ?? fixedCost,
        avc: city.avc
      };
    });
    const demand = computeMarketDemand(
      city,
      demandInputs,
      policy,
      round,
      allFirms.length,
      { demandMultiplier }
    )[firm.id] ?? 0;
    demandCache.set(key, demand);
    return demand;
  };

  const estimateProfit = (decision: FirmDecision, demand: number): number => {
    const quantity = Math.min(maxQuantity, Math.max(0, Math.round(decision.quantity)));
    const advertising = Math.max(0, Math.min(maxAdvertising, Math.round(decision.advertising)));
    const stockAvailable = firm.inventory + quantity;
    const effectivePrice = getEffectivePrice(decision.price, policy);
    const expectedSales = Math.min(stockAvailable, Math.max(demand, reservedSales));
    const revenue = expectedSales * effectivePrice;
    const storageCost = Math.floor(stockAvailable * city.avc * 0.02);
    const salesTax = Math.floor(revenue * (policy.salesTaxRate ?? 0));
    const preTaxProfit =
      revenue -
      quantity * city.avc * quality -
      fixedCost -
      advertising -
      storageCost -
      Math.min(firm.cash, ijaraRent) -
      salesTax;
    const profitTax = preTaxProfit > 0
      ? Math.floor(preTaxProfit * policy.profitTaxRate)
      : 0;
    return preTaxProfit - profitTax;
  };

  let bestDecision: FirmDecision = {
    ...current,
    price: Math.max(minPrice, Math.min(priceLimit, current.price)),
    quantity: Math.max(0, Math.min(maxQuantity, current.quantity)),
    advertising: Math.max(0, Math.min(maxAdvertising, current.advertising)),
    quality,
    declaredQuality: current.declaredQuality ?? quality
  };
  let bestProfit = Number.NEGATIVE_INFINITY;

  for (const price of prices) {
    for (const quantity of quantities) {
      const affordableAdvertising = Math.max(
        0,
        firm.cash - fixedCost - reservedRent - quantity * city.avc * quality
      );
      for (const requestedAdvertising of ads) {
        const advertising = Math.min(requestedAdvertising, affordableAdvertising);
        const option: FirmDecision = { ...bestDecision, price, quantity, advertising };
        const estimatedProfit = estimateProfit(option, getDemand(price, advertising));
        if (estimatedProfit > bestProfit) {
          bestProfit = estimatedProfit;
          bestDecision = option;
        }
      }
    }
  }

  if (shortagePressure && maxQuantity > Math.max(0, Math.round(current.quantity))) {
    const shortageFloor = Math.min(
      maxQuantity,
      Math.max(Math.round(current.quantity) + 1, recentDemandTarget)
    );
    bestDecision = {
      ...bestDecision,
      quantity: Math.max(bestDecision.quantity, shortageFloor)
    };
    const affordableAdvertising = Math.max(
      0,
      firm.cash - fixedCost - reservedRent - bestDecision.quantity * city.avc * quality
    );
    bestDecision.advertising = Math.min(bestDecision.advertising, affordableAdvertising);
  }

  return bestDecision;
}

export function updateBotLiveDecisions(
  state: GameState,
  city: CityConfig,
  demandMultiplier = 1,
  now = Date.now()
): GameState {
  if (
    (state.phase !== 'business' && state.phase !== 'consumer') ||
    state.isPaused
  ) {
    return state;
  }

  const decisions = { ...state.pendingDecisions };
  const updatedAt = state.botDecisionUpdatedRound === state.currentRound
    ? { ...(state.botDecisionUpdatedAt ?? {}) }
    : {};
  let decisionsChanged = false;
  let timestampsChanged = false;
  const intervalByDifficulty = { easy: 60_000, normal: 35_000, smart: 20_000 } as const;
  for (const firm of state.firms) {
    if (!firm.isBot || firm.status !== 'active') continue;
    const interval = intervalByDifficulty[firm.botDifficulty ?? state.settings.botDifficulty];
    const lastUpdate = updatedAt[firm.id];
    if (lastUpdate !== undefined && now - lastUpdate < interval) continue;

    const unitsAlreadyBought = state.pendingPurchases
      .filter((purchase) => purchase.targetFirmId === firm.id)
      .reduce((sum, purchase) => sum + purchase.quantity, 0);
    const currentDecision = decisions[firm.id] ?? firm.lastDecision;
    const availableStock = firm.inventory + Math.min(firm.capacity, Math.max(0, currentDecision.quantity));
    const marketInputs = state.firms
      .filter((candidate) => candidate.status === 'active')
      .map((candidate) => {
        const decision = decisions[candidate.id] ?? candidate.lastDecision;
        return {
          firmId: candidate.id,
          price: decision.price,
          effectivePrice: getEffectivePrice(decision.price, state.policy),
          advertising: decision.advertising,
          adStockPrev: candidate.adStock,
          quality: decision.quality || candidate.quality || 1,
          availableStock: candidate.inventory + Math.min(candidate.capacity, Math.max(0, decision.quantity)),
          fixedCost: candidate.fixedCost ?? city.fixedCost,
          avc: city.avc
        };
      });
    const projectedDemand = computeMarketDemand(
      city,
      marketInputs,
      state.policy,
      state.currentRound,
      state.firms.length,
      { demandMultiplier }
    )[firm.id] ?? 0;
    const remainingStock = Math.max(0, availableStock - unitsAlreadyBought);
    const shortage = projectedDemand > remainingStock;
    const excessStock = remainingStock - projectedDemand > Math.max(100, remainingStock * 0.15);
    if (!shortage && !excessStock) continue;

    const nextDecision = optimizeBotLiveDecision(
      firm,
      state.firms,
      decisions,
      city,
      state.policy,
      state.currentRound,
      state.settings.botDifficulty,
      demandMultiplier,
      unitsAlreadyBought
    );
    if (
      !Object.prototype.hasOwnProperty.call(decisions, firm.id) ||
      nextDecision.price !== currentDecision.price ||
      nextDecision.quantity !== currentDecision.quantity ||
      nextDecision.advertising !== currentDecision.advertising ||
      nextDecision.quality !== currentDecision.quality
    ) {
      decisionsChanged = true;
    }
    decisions[firm.id] = nextDecision;
    updatedAt[firm.id] = now;
    timestampsChanged = true;
  }

  if (!decisionsChanged && !timestampsChanged) return state;
  return {
    ...state,
    pendingDecisions: decisionsChanged ? decisions : state.pendingDecisions,
    botDecisionUpdatedAt: updatedAt,
    botDecisionUpdatedRound: state.currentRound
  };
}
