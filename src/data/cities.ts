import type { CityConfig, CityId } from '../engine/types';

/**
 * Geography and base cost parameters for the baseline industry ("Выпечка и еда").
 * No political laws are stored here.
 */
export const CITIES: Record<CityId, CityConfig> = {
  tashkent: {
    id: 'tashkent',
    fixedCost: 8_000_000,
    avc: 3_000,
    walletBase: 1_500_000,
    storageCostPerUnit: 150,
    capacityDefault: 12_000,
    alphaSegments: [1.3, 1.0, 0.7],
    thetaSegments: [-0.2, -0.4, -0.6],
    seasonalAmplitude: 0,
    seasonalPeriod: 8
  },
  samarkand: {
    id: 'samarkand',
    fixedCost: 5_000_000,
    avc: 3_000,
    walletBase: 1_000_000,
    storageCostPerUnit: 150,
    capacityDefault: 12_000,
    alphaSegments: [1.7, 1.4, 1.0],
    thetaSegments: [0.2, -0.1, -0.4],
    seasonalAmplitude: 0.4,
    seasonalPeriod: 8
  },
  bukhara: {
    id: 'bukhara',
    fixedCost: 3_000_000,
    avc: 3_000,
    walletBase: 1_000_000,
    storageCostPerUnit: 150,
    capacityDefault: 12_000,
    alphaSegments: [2.8, 2.3, 1.8],
    thetaSegments: [1.1, 0.7, 0.3],
    seasonalAmplitude: 0,
    seasonalPeriod: 8
  },
  fergana: {
    id: 'fergana',
    fixedCost: 3_000_000,
    avc: 2_200,
    walletBase: 800_000,
    storageCostPerUnit: 120,
    capacityDefault: 12_000,
    alphaSegments: [2.0, 1.6, 1.2],
    thetaSegments: [0.5, 0.1, -0.2],
    seasonalAmplitude: 0,
    seasonalPeriod: 8
  }
};

export const CITY_LIST: CityConfig[] = [
  CITIES.tashkent,
  CITIES.samarkand,
  CITIES.bukhara,
  CITIES.fergana
];