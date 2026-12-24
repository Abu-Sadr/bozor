import { CITIES } from '../data/cities';
import { computeMarketDemand, computeNumericalElasticity, getEffectivePrice } from './demand';
import { createDefaultPolicy } from './bots';
import type { CityId } from './types';

export interface BreakevenResult {
  breakEvenUnits: number;
  breakEvenRevenue: number;
  contributionMargin: number;
  safetyMarginUnits: number;
  safetyMarginPct: number;
  targetProfitUnits: number;
  targetPriceForDesiredProfit: number;
  chartPoints: Array<{ qty: number; tr: number; tc: number }>;
}

export function calculateBreakeven(
  fixedCost: number,
  avc: number,
  price: number,
  plannedQty: number,
  targetProfit: number
): BreakevenResult {
  const fc = Math.max(0, Math.round(fixedCost));
  const c = Math.max(0, Math.round(avc));
  const p = Math.max(1, Math.round(price));
  const q = Math.max(0, Math.round(plannedQty));
  const profitGoal = Math.max(0, Math.round(targetProfit));

  const cm = p - c;
  const breakEvenUnits = cm > 0 ? Math.ceil(fc / cm) : Number.POSITIVE_INFINITY;
  const breakEvenRevenue = Number.isFinite(breakEvenUnits) ? breakEvenUnits * p : 0;

  const safetyMarginUnits = Number.isFinite(breakEvenUnits) ? q - breakEvenUnits : -q;
  const safetyMarginPct =
    q > 0 && Number.isFinite(breakEvenUnits)
      ? Number((((q - breakEvenUnits) / q) * 100).toFixed(1))
      : 0;

  const targetProfitUnits = cm > 0 ? Math.ceil((fc + profitGoal) / cm) : Number.POSITIVE_INFINITY;
  const targetPriceForDesiredProfit =
    q > 0 ? Math.round(c + (fc + profitGoal) / q) : Math.round(c * 2);

  const maxChartQ = Math.max(
    q * 1.4,
    Number.isFinite(breakEvenUnits) ? breakEvenUnits * 1.8 : 6000,
    2000
  );
  const step = Math.max(100, Math.round(maxChartQ / 10));
  const chartPoints: Array<{ qty: number; tr: number; tc: number }> = [];
  for (let currQ = 0; currQ <= maxChartQ; currQ += step) {
    chartPoints.push({
      qty: currQ,
      tr: currQ * p,
      tc: fc + currQ * c
    });
  }

  return {
    breakEvenUnits: Number.isFinite(breakEvenUnits) ? breakEvenUnits : 0,
    breakEvenRevenue,
    contributionMargin: cm,
    safetyMarginUnits,
    safetyMarginPct,
    targetProfitUnits: Number.isFinite(targetProfitUnits) ? targetProfitUnits : 0,
    targetPriceForDesiredProfit,
    chartPoints
  };
}

export interface ElasticitySandboxResult {
  pointElasticity: number;
  arcElasticity: number;
  qBase: number;
  qNew: number;
  revBase: number;
  revNew: number;
  lernerIndex: number;
  revenueTestDirection: 'up' | 'down' | 'flat';
  curvePoints: Array<{ price: number; demand: number; revenue: number }>;
}

export function calculateElasticitySandbox(
  cityId: CityId,
  basePrice: number,
  newPrice: number,
  advertising: number,
  firmCount: number = 6
): ElasticitySandboxResult {
  const city = CITIES[cityId];
  const policy = createDefaultPolicy('neoclassic');

  const buildCompetitors = (count: number) =>
    Array.from({ length: Math.max(1, count - 1) }, (_, idx) => ({
      firmId: `comp_${idx}`,
      price: city.avc * 2,
      effectivePrice: city.avc * 2,
      advertising: 300_000,
      adStockPrev: 0,
      quality: 1,
      availableStock: 10_000,
      fixedCost: city.fixedCost,
      avc: city.avc
    }));

  const competitors = buildCompetitors(firmCount);
  const p1 = Math.max(100, Math.round(basePrice));
  const p2 = Math.max(100, Math.round(newPrice));

  const targetBase = {
    firmId: 'sandbox_firm',
    price: p1,
    effectivePrice: getEffectivePrice(p1, policy),
    advertising: Math.max(0, Math.round(advertising)),
    adStockPrev: 0,
    quality: 1,
    availableStock: 10_000,
    fixedCost: city.fixedCost,
    avc: city.avc
  };

  const targetNew = {
    ...targetBase,
    price: p2,
    effectivePrice: getEffectivePrice(p2, policy)
  };

  const qBase = computeMarketDemand(city, [targetBase, ...competitors], policy, 1, firmCount)[
    'sandbox_firm'
  ];
  const qNew = computeMarketDemand(city, [targetNew, ...competitors], policy, 1, firmCount)[
    'sandbox_firm'
  ];

  const pointElasticity = computeNumericalElasticity(
    city,
    targetBase,
    competitors,
    policy,
    1,
    firmCount
  );

  let arcElasticity = pointElasticity;
  if (p1 !== p2 && qBase + qNew > 0) {
    const dQ = (qNew - qBase) / ((qNew + qBase) / 2);
    const dP = (p2 - p1) / ((p2 + p1) / 2);
    arcElasticity = dP !== 0 ? Number((dQ / dP).toFixed(2)) : pointElasticity;
  }

  const revBase = qBase * p1;
  const revNew = qNew * p2;
  const lernerIndex = p1 > 0 ? Number(((p1 - city.avc) / p1).toFixed(3)) : 0;

  const revenueTestDirection =
    revNew > revBase ? 'up' : revNew < revBase ? 'down' : 'flat';

  const minP = Math.max(city.avc, Math.round(p1 * 0.6));
  const maxP = Math.round(p1 * 1.5);
  const step = Math.max(100, Math.round((maxP - minP) / 8));
  const curvePoints: Array<{ price: number; demand: number; revenue: number }> = [];
  for (let p = minP; p <= maxP; p += step) {
    const q = computeMarketDemand(
      city,
      [{ ...targetBase, price: p, effectivePrice: p }, ...competitors],
      policy,
      1,
      firmCount
    )['sandbox_firm'];
    curvePoints.push({ price: p, demand: q, revenue: p * q });
  }

  return {
    pointElasticity,
    arcElasticity,
    qBase,
    qNew,
    revBase,
    revNew,
    lernerIndex,
    revenueTestDirection,
    curvePoints
  };
}

export interface CompoundGrowthPoint {
  period: number;
  nominalCapital: number;
  realCapital: number;
  cashRealValue: number;
}

export function calculateGrowthAndInflation(
  initialCapital: number,
  reinvestReturnPct: number, // business reinvestment return per round %
  inflationPctPerRound: number, // price index growth %
  periods: number
): CompoundGrowthPoint[] {
  const cap0 = Math.max(0, Math.round(initialCapital));
  const g = reinvestReturnPct / 100;
  const inf = inflationPctPerRound / 100;
  const n = Math.max(1, Math.min(24, Math.round(periods)));

  const points: CompoundGrowthPoint[] = [];
  for (let t = 0; t <= n; t++) {
    const nominalCapital = Math.round(cap0 * Math.pow(1 + g, t));
    const priceIndex = Math.pow(1 + inf, t);
    const realCapital = Math.round(nominalCapital / Math.max(0.1, priceIndex));
    const cashRealValue = Math.round(cap0 / Math.max(0.1, priceIndex));
    points.push({
      period: t,
      nominalCapital,
      realCapital,
      cashRealValue
    });
  }
  return points;
}

/**
 * Exam-only classical compound calculation for academic exam readiness.
 * Not used in the game economy (riba is strictly prohibited in Bozor).
 */
export function calculateExamCompoundFormula(
  principal: number,
  annualRatePct: number,
  compoundingPerYear: number,
  years: number
): { futureValue: number; totalAdded: number } {
  const p = Math.max(0, Math.round(principal));
  const r = Math.max(0, annualRatePct) / 100;
  const m = Math.max(1, Math.round(compoundingPerYear));
  const t = Math.max(1, Math.round(years));
  const fv = Math.round(p * Math.pow(1 + r / m, m * t));
  return {
    futureValue: fv,
    totalAdded: fv - p
  };
}