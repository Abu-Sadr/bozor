import type {
  FirmRoundReport,
  FirmState,
  GameState
} from './types';

export interface FirmAccountingStatements {
  pnl: {
    revenue: number;
    salesTax: number;
    rawMaterialCost: number;
    grossProfit: number;
    fixedCost: number;
    advertisingCost: number;
    storageCost: number;
    ijaraRent: number;
    preTaxProfit: number;
    profitTax: number;
    mudarabaSharePaid: number;
    netProfit: number;
  };
  cashFlow: {
    operatingCashIn: number;
    operatingCashOut: number;
    taxesAndBankOut: number;
    netCashFlow: number;
    endingCash: number;
  };
  balanceSheet: {
    cashAsset: number;
    inventoryAsset: number;
    totalAssets: number;
    murabahaLiabilities: number;
    qardLiabilities: number;
    totalLiabilities: number;
    mudarabaInvestorEquity: number;
    ownerEquity: number;
  };
}

export function buildFirmAccountingStatements(
  firm: FirmState,
  report: FirmRoundReport,
  avc: number
): FirmAccountingStatements {
  const salesTax = report.salesTaxPaid ?? 0;
  const ijaraRent = report.ijaraRentPaid ?? 0;
  const grossProfit = report.revenue - salesTax - report.rawMaterialCost;

  const operatingCashIn = report.revenue;
  const operatingCashOut =
    report.rawMaterialCost +
    report.fixedCost +
    report.advertisingCost +
    report.storageCost +
    ijaraRent;
  const taxesAndBankOut = salesTax + report.taxPaid + report.mudarabaInvestorSharePaid;

  const cashAsset = firm.cash;
  const inventoryAsset = Math.round(firm.inventory * avc);
  const totalAssets = cashAsset + inventoryAsset;

  const murabahaLiabilities = firm.murabahaContracts.reduce(
    (s, m) => s + Math.max(0, m.remainingAmount),
    0
  );
  const qardLiabilities = firm.qardContracts.reduce(
    (s, q) => s + (q.active ? Math.max(0, q.remainingAmount) : 0),
    0
  );
  const totalLiabilities = murabahaLiabilities + qardLiabilities;

  const mudarabaInvestorEquity = firm.mudarabaContracts.reduce(
    (s, m) => s + (m.active ? Math.max(0, m.remainingCapital) : 0),
    0
  );
  const ownerEquity = totalAssets - totalLiabilities - mudarabaInvestorEquity;

  return {
    pnl: {
      revenue: report.revenue,
      salesTax,
      rawMaterialCost: report.rawMaterialCost,
      grossProfit,
      fixedCost: report.fixedCost,
      advertisingCost: report.advertisingCost,
      storageCost: report.storageCost,
      ijaraRent,
      preTaxProfit: report.preTaxProfit,
      profitTax: report.taxPaid,
      mudarabaSharePaid: report.mudarabaInvestorSharePaid,
      netProfit: report.netProfit
    },
    cashFlow: {
      operatingCashIn,
      operatingCashOut,
      taxesAndBankOut,
      netCashFlow: operatingCashIn - operatingCashOut - taxesAndBankOut,
      endingCash: report.endingCash
    },
    balanceSheet: {
      cashAsset,
      inventoryAsset,
      totalAssets,
      murabahaLiabilities,
      qardLiabilities,
      totalLiabilities,
      mudarabaInvestorEquity,
      ownerEquity
    }
  };
}

/**
 * Computes forecast accuracy (0..1) comparing predicted units & profit vs actuals.
 */
export function computeForecastAccuracy(
  forecastUnits: number | undefined,
  forecastProfit: number | undefined,
  actualUnits: number,
  actualProfit: number
): number | undefined {
  if (forecastUnits === undefined && forecastProfit === undefined) {
    return undefined;
  }
  const scores: number[] = [];
  if (forecastUnits !== undefined) {
    const denom = Math.max(100, actualUnits, forecastUnits);
    const err = Math.abs(forecastUnits - actualUnits) / denom;
    scores.push(Math.max(0, 1 - err));
  }
  if (forecastProfit !== undefined) {
    const denom = Math.max(1_000_000, Math.abs(actualProfit), Math.abs(forecastProfit));
    const err = Math.abs(forecastProfit - actualProfit) / denom;
    scores.push(Math.max(0, 1 - err));
  }
  if (scores.length === 0) return undefined;
  const avg = scores.reduce((a, b) => a + b, 0) / scores.length;
  return Number(Math.max(0, Math.min(1, avg)).toFixed(3));
}

function escapeCsv(val: string | number): string {
  if (typeof val === 'number') {
    return String(val);
  }
  let str = String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Exports all resolved round reports into UTF-8 CSV format for instructors.
 */
export function exportRoomReportsToCsv(state: GameState): string {
  const header = [
    'round',
    'city',
    'industry',
    'firm_id',
    'firm_name',
    'effective_price',
    'produced',
    'sold_total',
    'spoiled_15pct',
    'revenue',
    'sales_tax',
    'profit_tax',
    'net_profit',
    'ending_cash',
    'market_share',
    'elasticity',
    'best_price_est',
    'city_gdp',
    'city_cpi',
    'city_gini',
    'city_hhi',
    'city_shortage_units'
  ].join(',');

  const rows: string[] = [header];

  for (const rep of state.reports) {
    for (const fr of rep.firmReports) {
      rows.push(
        [
          rep.round,
          state.settings.cityId,
          state.settings.industryId,
          fr.firmId,
          fr.firmName,
          fr.effectivePrice,
          fr.produced,
          fr.totalUnitsSold,
          fr.spoiledUnits,
          fr.revenue,
          fr.salesTaxPaid ?? 0,
          fr.taxPaid,
          fr.netProfit,
          fr.endingCash,
          fr.marketShare,
          fr.numericalElasticity,
          fr.bestPriceEstimate,
          rep.macro.gdp,
          rep.macro.priceIndex,
          rep.macro.giniWealth,
          rep.macro.hhi,
          rep.macro.visibleShortageUnits
        ]
          .map(escapeCsv)
          .join(',')
      );
    }
  }

  return `\uFEFF${rows.join('\n')}`;
}