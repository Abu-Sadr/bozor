import type { CityConfig, FirmDecision, HokimPolicy } from './types';

export interface DemandFirmInput {
  firmId: string;
  price: number;
  effectivePrice: number;
  advertising: number;
  adStockPrev: number;
  quality: number;
  availableStock: number;
  fixedCost: number;
  avc: number;
}

export interface DemandOptions {
  priceRef?: number;
  budgetShare?: number;
  demandMultiplier?: number;
}

const SEGMENT_WEIGHTS = [0.35, 0.45, 0.2] as const;
const SEGMENT_INCOME_MULT = [0.7, 1.0, 1.6] as const;
const SEGMENT_QMAX = [8, 10, 12] as const;
const DEFAULT_BUDGET_SHARE_OMEGA = 0.055;
const A_REF = 1_000_000;
const BETA_AD = 0.35;
const GAMMA_QUALITY = 0.3;

export function getSeasonalMultiplier(city: CityConfig, round: number): number {
  if (city.seasonalAmplitude === 0 || city.seasonalPeriod <= 0) {
    return 1;
  }
  const angle = (2 * Math.PI * (round - 1)) / city.seasonalPeriod;
  return 1 + city.seasonalAmplitude * Math.sin(angle);
}

export function getEffectivePrice(price: number, policy: HokimPolicy): number {
  const safePrice = Math.max(1, Math.round(price));
  if (policy.priceCeilingEnabled && policy.priceCeiling !== null && policy.priceCeiling > 0) {
    return Math.min(safePrice, Math.round(policy.priceCeiling));
  }
  return safePrice;
}

export function computeEffectiveAd(adSpend: number, prevAdStock: number): number {
  return Math.max(0, prevAdStock * 0.5 + Math.max(0, adSpend));
}

export function computeMarketDemand(
  city: CityConfig,
  firms: DemandFirmInput[],
  policy: HokimPolicy,
  round: number,
  totalFirmSlots: number,
  options?: DemandOptions
): Record<string, number> {
  const result: Record<string, number> = {};
  if (firms.length === 0) {
    return result;
  }

  const pRef = options?.priceRef ?? 2 * city.avc;
  const omega = options?.budgetShare ?? DEFAULT_BUDGET_SHARE_OMEGA;
  const demandMult = options?.demandMultiplier ?? 1.0;
  const seasonal = getSeasonalMultiplier(city, round);
  const N = 700 * Math.max(1, totalFirmSlots) * seasonal * demandMult;

  for (const f of firms) {
    result[f.firmId] = 0;
  }

  for (let seg = 0; seg < 3; seg++) {
    const w = SEGMENT_WEIGHTS[seg];
    const B = city.walletBase * SEGMENT_INCOME_MULT[seg] + Math.max(0, policy.residentSubsidy);
    const Qmax = SEGMENT_QMAX[seg];
    const theta = city.thetaSegments[seg];
    const alpha = city.alphaSegments[seg];

    const expU: number[] = [];
    let sumExpU = 0;

    for (const f of firms) {
      const pEff = Math.max(1, f.effectivePrice);
      const adEff = computeEffectiveAd(f.advertising, f.adStockPrev);
      const u =
        theta -
        alpha * (pEff / pRef) +
        BETA_AD * Math.log(1 + adEff / A_REF) +
        GAMMA_QUALITY * f.quality;
      const clampedU = Math.max(-20, Math.min(20, u));
      const e = Math.exp(clampedU);
      expU.push(e);
      sumExpU += e;
    }

    const denom = 1 + sumExpU;

    for (let i = 0; i < firms.length; i++) {
      const f = firms[i];
      const pEff = Math.max(1, f.effectivePrice);
      const s_ij = expU[i] / denom;
      const budgetCap = (omega * B) / pEff;
      const perResidentQty = Math.min(Qmax, budgetCap);
      result[f.firmId] += N * w * s_ij * perResidentQty;
    }
  }

  for (const f of firms) {
    result[f.firmId] = Math.max(0, Math.round(result[f.firmId]));
  }

  return result;
}

export function computeNumericalElasticity(
  city: CityConfig,
  targetFirm: DemandFirmInput,
  competitors: DemandFirmInput[],
  policy: HokimPolicy,
  round: number,
  totalFirmSlots: number,
  options?: DemandOptions
): number {
  const basePrice = Math.max(100, targetFirm.price);
  const pLow = Math.max(1, Math.round(basePrice * 0.99));
  const pHigh = Math.max(pLow + 1, Math.round(basePrice * 1.01));

  const firmLow: DemandFirmInput = {
    ...targetFirm,
    price: pLow,
    effectivePrice: getEffectivePrice(pLow, policy)
  };
  const firmHigh: DemandFirmInput = {
    ...targetFirm,
    price: pHigh,
    effectivePrice: getEffectivePrice(pHigh, policy)
  };

  const qLow = computeMarketDemand(
    city,
    [firmLow, ...competitors],
    policy,
    round,
    totalFirmSlots,
    options
  )[targetFirm.firmId];

  const qHigh = computeMarketDemand(
    city,
    [firmHigh, ...competitors],
    policy,
    round,
    totalFirmSlots,
    options
  )[targetFirm.firmId];

  const qAvg = (qLow + qHigh) / 2;
  const pAvg = (pLow + pHigh) / 2;
  if (qAvg <= 0 || pHigh === pLow) {
    return 0;
  }
  const dQ = qHigh - qLow;
  const dP = pHigh - pLow;
  return Number(((dQ / qAvg) / (dP / pAvg)).toFixed(2));
}

export function findBestPriceCounterfactual(
  city: CityConfig,
  targetFirm: DemandFirmInput,
  competitors: DemandFirmInput[],
  policy: HokimPolicy,
  round: number,
  totalFirmSlots: number,
  decision: FirmDecision,
  options?: DemandOptions
): { bestPrice: number; expectedProfit: number } {
  const center = Math.max(city.avc, decision.price || city.avc * 2);
  const minP = Math.max(Math.round(city.avc * 0.7), Math.round(center * 0.7));
  const maxP = Math.round(center * 1.3);
  const steps = 12;
  const stepSize = Math.max(50, Math.round((maxP - minP) / steps));

  let bestPrice = center;
  let bestProfit = Number.NEGATIVE_INFINITY;

  for (let p = minP; p <= maxP; p += stepSize) {
    const pEff = getEffectivePrice(p, policy);
    const candidate: DemandFirmInput = {
      ...targetFirm,
      price: p,
      effectivePrice: pEff
    };
    const demandMap = computeMarketDemand(
      city,
      [candidate, ...competitors],
      policy,
      round,
      totalFirmSlots,
      options
    );
    const qDemand = demandMap[targetFirm.firmId] ?? 0;
    const sold = Math.min(qDemand, Math.max(targetFirm.availableStock, decision.quantity));
    const revenue = sold * pEff;
    const cost =
      decision.quantity * targetFirm.avc + targetFirm.fixedCost + decision.advertising;
    const preTax = revenue - cost;
    const tax = preTax > 0 ? Math.floor(preTax * policy.profitTaxRate) : 0;
    const net = preTax - tax;

    if (net > bestProfit) {
      bestProfit = net;
      bestPrice = p;
    }
  }

  return {
    bestPrice,
    expectedProfit: Number.isFinite(bestProfit) ? Math.round(bestProfit) : 0
  };
}