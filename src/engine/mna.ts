import { getEffectiveCityIndustry } from '../data/industries';
import { createMudarabaBusinessContract } from './islamicBank';
import { assertLedgerBalanced, createLedgerTx } from './ledger';
import type {
  DealOffer,
  FirmState,
  GameState,
  LedgerTransaction,
  MusharakaShare
} from './types';

export interface MnaForecast {
  mergedMarketShare: number;
  hhiBefore: number;
  hhiAfter: number;
  muhtasibRiskWarning: boolean;
}

export function forecastMnaImpact(
  firms: FirmState[],
  firmAId: string,
  firmBId: string
): MnaForecast {
  const active = firms.filter((f) => f.status === 'active');
  if (active.length === 0) {
    return { mergedMarketShare: 0, hhiBefore: 0, hhiAfter: 0, muhtasibRiskWarning: false };
  }

  const totalSales = active.reduce((s, f) => s + Math.max(0, f.lastUnitsSold), 0);
  const getShare = (f: FirmState) =>
    totalSales > 0 ? f.lastUnitsSold / totalSales : 1 / active.length;

  let hhiBefore = 0;
  let shareA = 0;
  let shareB = 0;
  const otherShares: number[] = [];

  for (const f of active) {
    const sh = getShare(f);
    hhiBefore += Math.pow(sh * 100, 2);
    if (f.id === firmAId) shareA = sh;
    else if (f.id === firmBId) shareB = sh;
    else otherShares.push(sh);
  }

  const mergedMarketShare = Number(Math.min(1, shareA + shareB).toFixed(4));
  let hhiAfter = Math.pow(mergedMarketShare * 100, 2);
  for (const sh of otherShares) {
    hhiAfter += Math.pow(sh * 100, 2);
  }

  return {
    mergedMarketShare,
    hhiBefore: Math.round(hhiBefore),
    hhiAfter: Math.round(hhiAfter),
    muhtasibRiskWarning: mergedMarketShare > 0.5
  };
}

export function evaluateBotDealResponse(
  offer: DealOffer,
  state: GameState
): { accepted: boolean; reason: string } {
  const targetFirm = state.firms.find((f) => f.id === offer.toFirmId);
  const senderFirm = state.firms.find((f) => f.id === offer.fromFirmId);
  if (!targetFirm || !senderFirm || targetFirm.status !== 'active') {
    return { accepted: false, reason: 'Target firm is inactive.' };
  }

  const effCity = getEffectiveCityIndustry(state.settings.cityId, state.settings.industryId);
  const invValuation = Math.round(targetFirm.inventory * effCity.avc);

  if (offer.kind === 'buyout') {
    const buyoutPrice = Math.round(offer.buyoutPrice ?? 0);
    const mult =
      targetFirm.botDifficulty === 'smart'
        ? 2.6
        : targetFirm.botDifficulty === 'easy'
          ? 1.8
          : 2.2;
    const personalityMult = targetFirm.botPersonality === 'premium' ? 1.1 : 1.0;
    const expectedProfitPart = Math.max(0, targetFirm.lastNetProfit) * mult * personalityMult;
    const fairValue = Math.round(targetFirm.cash + invValuation + expectedProfitPart);

    if (buyoutPrice >= fairValue && senderFirm.cash >= buyoutPrice) {
      return {
        accepted: true,
        reason: `Accepted: offer (${buyoutPrice}) >= fair valuation (${fairValue}).`
      };
    }
    return {
      accepted: false,
      reason: `Rejected: offer (${buyoutPrice}) is below fair valuation (${fairValue}).`
    };
  }

  if (offer.kind === 'musharaka') {
    const senderShare = Math.max(0.1, Math.min(0.9, offer.musharakaSenderShare ?? 0.5));
    const targetProposedShare = 1 - senderShare;

    const senderValue = Math.max(1, senderFirm.cash + Math.round(senderFirm.inventory * effCity.avc));
    const targetValue = Math.max(1, targetFirm.cash + invValuation);
    const fairTargetShare = targetValue / (senderValue + targetValue);

    const tolerance = targetFirm.botDifficulty === 'easy' ? 0.12 : 0.06;
    if (targetProposedShare >= fairTargetShare - tolerance) {
      return {
        accepted: true,
        reason: `Accepted: proposed share (${Math.round(targetProposedShare * 100)}%) matches capital contribution (${Math.round(fairTargetShare * 100)}%).`
      };
    }
    return {
      accepted: false,
      reason: `Rejected: proposed share (${Math.round(targetProposedShare * 100)}%) is below contribution share (${Math.round(fairTargetShare * 100)}%).`
    };
  }

  // mudaraba_p2p
  const invAmt = Math.round(offer.mudarabaAmount ?? 0);
  const invShare = offer.mudarabaInvestorShare ?? 0.3;
  if (invAmt >= 500_000 && invShare <= 0.45) {
    return {
      accepted: true,
      reason: `Accepted Mudaraba investment of ${invAmt} with ${Math.round(invShare * 100)}% profit share.`
    };
  }
  return {
    accepted: false,
    reason: 'Rejected: investor profit share too high or amount too low.'
  };
}

export interface MnaExecutionResult {
  nextState: GameState;
  ledger: LedgerTransaction[];
  error?: string;
}

export function executeBuyoutDeal(
  state: GameState,
  offer: DealOffer,
  txPrefix: string
): MnaExecutionResult {
  const buyerFirm = state.firms.find((f) => f.id === offer.fromFirmId);
  const targetFirm = state.firms.find((f) => f.id === offer.toFirmId);
  const buyerPlayer = state.players.find((p) => p.id === offer.fromPlayerId);
  const sellerPlayer = state.players.find((p) => p.id === offer.toPlayerId);
  const price = Math.round(offer.buyoutPrice ?? 0);

  if (!buyerFirm || !targetFirm || !buyerPlayer || !sellerPlayer) {
    return { nextState: state, ledger: [], error: 'invalid_entities' };
  }
  if (buyerFirm.status !== 'active' || targetFirm.status !== 'active') {
    return { nextState: state, ledger: [], error: 'inactive_firm' };
  }
  if (price <= 0 || buyerFirm.cash < price) {
    return { nextState: state, ledger: [], error: 'insufficient_funds' };
  }

  const ledger: LedgerTransaction[] = [];
  let seq = 0;

  // Settle any active Murabaha / Qard obligations out of buyout proceeds (without riba/penalties)
  let remainingSellerProceeds = price;
  let treasuryDelta = 0;
  let sadaqaDelta = 0;

  for (const m of targetFirm.murabahaContracts) {
    if (m.remainingAmount <= 0 || m.ownershipStatus === 'completed') continue;
    const pay = Math.min(remainingSellerProceeds, m.remainingAmount);
    if (pay > 0) {
      remainingSellerProceeds -= pay;
      treasuryDelta += pay;
      const tx = createLedgerTx(
        `${txPrefix}_mur_${++seq}`,
        state.currentRound,
        'murabaha_installment',
        `Murabaha settled on buyout of ${targetFirm.name}`,
        `firm:${buyerFirm.id}`,
        'ext:treasury',
        pay
      );
      if (tx) ledger.push(tx);
    }
  }

  for (const q of targetFirm.qardContracts) {
    if (!q.active || q.remainingAmount <= 0) continue;
    const pay = Math.min(remainingSellerProceeds, q.remainingAmount);
    if (pay > 0) {
      remainingSellerProceeds -= pay;
      sadaqaDelta += pay;
      const tx = createLedgerTx(
        `${txPrefix}_qard_${++seq}`,
        state.currentRound,
        'qard_repay',
        `Qard al-Hasan settled on buyout of ${targetFirm.name}`,
        `firm:${buyerFirm.id}`,
        'ext:sadaqa_fund',
        pay
      );
      if (tx) ledger.push(tx);
    }
  }

  if (remainingSellerProceeds > 0) {
    const txBuyout = createLedgerTx(
      `${txPrefix}_pay_${++seq}`,
      state.currentRound,
      'mna_buyout',
      `Buyout of ${targetFirm.name} by ${buyerFirm.name}`,
      `firm:${buyerFirm.id}`,
      `player_wallet:${sellerPlayer.id}`,
      remainingSellerProceeds
    );
    if (txBuyout) ledger.push(txBuyout);
  }

  // Target firm's remaining cash transfers to buyer firm on asset transfer
  const transferredCash = Math.max(0, targetFirm.cash);
  if (transferredCash > 0) {
    const txCash = createLedgerTx(
      `${txPrefix}_cash_${++seq}`,
      state.currentRound,
      'mna_buyout',
      `Target cash acquired from ${targetFirm.name}`,
      `firm:${targetFirm.id}`,
      `firm:${buyerFirm.id}`,
      transferredCash
    );
    if (txCash) ledger.push(txCash);
  }

  assertLedgerBalanced(ledger);

  const nextFirms = state.firms.map((f) => {
    if (f.id === buyerFirm.id) {
      return {
        ...f,
        cash: f.cash - price + transferredCash,
        inventory: f.inventory + targetFirm.inventory,
        capacity: f.capacity + targetFirm.capacity,
        adStock: Math.round(f.adStock + targetFirm.adStock * 0.7)
      };
    }
    if (f.id === targetFirm.id) {
      return {
        ...f,
        cash: 0,
        inventory: 0,
        capacity: 0,
        adStock: 0,
        status: 'bankrupt' as const,
        mergedIntoFirmId: buyerFirm.id,
        murabahaContracts: [],
        qardContracts: []
      };
    }
    return f;
  });

  const nextPlayers = state.players.map((p) => {
    if (p.id === sellerPlayer.id) {
      return {
        ...p,
        personalCash: p.personalCash + remainingSellerProceeds,
        isBankrupt: true,
        exitedViaBuyout: true
      };
    }
    return p;
  });

  const nextOffers = (state.dealOffers ?? []).map((o) =>
    o.id === offer.id ? { ...o, status: 'accepted' as const } : o
  );

  return {
    ledger,
    nextState: {
      ...state,
      treasuryBalance: state.treasuryBalance + treasuryDelta,
      sadaqaPoolBalance: state.sadaqaPoolBalance + sadaqaDelta,
      pendingBankLedger: [...(state.pendingBankLedger ?? []), ...ledger],
      firms: nextFirms,
      players: nextPlayers,
      dealOffers: nextOffers
    }
  };
}

export function executeMusharakaDeal(
  state: GameState,
  offer: DealOffer,
  txPrefix: string
): MnaExecutionResult {
  const senderFirm = state.firms.find((f) => f.id === offer.fromFirmId);
  const targetFirm = state.firms.find((f) => f.id === offer.toFirmId);
  const senderPlayer = state.players.find((p) => p.id === offer.fromPlayerId);
  const targetPlayer = state.players.find((p) => p.id === offer.toPlayerId);

  if (!senderFirm || !targetFirm || !senderPlayer || !targetPlayer) {
    return { nextState: state, ledger: [], error: 'invalid_entities' };
  }
  if (senderFirm.status !== 'active' || targetFirm.status !== 'active') {
    return { nextState: state, ledger: [], error: 'inactive_firm' };
  }

  const senderRatio = Number(
    Math.max(0.1, Math.min(0.9, offer.musharakaSenderShare ?? 0.5)).toFixed(2)
  );
  const city = getEffectiveCityIndustry(state.settings.cityId, state.settings.industryId);
  const mergedFixedCost = Math.round(
    ((senderFirm.fixedCost ?? city.fixedCost) + (targetFirm.fixedCost ?? city.fixedCost)) * 0.75
  );
  const targetRatio = Number((1 - senderRatio).toFixed(2));
  const managerIsSender = offer.managerIsSender ?? true;

  const primaryFirm = managerIsSender ? senderFirm : targetFirm;
  const secondaryFirm = managerIsSender ? targetFirm : senderFirm;

  const ledger: LedgerTransaction[] = [];
  if (secondaryFirm.cash > 0) {
    const txPool = createLedgerTx(
      `${txPrefix}_mush_pool`,
      state.currentRound,
      'musharaka_share',
      `Musharaka capital pooling: ${secondaryFirm.name} -> ${primaryFirm.name}`,
      `firm:${secondaryFirm.id}`,
      `firm:${primaryFirm.id}`,
      secondaryFirm.cash
    );
    if (txPool) ledger.push(txPool);
  }
  assertLedgerBalanced(ledger);

  const shares: MusharakaShare[] = [
    {
      playerId: senderPlayer.id,
      playerName: senderPlayer.name,
      shareRatio: senderRatio,
      isManager: managerIsSender
    },
    {
      playerId: targetPlayer.id,
      playerName: targetPlayer.name,
      shareRatio: targetRatio,
      isManager: !managerIsSender
    }
  ];

  const nextFirms = state.firms.map((f) => {
    if (f.id === primaryFirm.id) {
      return {
        ...f,
        ownerId: managerIsSender ? senderPlayer.id : targetPlayer.id,
        name: `${senderFirm.name} + ${targetFirm.name}`,
        isBot: senderFirm.isBot && targetFirm.isBot,
        cash: senderFirm.cash + targetFirm.cash,
        inventory: senderFirm.inventory + targetFirm.inventory,
        capacity: senderFirm.capacity + targetFirm.capacity,
        fixedCost: mergedFixedCost,
        adStock: Math.round(primaryFirm.adStock + secondaryFirm.adStock * 0.7),
        musharakaShares: shares,
        murabahaContracts: [...senderFirm.murabahaContracts, ...targetFirm.murabahaContracts],
        mudarabaContracts: [...senderFirm.mudarabaContracts, ...targetFirm.mudarabaContracts],
        qardContracts: [...senderFirm.qardContracts, ...targetFirm.qardContracts]
      };
    }
    if (f.id === secondaryFirm.id) {
      return {
        ...f,
        cash: 0,
        inventory: 0,
        capacity: 0,
        adStock: 0,
        status: 'bankrupt' as const,
        mergedIntoFirmId: primaryFirm.id,
        murabahaContracts: [],
        mudarabaContracts: [],
        qardContracts: []
      };
    }
    return f;
  });

  const nextPlayers = state.players.map((p) => {
    if (p.id === senderPlayer.id || p.id === targetPlayer.id) {
      return { ...p, firmId: primaryFirm.id };
    }
    return p;
  });

  const nextOffers = (state.dealOffers ?? []).map((o) =>
    o.id === offer.id ? { ...o, status: 'accepted' as const } : o
  );

  return {
    ledger,
    nextState: {
      ...state,
      pendingBankLedger: [...(state.pendingBankLedger ?? []), ...ledger],
      firms: nextFirms,
      players: nextPlayers,
      dealOffers: nextOffers
    }
  };
}

export function executeP2pMudarabaDeal(
  state: GameState,
  offer: DealOffer,
  txPrefix: string
): MnaExecutionResult {
  const investorPlayer = state.players.find((p) => p.id === offer.fromPlayerId);
  const targetFirm = state.firms.find((f) => f.id === offer.toFirmId);
  const amount = Math.round(offer.mudarabaAmount ?? 0);

  if (!investorPlayer || !targetFirm || targetFirm.status !== 'active' || amount <= 0) {
    return { nextState: state, ledger: [], error: 'invalid_entities' };
  }
  if (investorPlayer.personalCash < amount) {
    return { nextState: state, ledger: [], error: 'insufficient_funds' };
  }

  const investorShare = Math.max(0.05, Math.min(0.95, offer.mudarabaInvestorShare ?? 0.3));
  const managerShare = Number((1 - investorShare).toFixed(2));

  const tx = createLedgerTx(
    `${txPrefix}_mud_p2p`,
    state.currentRound,
    'mudaraba_p2p',
    `P2P Mudaraba: ${investorPlayer.name} -> ${targetFirm.name}`,
    `player_wallet:${investorPlayer.id}`,
    `firm:${targetFirm.id}`,
    amount
  );
  const ledger = tx ? [tx] : [];
  assertLedgerBalanced(ledger);

  const contract = {
    ...createMudarabaBusinessContract(
      `${txPrefix}_c`,
      targetFirm.id,
      state.currentRound,
      amount,
      state.policy
    ),
    investorType: 'player' as const,
    investorPlayerId: investorPlayer.id,
    managerShare,
    investorShare
  };

  return {
    ledger,
    nextState: {
      ...state,
      pendingBankLedger: [...(state.pendingBankLedger ?? []), ...ledger],
      players: state.players.map((p) =>
        p.id === investorPlayer.id ? { ...p, personalCash: p.personalCash - amount } : p
      ),
      firms: state.firms.map((f) =>
        f.id === targetFirm.id
          ? {
              ...f,
              cash: f.cash + amount,
              mudarabaContracts: [...f.mudarabaContracts, contract]
            }
          : f
      ),
      dealOffers: (state.dealOffers ?? []).map((o) =>
        o.id === offer.id ? { ...o, status: 'accepted' as const } : o
      )
    }
  };
}
