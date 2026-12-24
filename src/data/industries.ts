import { CITIES } from './cities';
import type { CityConfig, CityId, IndustryId, IndustryPreset } from '../engine/types';

/**
 * Halal industries only.
 * Stage 1 uses "bakery"; Stage 2 activates all 5 presets via multipliers.
 */
export const INDUSTRIES: Record<IndustryId, IndustryPreset> = {
  bakery: {
    id: 'bakery',
    enabledInStage1: true,
    priceMultiplier: 1.0,
    costMultiplier: 1.0,
    budgetShare: 0.055
  },
  dried_fruits: {
    id: 'dried_fruits',
    enabledInStage1: false,
    priceMultiplier: 2.2,
    costMultiplier: 2.0,
    budgetShare: 0.045
  },
  ceramics: {
    id: 'ceramics',
    enabledInStage1: false,
    priceMultiplier: 4.5,
    costMultiplier: 3.8,
    budgetShare: 0.04
  },
  textiles: {
    id: 'textiles',
    enabledInStage1: false,
    priceMultiplier: 6.0,
    costMultiplier: 5.2,
    budgetShare: 0.055
  },
  guesthouses: {
    id: 'guesthouses',
    enabledInStage1: false,
    priceMultiplier: 18.0,
    costMultiplier: 14.0,
    budgetShare: 0.08
  }
};

export const INDUSTRY_LIST: IndustryPreset[] = Object.values(INDUSTRIES);

/**
 * Returns effective city+industry economic parameters for Stage 2 multi-industry rooms.
 */
export function getEffectiveCityIndustry(
  cityId: CityId,
  industryId: IndustryId = 'bakery',
  costShockMult: number = 1.0
): CityConfig & { budgetShare: number; priceRef: number } {
  const base = CITIES[cityId];
  const ind = INDUSTRIES[industryId] ?? INDUSTRIES.bakery;
  const avc = Math.max(100, Math.round(base.avc * ind.costMultiplier * costShockMult));
  const fixedCost = Math.round(base.fixedCost * Math.max(1, ind.costMultiplier * 0.6));
  const storageCostPerUnit = Math.max(50, Math.round(base.storageCostPerUnit * ind.costMultiplier));
  const capacityDefault = Math.max(
    1_500,
    Math.round(base.capacityDefault / Math.sqrt(ind.priceMultiplier))
  );
  const priceRef = Math.round(base.avc * 2 * ind.priceMultiplier);

  return {
    ...base,
    avc,
    fixedCost,
    storageCostPerUnit,
    capacityDefault,
    budgetShare: ind.budgetShare,
    priceRef
  };
}