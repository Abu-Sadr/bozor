import { getEffectiveCityIndustry } from '../data/industries';
import { computeForecastAccuracy } from './accounting';
import { createDefaultPolicy } from './bots';
import {
  computeEffectiveAd,
  computeMarketDemand,
  computeNumericalElasticity,
  findBestPriceCounterfactual,
  getEffectivePrice,
  type DemandFirmInput
} from './demand';
import { getNextMurabahaInstallment, settleMudarabaProfit } from './islamicBank';
import { assertLedgerBalanced, createLedgerTx, splitAmount, splitInstallments } from './ledger';
import { generateRoundEvent, inspectMarketWithMuhtasib } from './muhtasib';
import type {
  FirmDecision,
  FirmRoundReport,
  FirmState,
  GameState,
  HokimPolicy,
  LeaderboardEntry,
  LedgerTransaction,
  MacroStats,
  PlayerPurchaseOrder,
  PlayerState,
  RoundReport
} from './types';

function computeGini(values: number[]): number {
  if (values.length <= 1) return 0;
  const sorted = [...values].map((v) => Math.max(0, v)).sort((a, b) => a - b);
  const sum = sorted.reduce((a, b) => a + b, 0);
  if (sum <= 0) return 0;
  const n = sorted.length;
  let weightedSum = 0;
  for (let i = 0; i < n; i++) {
    weightedSum += (i + 1) * sorted[i];
  }
  const gini = (2 * weightedSum) / (n * sum) - (n + 1) / n;
  return Number(Math.max(0, Math.min(1, gini)).toFixed(3));
}

function findPlayerFirm(firms: FirmState[], player: PlayerState): FirmState | undefined {
  return (
    firms.find((f) => f.id === player.firmId && f.status === 'active') ??
    firms.find(
      (f) =>
        f.status === 'active' &&
        (f.ownerId === player.id ||
          Boolean(f.musharakaShares?.some((s) => s.playerId === player.id)))
    ) ??
    firms.find((f) => f.id === player.firmId)
  );
}

export interface RoundResolutionResult {
  nextFirms: FirmState[];
  nextPlayers: PlayerState[];
  nextTreasury: number;
  nextMudarabaPool: number;
  nextSadaqaPool: number;
  nextPriceIndex: number;
  report: RoundReport;
}

export function resolveRound(
  state: GameState,
  decisionsMap: Record<string, FirmDecision>,
  purchases: PlayerPurchaseOrder[],
  policyOverride?: HokimPolicy
): RoundResolutionResult {
  const round = state.currentRound;
  const event =
    (state.activeEvents ?? []).find((e) => e.round === round) ??
    generateRoundEvent(state, round);

  const effCity = getEffectiveCityIndustry(
    state.settings.cityId,
    state.settings.industryId ?? 'bakery',
    event.costMultiplier
  );
  const demandOpts = {
    priceRef: effCity.priceRef,
    budgetShare: effCity.budgetShare,
    demandMultiplier: event.demandMultiplier
  };

  const policy = policyOverride ?? state.policy ?? createDefaultPolicy(state.settings.rulerPreset);
  const ledger: LedgerTransaction[] = [
    ...(state.pendingBankLedger ?? []).filter((t) => t.round === round)
  ];
  let txCounter = 0;
  const nextTxId = (prefix: string) => `${prefix}_r${round}_${++txCounter}`;

  let treasury = Math.round(state.treasuryBalance);
  let mudarabaPool = Math.round(state.mudarabaPoolBalance);
  let sadaqaPool = Math.round(state.sadaqaPoolBalance);

  const firms: FirmState[] = state.firms.map((f) => ({
    ...f,
    lastDecision: { ...f.lastDecision },
    musharakaShares: f.musharakaShares ? f.musharakaShares.map((s) => ({ ...s })) : undefined,
    murabahaContracts: f.murabahaContracts.map((m) => ({ ...m })),
    mudarabaContracts: f.mudarabaContracts.map((m) => ({ ...m })),
    qardContracts: f.qardContracts.map((q) => ({ ...q })),
    ijaraContracts: f.ijaraContracts ? f.ijaraContracts.map((ij) => ({ ...ij })) : undefined,
    salamContracts: f.salamContracts ? f.salamContracts.map((sa) => ({ ...sa })) : undefined,
    rahnPledges: f.rahnPledges ? f.rahnPledges.map((r) => ({ ...r })) : undefined
  }));
  const players: PlayerState[] = state.players.map((p) => ({ ...p }));

  // 0. Resident city income & subsidies
  for (const player of players) {
    const income = Math.round(effCity.walletBase);
    player.personalCash += income;
    const txInc = createLedgerTx(
      nextTxId('inc'),
      round,
      'resident_income',
      `City base income for ${player.name}`,
      'ext:residents_income',
      `player_wallet:${player.id}`,
      income
    );
    if (txInc) ledger.push(txInc);

    const subsidy = Math.max(0, Math.round(policy.residentSubsidy));
    player.lastSubsidyReceived = 0;
    player.lastDividendReceived = 0;
    if (subsidy > 0 && treasury >= subsidy) {
      player.personalCash += subsidy;
      treasury -= subsidy;
      player.lastSubsidyReceived = subsidy;
      const txSub = createLedgerTx(
        nextTxId('sub'),
        round,
        'subsidy',
        `Hokim subsidy to ${player.name}`,
        'ext:treasury',
        `player_wallet:${player.id}`,
        subsidy
      );
      if (txSub) ledger.push(txSub);
    }
  }

  // 0a. Pending voluntary sadaqa orders queued during consumer phase
  for (const sad of state.pendingSadaqa ?? []) {
    const donor = players.find((p) => p.id === sad.playerId);
    const amt = Math.max(0, Math.round(sad.amount));
    if (!donor || amt <= 0 || donor.personalCash < amt) continue;
    donor.personalCash -= amt;
    donor.sadaqaGiven += amt;
    donor.trustScore = Math.min(100, donor.trustScore + 2);
    sadaqaPool += amt;
    const txSad = createLedgerTx(
      nextTxId('sad'),
      round,
      'sadaqa',
      `Voluntary sadaqa from ${donor.name}`,
      `player_wallet:${donor.id}`,
      'ext:sadaqa_fund',
      amt
    );
    if (txSad) ledger.push(txSad);
  }

  // 0b. Salam deliveries, Ijara effective capacity, production, raw materials, advertising
  const activeFirms = firms.filter((f) => f.status === 'active');
  const firmRoundMeta: Record<
    string,
    {
      decision: FirmDecision;
      unitAvc: number;
      effectivePrice: number;
      produced: number;
      availableStock: number;
      rawMaterialCost: number;
      fixedCost: number;
      adCost: number;
      humanUnitsSold: number;
      botUnitsSold: number;
      spilloverUnitsSold: number;
      unmetDemand: number;
      spoiledUnits: number;
      storageCost: number;
      revenue: number;
    }
  > = {};

  for (const firm of activeFirms) {
    for (const sal of firm.salamContracts ?? []) {
      if (!sal.delivered && sal.deliveryRound <= round) {
        firm.inventory += sal.units;
        sal.delivered = true;
      }
    }

    const ijaraCapBonus = (firm.ijaraContracts ?? [])
      .filter((ij) => ij.active && ij.roundsRemaining > 0)
      .reduce((sum, ij) => sum + ij.capacityBonus, 0);
    const effectiveCapacity = firm.capacity + ijaraCapBonus;

    const rawDecision = decisionsMap[firm.id] ?? firm.lastDecision;
    const safePrice = Math.max(100, Math.round(rawDecision.price));
    const effectivePrice = getEffectivePrice(safePrice, policy);
    const quality = Math.max(0.8, Math.min(1.4, rawDecision.quality || 1.0));
    const unitAvc = quality === 1.0 ? effCity.avc : Math.round(effCity.avc * quality);

    let qty = Math.max(0, Math.min(effectiveCapacity, Math.round(rawDecision.quantity)));
    let adSpend = Math.max(0, Math.round(rawDecision.advertising));

    const maxAffordableQty = Math.max(0, Math.floor(firm.cash / Math.max(1, unitAvc)));
    qty = Math.min(qty, maxAffordableQty);
    const rawMaterialCost = qty * unitAvc;
    firm.cash -= rawMaterialCost;

    const txRaw = createLedgerTx(
      nextTxId('raw'),
      round,
      'raw_materials',
      `Raw materials for ${firm.name}`,
      `firm:${firm.id}`,
      'ext:suppliers',
      rawMaterialCost
    );
    if (txRaw) ledger.push(txRaw);

    adSpend = Math.min(adSpend, Math.max(0, firm.cash));
    firm.cash -= adSpend;
    const txAd = createLedgerTx(
      nextTxId('ad'),
      round,
      'advertising',
      `Advertising for ${firm.name}`,
      `firm:${firm.id}`,
      'ext:suppliers',
      adSpend
    );
    if (txAd) ledger.push(txAd);

    firm.inventory += qty;
    firm.quality = quality;

    const normalizedDecision: FirmDecision = {
      firmId: firm.id,
      price: safePrice,
      quantity: qty,
      advertising: adSpend,
      quality,
      declaredQuality: rawDecision.declaredQuality ?? quality,
      forecastUnits: rawDecision.forecastUnits,
      forecastProfit: rawDecision.forecastProfit
    };
    firm.lastDecision = normalizedDecision;

    firmRoundMeta[firm.id] = {
      decision: normalizedDecision,
      unitAvc,
      effectivePrice,
      produced: qty,
      availableStock: firm.inventory,
      rawMaterialCost,
      fixedCost: firm.fixedCost ?? effCity.fixedCost,
      adCost: adSpend,
      humanUnitsSold: 0,
      botUnitsSold: 0,
      spilloverUnitsSold: 0,
      unmetDemand: 0,
      spoiledUnits: 0,
      storageCost: 0,
      revenue: 0
    };
  }

  // Compute market demand ONCE outside the firm loop
  const demandInputs: DemandFirmInput[] = activeFirms.map((f) => ({
    firmId: f.id,
    price: firmRoundMeta[f.id].decision.price,
    effectivePrice: firmRoundMeta[f.id].effectivePrice,
    advertising: firmRoundMeta[f.id].adCost,
    adStockPrev: f.adStock,
    quality: firmRoundMeta[f.id].decision.declaredQuality ?? firmRoundMeta[f.id].decision.quality,
    availableStock: f.inventory,
    fixedCost: f.fixedCost ?? effCity.fixedCost,
    avc: firmRoundMeta[f.id].unitAvc
  }));

  const fullDemand = computeMarketDemand(
    effCity,
    demandInputs,
    policy,
    round,
    state.settings.firmCount,
    demandOpts
  );

  // STEP 1: Human player purchases (within wallet & stock; cannot buy from self)
  for (const order of purchases) {
    const buyer = players.find((p) => p.id === order.buyerPlayerId);
    const targetFirm = activeFirms.find((f) => f.id === order.targetFirmId);
    if (!buyer || !targetFirm) continue;
    if (buyer.firmId === targetFirm.id) continue;

    const meta = firmRoundMeta[targetFirm.id];
    const unitPrice = meta.effectivePrice;
    const maxWalletUnits = Math.floor(buyer.personalCash / unitPrice);
    const qtyBought = Math.max(
      0,
      Math.min(Math.round(order.quantity), maxWalletUnits, targetFirm.inventory)
    );

    if (qtyBought <= 0) continue;
    const totalPaid = qtyBought * unitPrice;
    buyer.personalCash -= totalPaid;
    targetFirm.cash += totalPaid;
    targetFirm.inventory -= qtyBought;
    meta.humanUnitsSold += qtyBought;
    meta.revenue += totalPaid;

    const txBuy = createLedgerTx(
      nextTxId('pbuy'),
      round,
      'player_purchase',
      `${buyer.name} bought ${qtyBought} from ${targetFirm.name}`,
      `player_wallet:${buyer.id}`,
      `firm:${targetFirm.id}`,
      totalPaid
    );
    if (txBuy) ledger.push(txBuy);
  }

  // STEP 2: Bot demand (80% pool + unused human quota)
  const unmetByFirm: Record<string, number> = {};
  for (const firm of activeFirms) {
    const meta = firmRoundMeta[firm.id];
    const totalPoolForFirm = fullDemand[firm.id] ?? 0;
    const botBasePool = Math.floor(totalPoolForFirm * 0.8);
    const humanQuota = totalPoolForFirm - botBasePool;
    const unusedHumanQuota = Math.max(0, humanQuota - meta.humanUnitsSold);
    const botDemand = botBasePool + unusedHumanQuota;

    const botSold = Math.min(botDemand, firm.inventory);
    const unmet = Math.max(0, botDemand - botSold);
    unmetByFirm[firm.id] = unmet;

    if (botSold > 0) {
      const rev = botSold * meta.effectivePrice;
      firm.inventory -= botSold;
      firm.cash += rev;
      meta.botUnitsSold += botSold;
      meta.revenue += rev;

      const txBot = createLedgerTx(
        nextTxId('bbuy'),
        round,
        'bot_demand',
        `Resident demand at ${firm.name}`,
        'ext:residents_pool',
        `firm:${firm.id}`,
        rev
      );
      if (txBot) ledger.push(txBot);
    }
  }

  // STEP 3: Unmet demand spillover: 70% to firms with remaining stock, 30% lost as visible shortage
  let totalUnmetInitial = 0;
  for (const f of activeFirms) {
    totalUnmetInitial += unmetByFirm[f.id] ?? 0;
  }

  const spilloverPool = Math.floor(totalUnmetInitial * 0.7);
  let visibleShortageUnits = totalUnmetInitial - spilloverPool;

  if (spilloverPool > 0) {
    const firmsWithStock = activeFirms.filter((f) => f.inventory > 0);
    const totalRemainingStock = firmsWithStock.reduce((s, f) => s + f.inventory, 0);

    if (totalRemainingStock <= 0) {
      visibleShortageUnits += spilloverPool;
    } else {
      let remainingSpill = spilloverPool;
      for (const f of firmsWithStock) {
        if (remainingSpill <= 0) break;
        const shareQty = Math.min(
          f.inventory,
          remainingSpill,
          Math.max(1, Math.round((f.inventory / totalRemainingStock) * spilloverPool))
        );
        if (shareQty > 0) {
          const meta = firmRoundMeta[f.id];
          const rev = shareQty * meta.effectivePrice;
          f.inventory -= shareQty;
          f.cash += rev;
          meta.spilloverUnitsSold += shareQty;
          meta.revenue += rev;
          remainingSpill -= shareQty;

          const txSpill = createLedgerTx(
            nextTxId('spill'),
            round,
            'bot_demand',
            `Spillover demand to ${f.name}`,
            'ext:residents_pool',
            `firm:${f.id}`,
            rev
          );
          if (txSpill) ledger.push(txSpill);
        }
      }
      if (remainingSpill > 0) {
        visibleShortageUnits += remainingSpill;
      }
    }
  }

  for (const f of activeFirms) {
    firmRoundMeta[f.id].unmetDemand = unmetByFirm[f.id] ?? 0;
  }

  // STEP 4: Storage, 15% spoilage, fixed cost, Ijara rent, sales tax, profit tax, Islamic bank & Musharaka
  const totalSalesAllFirms = activeFirms.reduce((sum, f) => {
    const m = firmRoundMeta[f.id];
    return sum + m.humanUnitsSold + m.botUnitsSold + m.spilloverUnitsSold;
  }, 0);

  const firmReports: FirmRoundReport[] = [];

  for (const firm of firms) {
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
        spoiledUnits: 0,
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
        wentBankrupt: true
      });
      continue;
    }

    const meta = firmRoundMeta[firm.id];
    const unsold = firm.inventory;
    const storageCost = unsold * effCity.storageCostPerUnit;
    meta.storageCost = storageCost;

    const spoiled = Math.floor(unsold * 0.15);
    firm.inventory = unsold - spoiled;
    meta.spoiledUnits = spoiled;

    const opsOutflow = storageCost + meta.fixedCost;
    firm.cash -= opsOutflow;

    const txStore = createLedgerTx(
      nextTxId('store'),
      round,
      'storage',
      `Storage for ${firm.name}`,
      `firm:${firm.id}`,
      'ext:suppliers',
      storageCost
    );
    if (txStore) ledger.push(txStore);

    const txFixed = createLedgerTx(
      nextTxId('fix'),
      round,
      'fixed_cost',
      `Rent & salaries for ${firm.name}`,
      `firm:${firm.id}`,
      'ext:suppliers',
      meta.fixedCost
    );
    if (txFixed) ledger.push(txFixed);

    // Ijara lease rent settlement (only active & roundsRemaining > 0; deferred without penalty)
    let ijaraRentPaid = 0;
    for (const ij of firm.ijaraContracts ?? []) {
      if (!ij.active || ij.roundsRemaining <= 0) continue;
      if (firm.cash >= ij.rentPerRound) {
        firm.cash -= ij.rentPerRound;
        treasury += ij.rentPerRound;
        ijaraRentPaid += ij.rentPerRound;
        ij.roundsRemaining -= 1;
        if (ij.roundsRemaining <= 0) {
          ij.active = false;
        }
        const txIj = createLedgerTx(
          nextTxId('ijr'),
          round,
          'ijara_rent',
          `Ijara equipment rent for ${firm.name}`,
          `firm:${firm.id}`,
          'ext:treasury',
          ij.rentPerRound
        );
        if (txIj) ledger.push(txIj);
      } else {
        ij.deferredCount += 1;
      }
    }

    firm.adStock = Math.round(computeEffectiveAd(meta.adCost, firm.adStock));

    // Sales tax on revenue (0..15%), deducted from BOTH endingCash and preTaxProfit
    const salesTaxRate = Math.max(0, Math.min(0.15, policy.salesTaxRate ?? 0));
    let salesTaxPaid = 0;
    if (salesTaxRate > 0 && meta.revenue > 0) {
      const splitSales = splitAmount(meta.revenue, salesTaxRate);
      salesTaxPaid = splitSales.part;
      if (salesTaxPaid > 0) {
        firm.cash -= salesTaxPaid;
        treasury += salesTaxPaid;
        const txSalesTax = createLedgerTx(
          nextTxId('stax'),
          round,
          'sales_tax',
          `Sales tax from ${firm.name}`,
          `firm:${firm.id}`,
          'ext:treasury',
          salesTaxPaid
        );
        if (txSalesTax) ledger.push(txSalesTax);
      }
    }

    const preTaxProfit =
      meta.revenue -
      salesTaxPaid -
      meta.rawMaterialCost -
      meta.fixedCost -
      meta.adCost -
      meta.storageCost -
      ijaraRentPaid;

    let taxPaid = 0;
    let afterTaxProfit = preTaxProfit;
    if (preTaxProfit > 0 && policy.profitTaxRate > 0) {
      const split = splitAmount(preTaxProfit, policy.profitTaxRate);
      taxPaid = split.part;
      afterTaxProfit = split.remainder;
      firm.cash -= taxPaid;
      treasury += taxPaid;

      const txTax = createLedgerTx(
        nextTxId('tax'),
        round,
        'profit_tax',
        `Profit tax from ${firm.name}`,
        `firm:${firm.id}`,
        'ext:treasury',
        taxPaid
      );
      if (txTax) ledger.push(txTax);
    }

    // Murabaha installments (deferred without penalty if cash insufficient)
    for (const m of firm.murabahaContracts) {
      if (m.remainingAmount <= 0 || m.ownershipStatus === 'completed') continue;
      const due = getNextMurabahaInstallment(m);
      if (firm.cash >= due && due > 0) {
        firm.cash -= due;
        treasury += due;
        m.remainingAmount -= due;
        m.installmentsPaid += 1;
        if (m.remainingAmount <= 0) {
          m.ownershipStatus = 'completed';
        }
        const txMur = createLedgerTx(
          nextTxId('mur'),
          round,
          'murabaha_installment',
          `Murabaha installment for ${firm.name}`,
          `firm:${firm.id}`,
          'ext:treasury',
          due
        );
        if (txMur) ledger.push(txMur);
      } else {
        m.deferredCount += 1;
      }
    }

    // Qard al-Hasan repayments -> sadaqaPool / ext:sadaqa_fund (no penalties)
    for (const q of firm.qardContracts) {
      if (!q.active || q.remainingAmount <= 0) continue;
      const schedule = splitInstallments(q.principal, q.installmentsTotal);
      const due = Math.min(
        q.remainingAmount,
        schedule[Math.min(q.installmentsPaid, schedule.length - 1)]
      );
      if (firm.cash >= due && due > 0) {
        firm.cash -= due;
        sadaqaPool += due;
        q.remainingAmount -= due;
        q.installmentsPaid += 1;
        if (q.remainingAmount <= 0) {
          q.active = false;
        }
        const txQard = createLedgerTx(
          nextTxId('qard'),
          round,
          'qard_repay',
          `Qard al-Hasan repayment from ${firm.name}`,
          `firm:${firm.id}`,
          'ext:sadaqa_fund',
          due
        );
        if (txQard) ledger.push(txQard);
      } else {
        q.deferredCount += 1;
        const owner = players.find((p) => p.id === firm.ownerId);
        if (owner) {
          owner.trustScore = Math.max(0, owner.trustScore - 5);
        }
      }
    }

    // Mudaraba profit/loss (loss reduces remainingCapital; profit split with remainder rule)
    let mudarabaPaid = 0;
    const activeMudarabas = firm.mudarabaContracts.filter(
      (m) => m.active && m.remainingCapital > 0
    );
    const totalMudarabaCapital = activeMudarabas.reduce(
      (sum, m) => sum + m.remainingCapital,
      0
    );

    if (activeMudarabas.length > 0 && totalMudarabaCapital > 0) {
      if (afterTaxProfit < 0) {
        const isFullWriteOff = Math.abs(afterTaxProfit) >= totalMudarabaCapital;
        let remainingLoss = Math.min(totalMudarabaCapital, Math.abs(afterTaxProfit));
        let remainingCapPool = totalMudarabaCapital;

        for (let i = 0; i < activeMudarabas.length; i++) {
          const mud = activeMudarabas[i];
          const isLast = i === activeMudarabas.length - 1;
          const rawShareLoss = isFullWriteOff
            ? mud.remainingCapital
            : isLast
              ? remainingLoss
              : Math.floor(remainingLoss * (mud.remainingCapital / remainingCapPool));
          const lossAbs = Math.min(mud.remainingCapital, Math.max(0, rawShareLoss));

          remainingCapPool -= mud.remainingCapital;
          if (lossAbs <= 0) continue;

          mud.remainingCapital -= lossAbs;
          remainingLoss -= lossAbs;
          if (mud.remainingCapital <= 0) {
            mud.remainingCapital = 0;
            mud.active = false;
          }

          const investorAcc =
            mud.investorType === 'player' && mud.investorPlayerId
              ? `mudaraba_capital:${mud.investorPlayerId}`
              : 'mudaraba_capital:bank';

          const txLoss = createLedgerTx(
            nextTxId(mud.investorType === 'player' ? 'mudlp' : 'mudl'),
            round,
            'mudaraba_loss',
            `Mudaraba capital loss for ${firm.name} (${mud.id})`,
            investorAcc,
            `mudaraba_loss:${firm.id}`,
            lossAbs
          );
          if (txLoss) ledger.push(txLoss);
        }
      } else if (afterTaxProfit > 0) {
        let remainingProfit = afterTaxProfit;
        let remainingCapPool = totalMudarabaCapital;

        for (let i = 0; i < activeMudarabas.length; i++) {
          const mud = activeMudarabas[i];
          const isLast = i === activeMudarabas.length - 1;
          const rawAllocated = isLast
            ? remainingProfit
            : Math.floor(remainingProfit * (mud.remainingCapital / remainingCapPool));
          const allocatedProfit = Math.max(0, Math.min(remainingProfit, rawAllocated));

          remainingCapPool -= mud.remainingCapital;
          remainingProfit -= allocatedProfit;
          if (allocatedProfit <= 0) continue;

          const { investorPayout } = settleMudarabaProfit(allocatedProfit, mud);
          const actualPayout = Math.min(investorPayout, Math.max(0, firm.cash));
          if (actualPayout <= 0) continue;

          firm.cash -= actualPayout;
          mud.totalProfitPaidToInvestor += actualPayout;
          mudarabaPaid += actualPayout;

          if (mud.investorType === 'player' && mud.investorPlayerId) {
            const invPlayer = players.find((p) => p.id === mud.investorPlayerId);
            if (invPlayer) invPlayer.personalCash += actualPayout;
            const txMud = createLedgerTx(
              nextTxId('mudp'),
              round,
              'mudaraba_payout',
              `P2P Mudaraba profit share from ${firm.name}`,
              `firm:${firm.id}`,
              `player_wallet:${mud.investorPlayerId}`,
              actualPayout
            );
            if (txMud) ledger.push(txMud);
          } else {
            treasury += actualPayout;
            const txMud = createLedgerTx(
              nextTxId('mud'),
              round,
              'mudaraba_payout',
              `Mudaraba profit share from ${firm.name}`,
              `firm:${firm.id}`,
              'ext:treasury',
              actualPayout
            );
            if (txMud) ledger.push(txMud);
          }
        }
      }
    }

    const netProfit = afterTaxProfit - mudarabaPaid;

    // Musharaka co-owner net profit distribution
    if (firm.musharakaShares && firm.musharakaShares.length > 1 && netProfit > 0) {
      const distributable = Math.min(netProfit, Math.max(0, firm.cash));
      if (distributable > 0) {
        let allocated = 0;
        for (let idx = 0; idx < firm.musharakaShares.length; idx++) {
          const partner = firm.musharakaShares[idx];
          const isLast = idx === firm.musharakaShares.length - 1;
          const shareAmt = isLast
            ? distributable - allocated
            : Math.floor(distributable * partner.shareRatio);
          allocated += shareAmt;

          const partnerPlayer = players.find((p) => p.id === partner.playerId);
          if (partnerPlayer && shareAmt > 0) {
            firm.cash -= shareAmt;
            partnerPlayer.personalCash += shareAmt;
            partnerPlayer.lastDividendReceived += shareAmt;
            const txShare = createLedgerTx(
              nextTxId('mush'),
              round,
              'musharaka_share',
              `Musharaka profit distribution to ${partner.playerName}`,
              `firm:${firm.id}`,
              `player_wallet:${partner.playerId}`,
              shareAmt
            );
            if (txShare) ledger.push(txShare);
          }
        }
      }
    }

    const totalSold = meta.humanUnitsSold + meta.botUnitsSold + meta.spilloverUnitsSold;
    const marketShare = totalSalesAllFirms > 0 ? totalSold / totalSalesAllFirms : 0;

    const acc = computeForecastAccuracy(
      meta.decision.forecastUnits,
      meta.decision.forecastProfit,
      totalSold,
      netProfit
    );
    if (acc !== undefined) {
      const owner = players.find((p) => p.id === firm.ownerId);
      if (owner) {
        owner.forecastAccuracySum += acc;
        owner.forecastCount += 1;
      }
    }

    firm.lastRevenue = meta.revenue;
    firm.lastNetProfit = netProfit;
    firm.lastUnitsSold = totalSold;
    firm.lastUnmetDemand = Math.max(0, Math.round(meta.unmetDemand));
    firm.lastMarketShare = Number(marketShare.toFixed(4));

    let wentBankrupt = false;
    if (firm.cash <= 0) {
      wentBankrupt = true;
      firm.status = 'bankrupt';
      const liquidationValue = firm.inventory * Math.floor(effCity.avc * 0.5);
      if (liquidationValue > 0) {
        firm.cash += liquidationValue;
        const txLiq = createLedgerTx(
          nextTxId('liq'),
          round,
          'bankruptcy_liquidation',
          `Inventory liquidation for ${firm.name}`,
          'ext:suppliers',
          `firm:${firm.id}`,
          liquidationValue
        );
        if (txLiq) ledger.push(txLiq);
      }
      firm.inventory = 0;
      firm.cash = Math.max(0, firm.cash);
    }

    const targetInput = demandInputs.find((d) => d.firmId === firm.id)!;
    const otherInputs = demandInputs.filter((d) => d.firmId !== firm.id);
    const numericalElasticity = computeNumericalElasticity(
      effCity,
      targetInput,
      otherInputs,
      policy,
      round,
      state.settings.firmCount,
      demandOpts
    );
    const best = findBestPriceCounterfactual(
      effCity,
      targetInput,
      otherInputs,
      policy,
      round,
      state.settings.firmCount,
      meta.decision,
      demandOpts
    );

    firmReports.push({
      firmId: firm.id,
      firmName: firm.name,
      effectivePrice: meta.effectivePrice,
      produced: meta.produced,
      availableStock: meta.availableStock,
      humanUnitsSold: meta.humanUnitsSold,
      botUnitsSold: meta.botUnitsSold,
      spilloverUnitsSold: meta.spilloverUnitsSold,
      totalUnitsSold: totalSold,
      unmetDemand: meta.unmetDemand,
      spoiledUnits: meta.spoiledUnits,
      endingInventory: firm.inventory,
      revenue: meta.revenue,
      rawMaterialCost: meta.rawMaterialCost,
      fixedCost: meta.fixedCost,
      advertisingCost: meta.adCost,
      storageCost: meta.storageCost,
      ijaraRentPaid,
      salesTaxPaid,
      preTaxProfit,
      taxPaid,
      mudarabaInvestorSharePaid: mudarabaPaid,
      netProfit,
      endingCash: firm.cash,
      marketShare: Number(marketShare.toFixed(4)),
      numericalElasticity,
      bestPriceEstimate: best.bestPrice,
      bestPriceExpectedProfit: best.expectedProfit,
      forecastAccuracyPct: acc !== undefined ? Math.round(acc * 100) : undefined,
      wentBankrupt
    });
  }

  for (const player of players) {
    const firm = findPlayerFirm(firms, player);
    player.isBankrupt = player.exitedViaBuyout ? true : !firm || firm.status !== 'active';
  }

  // City Mudaraba investor pool settlement
  if (mudarabaPool > 0 && activeFirms.length > 0) {
    const activeReports = firmReports.filter((r) => !r.wentBankrupt || r.revenue > 0);
    const avgFirmReturn =
      activeReports.reduce((sum, r) => sum + r.netProfit, 0) /
      Math.max(1, activeReports.length * 50_000_000);
    const cappedReturn = Math.max(-0.15, Math.min(0.2, avgFirmReturn));
    const totalPoolDelta = Math.round(mudarabaPool * cappedReturn);

    if (totalPoolDelta > 0) {
      const { part: investorTotal } = splitAmount(totalPoolDelta, 0.7);
      let creditedSum = 0;
      for (const p of players) {
        if (p.mudarabaFundBalance > 0) {
          const share = Math.floor((p.mudarabaFundBalance / mudarabaPool) * investorTotal);
          if (share > 0) {
            p.mudarabaFundBalance += share;
            p.lastDividendReceived = share;
            creditedSum += share;
          }
        }
      }
      if (creditedSum > 0) {
        mudarabaPool += creditedSum;
        const txPoolGain = createLedgerTx(
          nextTxId('mpool_gain'),
          round,
          'mudaraba_payout',
          'Mudaraba pool investment profit',
          'ext:mudaraba_returns',
          'mudaraba_fund:pool',
          creditedSum
        );
        if (txPoolGain) ledger.push(txPoolGain);
      }
    } else if (totalPoolDelta < 0) {
      const lossAbs = Math.abs(totalPoolDelta);
      let lossAppliedSum = 0;
      for (const p of players) {
        if (p.mudarabaFundBalance > 0) {
          const shareLoss = Math.min(
            p.mudarabaFundBalance,
            Math.floor((p.mudarabaFundBalance / mudarabaPool) * lossAbs)
          );
          if (shareLoss > 0) {
            p.mudarabaFundBalance -= shareLoss;
            p.lastDividendReceived = -shareLoss;
            lossAppliedSum += shareLoss;
          }
        }
      }
      if (lossAppliedSum > 0) {
        mudarabaPool = Math.max(0, mudarabaPool - lossAppliedSum);
        const txPoolLoss = createLedgerTx(
          nextTxId('mpool_loss'),
          round,
          'mudaraba_loss',
          'Mudaraba pool investment loss borne by investors',
          'mudaraba_fund:pool',
          'ext:mudaraba_returns',
          lossAppliedSum
        );
        if (txPoolLoss) ledger.push(txPoolLoss);
      }
    }
  }

  const gdp = firmReports.reduce((sum, r) => sum + (r.revenue - r.rawMaterialCost), 0);
  const weightedPriceSum = firmReports.reduce(
    (sum, r) => sum + r.effectivePrice * r.totalUnitsSold,
    0
  );
  const baselineRefPrice = effCity.priceRef;
  const avgSalePrice =
    totalSalesAllFirms > 0 ? weightedPriceSum / totalSalesAllFirms : baselineRefPrice;
  const priceIndex = Number((avgSalePrice / baselineRefPrice).toFixed(4));
  const inflationRate =
    state.prevPriceIndex > 0
      ? Number(((priceIndex - state.prevPriceIndex) / state.prevPriceIndex).toFixed(4))
      : 0;

  const hhi = Math.round(
    firmReports.reduce((sum, r) => sum + Math.pow(r.marketShare * 100, 2), 0)
  );
  const wealths = players.map((p) => {
    const f = findPlayerFirm(firms, p);
    let firmShareCash = 0;
    if (f && f.status === 'active') {
      const partner = f.musharakaShares?.find((s) => s.playerId === p.id);
      firmShareCash = partner ? Math.round(f.cash * partner.shareRatio) : f.cash;
    }
    return p.personalCash + p.mudarabaFundBalance + firmShareCash;
  });
  const giniWealth = computeGini(wealths);
  const totalDemandRealizedAndShort = totalSalesAllFirms + visibleShortageUnits;
  const unmetDemandShare =
    totalDemandRealizedAndShort > 0
      ? Number((visibleShortageUnits / totalDemandRealizedAndShort).toFixed(4))
      : 0;

  const macro: MacroStats = {
    round,
    gdp,
    priceIndex,
    inflationRate,
    giniWealth,
    hhi,
    treasuryBalance: treasury,
    unmetDemandShare,
    visibleShortageUnits
  };

  const preReport: RoundReport = {
    round,
    policyUsed: policy,
    firmReports,
    macro,
    ledger,
    event
  };

  const muhtasibRes = inspectMarketWithMuhtasib({ ...state, firms }, preReport, decisionsMap);
  if (muhtasibRes.sanctions.length > 0) {
    for (const [firmId, deduct] of Object.entries(muhtasibRes.cashDeductions)) {
      const f = firms.find((item) => item.id === firmId);
      if (f && deduct > 0) {
        f.cash = Math.max(0, f.cash - deduct);
        const rep = firmReports.find((r) => r.firmId === firmId);
        if (rep) rep.endingCash = f.cash;
      }
    }
    for (const [playerId, delta] of Object.entries(muhtasibRes.trustUpdates)) {
      const pl = players.find((p) => p.id === playerId);
      if (pl) {
        pl.trustScore = Math.max(0, Math.min(100, pl.trustScore + delta));
      }
    }
    sadaqaPool += muhtasibRes.sadaqaAdded;
    ledger.push(...muhtasibRes.ledger);
  }

  assertLedgerBalanced(ledger);

  return {
    nextFirms: firms,
    nextPlayers: players,
    nextTreasury: treasury,
    nextMudarabaPool: mudarabaPool,
    nextSadaqaPool: sadaqaPool,
    nextPriceIndex: priceIndex,
    report: {
      ...preReport,
      sanctions: muhtasibRes.sanctions
    }
  };
}

export function computeLeaderboard(
  players: PlayerState[],
  firms: FirmState[]
): LeaderboardEntry[] {
  const capitals = players.map((p) => {
    const f = findPlayerFirm(firms, p);
    let firmShareNet = 0;
    if (f && f.status === 'active') {
      const murabahaDebt = f.murabahaContracts.reduce(
        (sum, m) =>
          m.ownershipStatus !== 'completed'
            ? sum + Math.max(0, Math.round(m.remainingAmount))
            : sum,
        0
      );
      const qardDebt = f.qardContracts.reduce(
        (sum, q) =>
          q.active ? sum + Math.max(0, Math.round(q.remainingAmount)) : sum,
        0
      );
      const firmNetCash = f.cash - murabahaDebt - qardDebt;
      const partner = f.musharakaShares?.find((s) => s.playerId === p.id);
      firmShareNet = partner
        ? Math.round(firmNetCash * partner.shareRatio)
        : firmNetCash;
    }
    return Math.max(0, Math.round(p.personalCash + p.mudarabaFundBalance + firmShareNet));
  });
  const maxCap = Math.max(1, ...capitals);

  const shares = players.map((p) => {
    const f = findPlayerFirm(firms, p);
    if (!f || f.status !== 'active') return 0;
    const partner = f.musharakaShares?.find((s) => s.playerId === p.id);
    const rawShare = partner ? f.lastMarketShare * partner.shareRatio : f.lastMarketShare;
    return Math.max(0, rawShare);
  });
  const maxShare = Math.max(0, ...shares);

  const socials = players.map(
    (p) =>
      Math.max(0, p.sadaqaGiven) +
      Math.max(0, p.mudarabaFundBalance) * 0.5 +
      Math.max(0, p.trustScore) * 100_000
  );
  const maxSocial = Math.max(1, ...socials);

  return players
    .map((p, idx) => {
      const capitalScore = Math.round(
        Math.max(0, Math.min(100, (capitals[idx] / maxCap) * 100))
      );
      const marketShareScore =
        maxShare > 0
          ? Math.round(Math.max(0, Math.min(100, (shares[idx] / maxShare) * 100)))
          : 0;
      const socialScore = Math.round(
        Math.max(0, Math.min(100, (socials[idx] / maxSocial) * 100))
      );
      // Замени 0 на 0.5, если хочешь нейтральные 50 баллов при отсутствии прогнозов
      const avgForecast = p.forecastCount > 0 ? p.forecastAccuracySum / p.forecastCount : 0;
      const forecastScore = Math.round(Math.max(0, Math.min(100, avgForecast * 100)));
      const totalScore = Math.round(
        0.4 * capitalScore +
          0.2 * marketShareScore +
          0.25 * socialScore +
          0.15 * forecastScore
      );

      return {
        playerId: p.id,
        name: p.name,
        isBot: p.isBot,
        capitalScore,
        marketShareScore,
        socialScore,
        forecastScore,
        totalScore,
        endingCapital: capitals[idx],
        isBankrupt: p.isBankrupt
      };
    })
    .sort((a, b) => b.totalScore - a.totalScore || b.endingCapital - a.endingCapital);
}
