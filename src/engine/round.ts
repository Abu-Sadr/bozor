import { CITIES } from '../data/cities';
import { getEffectiveCityIndustry } from '../data/industries';
import { computeForecastAccuracy } from './accounting';
import { createDefaultPolicy } from './bots';
import { computeMarketDemand, findBestPriceCounterfactual, getEffectivePrice } from './demand';
import { inspectMarketWithMuhtasib } from './muhtasib';
import { createLedgerTx } from './ledger';
import type {
  FirmDecision,
  FirmRoundReport,
  FirmState,
  GameState,
  HokimPolicy,
  LeaderboardEntry,
  PlayerPurchaseOrder,
  PlayerState,
  RoundReport
} from './types';

export function resolveRound(
  state: GameState,
  decisions: Record<string, FirmDecision>,
  purchases: PlayerPurchaseOrder[],
  policyOverride?: HokimPolicy
): {
  report: RoundReport;
  nextFirms: FirmState[];
  nextPlayers: PlayerState[];
  nextTreasury: number;
  nextMudarabaPool: number;
  nextSadaqaPool: number;
  nextPriceIndex: number;
} {
  const policy = policyOverride ?? state.policy ?? createDefaultPolicy(state.settings.rulerPreset);
  const city = CITIES[state.settings.cityId];
  const round = state.currentRound;
  const currentEvent = (state.activeEvents ?? []).find((event) => event.round === round);
  const effCity = getEffectiveCityIndustry(
    state.settings.cityId,
    state.settings.industryId,
    currentEvent?.costMultiplier ?? 1
  );
  const ledger = (state.pendingBankLedger ?? []).filter((tx) => tx.round === round);
  const firmReports: FirmRoundReport[] = [];
  const nextFirms: FirmState[] = [];
  let treasuryDelta = 0;
  let totalGdp = 0;
  let totalAvailableDemand = 0;

  const purchaseMap = new Map<string, number>();
  for (const purchase of purchases) {
    purchaseMap.set(
      purchase.targetFirmId,
      (purchaseMap.get(purchase.targetFirmId) ?? 0) + purchase.quantity
    );
  }

  for (const firm of state.firms) {
    if (firm.status !== 'active') {
      firmReports.push({
        firmId: firm.id,
        firmName: firm.name,
        effectivePrice: 0,
        produced: 0,
        availableStock: 0,
        humanUnitsSold: 0,
        botUnitsSold: 0,
        spilloverUnitsSold: 0,
        totalUnitsSold: 0,
        unmetDemand: 0,
        spoiledUnits: firm.inventory,
        endingInventory: firm.inventory,
        revenue: 0,
        rawMaterialCost: 0,
        fixedCost: 0,
        advertisingCost: 0,
        storageCost: 0,
        ijaraRentPaid: 0,
        salesTaxPaid: 0,
        preTaxProfit: 0,
        taxPaid: 0,
        mudarabaInvestorSharePaid: 0,
        netProfit: 0,
        endingCash: firm.cash,
        marketShare: 0,
        numericalElasticity: 0,
        bestPriceEstimate: firm.lastDecision.price,
        bestPriceExpectedProfit: 0,
        forecastAccuracyPct: 0,
        wentBankrupt: true
      });
      nextFirms.push(firm);
      continue;
    }

    const decision = decisions[firm.id] ?? firm.lastDecision;
    const quantity = Math.max(0, Math.round(decision.quantity));
    const advertising = Math.max(0, Math.round(decision.advertising));
    const effectivePrice = getEffectivePrice(decision.price, policy);
    const produced = Math.min(quantity, firm.capacity);
    const availableStock = firm.inventory + produced;

    const rawCost = produced * effCity.avc;
    const fixedCost = effCity.fixedCost;
    const adCost = advertising;
    const storageCost = Math.floor(availableStock * effCity.avc * 0.02);
    const ijaraRent = (firm.ijaraContracts ?? []).reduce((sum, contract) => sum + contract.rentPerRound, 0);
    const ijaraPaid = Math.min(firm.cash, ijaraRent);

    const demandInput = state.firms
      .filter((f) => f.status === 'active')
      .map((f) => {
        const d = decisions[f.id] ?? f.lastDecision;
        return {
          firmId: f.id,
          price: d.price,
          effectivePrice: getEffectivePrice(d.price, policy),
          advertising: d.advertising,
          adStockPrev: f.adStock,
          quality: d.quality,
          availableStock: f.inventory + Math.min(d.quantity, f.capacity),
          fixedCost: effCity.fixedCost,
          avc: effCity.avc
        };
      });

    const demandMap = computeMarketDemand(
      city,
      demandInput,
      policy,
      round,
      state.settings.firmCount,
      { demandMultiplier: currentEvent?.demandMultiplier ?? 1 }
    );
    const humanQty = purchaseMap.get(firm.id) ?? 0;
    const baseDemand = demandMap[firm.id] ?? 0;
    const botDemand = Math.max(0, baseDemand - humanQty);
    const totalSold = Math.min(availableStock, humanQty + botDemand);
    const humanSold = Math.min(humanQty, totalSold);
    const botSold = totalSold - humanSold;
    const revenue = totalSold * effectivePrice;
    const salesTax = policy.salesTaxRate
      ? Math.floor(revenue * policy.salesTaxRate)
      : 0;
    const preTaxProfit =
      revenue - rawCost - fixedCost - adCost - storageCost - ijaraPaid - salesTax;
    const tax = preTaxProfit > 0 ? Math.floor(preTaxProfit * policy.profitTaxRate) : 0;
    const netProfit = preTaxProfit - tax;
    const endingInventory = availableStock - totalSold;
    const endingCash = firm.cash - rawCost - fixedCost - adCost - storageCost - ijaraPaid - tax + revenue;
    const wentBankrupt = endingCash < 0;
    const marketShare = 0;

    const competitors = demandInput.filter((d) => d.firmId !== firm.id);
    const target = demandInput.find((d) => d.firmId === firm.id)!;
    const forecast = findBestPriceCounterfactual(
      city,
      target,
      competitors,
      policy,
      round,
      state.settings.firmCount,
      decision
    );

    const rawTx = createLedgerTx(`tx_${round}_${firm.id}_raw`, round, 'raw_materials', 'Raw materials', 'firm:' + firm.id, 'ext:suppliers', rawCost);
    const fixedTx = createLedgerTx(`tx_${round}_${firm.id}_fixed`, round, 'fixed_cost', 'Fixed costs', 'firm:' + firm.id, 'ext:fixed_cost', fixedCost);
    const adTx = createLedgerTx(`tx_${round}_${firm.id}_ad`, round, 'advertising', 'Advertising', 'firm:' + firm.id, 'ext:advertising', adCost);
    const taxTx = createLedgerTx(`tx_${round}_${firm.id}_tax`, round, 'profit_tax', 'Profit tax', 'firm:' + firm.id, 'ext:treasury', tax);
    const salesTx = createLedgerTx(`tx_${round}_${firm.id}_sales`, round, 'sales_tax', 'Sales tax', 'firm:' + firm.id, 'ext:treasury', salesTax);
    for (const tx of [rawTx, fixedTx, adTx, taxTx, salesTx]) {
      if (tx) ledger.push(tx);
    }
    if (tax > 0) treasuryDelta += tax;
    if (salesTax > 0) treasuryDelta += salesTax;
    totalGdp += revenue;
    totalAvailableDemand += baseDemand;

    const forecastAccuracy = computeForecastAccuracy(
      decision.forecastUnits,
      decision.forecastProfit,
      totalSold,
      netProfit
    );

    firmReports.push({
      firmId: firm.id,
      firmName: firm.name,
      effectivePrice,
      produced,
      availableStock,
      humanUnitsSold: humanSold,
      botUnitsSold: botSold,
      spilloverUnitsSold: 0,
      totalUnitsSold: totalSold,
      unmetDemand: Math.max(0, baseDemand - totalSold),
      spoiledUnits: 0,
      endingInventory,
      revenue,
      rawMaterialCost: rawCost,
      fixedCost,
      advertisingCost: adCost,
      storageCost,
      ijaraRentPaid: ijaraPaid,
      salesTaxPaid: salesTax,
      preTaxProfit,
      taxPaid: tax,
      mudarabaInvestorSharePaid: 0,
      netProfit,
      endingCash: wentBankrupt ? 0 : endingCash,
      marketShare,
      numericalElasticity: 0,
      bestPriceEstimate: forecast.bestPrice,
      bestPriceExpectedProfit: forecast.expectedProfit,
      forecastAccuracyPct: forecastAccuracy === undefined
        ? undefined
        : Math.round(forecastAccuracy * 100),
      wentBankrupt
    });

    const deliveredSalam = (firm.salamContracts ?? []).map((contract) =>
      contract.deliveryRound === round
        ? { ...contract, delivered: true }
        : contract
    );
    const deliveredUnits = deliveredSalam
      .filter((contract, index) =>
        contract.delivered &&
        !(firm.salamContracts?.[index]?.delivered ?? false)
      )
      .reduce((sum, contract) => sum + contract.units, 0);
    let capacityAfterIjara = firm.capacity;
    const ijaraContracts = (firm.ijaraContracts ?? []).map((contract) => {
      const nextRemaining = contract.roundsRemaining - 1;
      if (nextRemaining <= 0) {
        capacityAfterIjara = Math.max(
          effCity.capacityDefault,
          capacityAfterIjara - contract.capacityBonus
        );
        return { ...contract, roundsRemaining: 0, active: false };
      }
      return { ...contract, roundsRemaining: nextRemaining, active: true };
    });

    nextFirms.push({
      ...firm,
      cash: wentBankrupt ? 0 : endingCash,
      inventory: endingInventory + deliveredUnits,
      capacity: capacityAfterIjara,
      salamContracts: deliveredSalam,
      ijaraContracts,
      adStock: Math.max(0, advertising),
      status: wentBankrupt ? 'bankrupt' : 'active',
      lastDecision: decision,
      lastRevenue: revenue,
      lastNetProfit: netProfit,
      lastUnitsSold: totalSold,
      lastMarketShare: marketShare
    });
  }

  const nextFirmsSold = firmReports.reduce((sum, r) => sum + r.totalUnitsSold, 0);
  for (let i = 0; i < nextFirms.length; i++) {
    nextFirms[i].lastMarketShare = nextFirmsSold > 0
      ? nextFirms[i].lastUnitsSold / nextFirmsSold
      : 0;
  }
  for (const report of firmReports) {
    report.marketShare = nextFirmsSold > 0
      ? report.totalUnitsSold / nextFirmsSold
      : 0;
  }

  const hhi = firmReports.reduce((sum, report) => {
    const share = report.marketShare;
    return sum + share * share * 10_000;
  }, 0);
  const wealthValues = nextFirms
    .map((firm) => firm.cash)
    .concat(state.players.map((player) => player.personalCash))
    .filter((wealth) => wealth >= 0)
    .sort((a, b) => a - b);
  let gini = 0;
  if (wealthValues.length > 0) {
    const wealthSum = wealthValues.reduce((sum, wealth) => sum + wealth, 0);
    if (wealthSum > 0) {
      let weightedDiff = 0;
      for (let i = 0; i < wealthValues.length; i++) {
        weightedDiff += (2 * i - wealthValues.length + 1) * wealthValues[i];
      }
      gini = Number(
        Math.max(0, Math.min(1, weightedDiff / (wealthValues.length * wealthSum))).toFixed(4)
      );
    }
  }
  const effectivePriceSum = firmReports.reduce(
    (sum, report) => sum + report.effectivePrice * report.totalUnitsSold,
    0
  );
  const nextPriceIndex = nextFirmsSold > 0
    ? effectivePriceSum / Math.max(1, nextFirmsSold * effCity.priceRef)
    : state.prevPriceIndex;

  const nextPlayers = state.players.map((player) => {
    const firm = nextFirms.find((f) => f.ownerId === player.id);
    const report = firmReports.find((r) => r.firmId === firm?.id);
    return {
      ...player,
      personalCash: player.personalCash,
      isBankrupt: !firm || firm.status === 'bankrupt',
      forecastCount: report?.forecastAccuracyPct !== undefined
        ? player.forecastCount + 1
        : player.forecastCount,
      forecastAccuracySum: report?.forecastAccuracyPct !== undefined
        ? player.forecastAccuracySum + report.forecastAccuracyPct
        : player.forecastAccuracySum
    };
  });

  const reportBase: RoundReport = {
    round,
    policyUsed: policy,
    firmReports,
    macro: {
      round,
      gdp: totalGdp,
      priceIndex: nextPriceIndex,
      inflationRate: state.prevPriceIndex > 0
        ? (nextPriceIndex - state.prevPriceIndex) / state.prevPriceIndex
        : 0,
      giniWealth: gini,
      hhi: Math.round(hhi),
      treasuryBalance: state.treasuryBalance + treasuryDelta,
      unmetDemandShare: totalAvailableDemand > 0
        ? firmReports.reduce((sum, r) => sum + r.unmetDemand, 0) / totalAvailableDemand
        : 0,
      visibleShortageUnits: firmReports.reduce((sum, r) => sum + r.unmetDemand, 0)
    },
    ledger
  };
  const muhtasib = inspectMarketWithMuhtasib(state, reportBase);
  const enrichedLedger = [...ledger, ...muhtasib.ledger];
  const report: RoundReport = {
    ...reportBase,
    ledger: enrichedLedger,
    sanctions: muhtasib.sanctions
  };
  for (const firm of nextFirms) {
    const deduction = muhtasib.cashDeductions[firm.id] ?? 0;
    if (deduction > 0) {
      firm.cash = Math.max(0, firm.cash - deduction);
    }
  }
  for (const firmReport of report.firmReports) {
    const deduction = muhtasib.cashDeductions[firmReport.firmId] ?? 0;
    if (deduction > 0) {
      firmReport.endingCash = Math.max(0, firmReport.endingCash - deduction);
    }
  }

  return {
    report,
    nextFirms,
    nextPlayers: nextPlayers.map((p) => ({
      ...p,
      trustScore: Math.max(0, p.trustScore + (muhtasib.trustUpdates[p.id] ?? 0))
    })),
    nextTreasury: state.treasuryBalance + treasuryDelta,
    nextMudarabaPool: state.mudarabaPoolBalance,
    nextSadaqaPool: state.sadaqaPoolBalance + muhtasib.sadaqaAdded,
    nextPriceIndex
  };
}

export function computeLeaderboard(
  players: PlayerState[],
  firms: FirmState[]
): LeaderboardEntry[] {
  return players
    .map((player) => {
      const firm = firms.find((f) => f.ownerId === player.id);
      const endingCapital = (firm?.cash ?? 0) + player.personalCash;
      return {
        playerId: player.id,
        name: player.name,
        isBot: player.isBot,
        capitalScore: endingCapital,
        marketShareScore: firm?.lastMarketShare ?? 0,
        socialScore: player.trustScore,
        forecastScore: player.forecastCount > 0
          ? player.forecastAccuracySum / player.forecastCount
          : 0,
        totalScore: endingCapital + player.trustScore,
        endingCapital,
        isBankrupt: player.isBankrupt
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore);
}
