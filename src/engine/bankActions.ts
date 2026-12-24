import { getEffectiveCityIndustry } from '../data/industries';
import {
  canRequestQardAlHasan,
  createIjaraContract,
  createMudarabaBusinessContract,
  createMurabahaContract,
  createQardAlHasanContract,
  createRahnPledge,
  createSalamContract
} from './islamicBank';
import { assertLedgerBalanced, createLedgerTx } from './ledger';
import type { BankActionPayload, GameState } from './types';

let idSequence = 0;

function nextActionId(prefix: string): string {
  idSequence += 1;
  return `${prefix}_${Date.now()}_${idSequence}_${Math.random().toString(36).slice(2, 6)}`;
}

export function applyBankAction(
  gs: GameState,
  actorPlayerId: string,
  payload: BankActionPayload
): { nextState: GameState | null; errorKey: string | null } {
  if (gs.phase !== 'business' && gs.phase !== 'consumer') {
    return { nextState: null, errorKey: 'game_phase_report' };
  }
  const actor = gs.players.find((p) => p.id === actorPlayerId);
  const firm = gs.firms.find((f) => f.id === actor?.firmId);
  if (!actor || !firm) return { nextState: null, errorKey: null };
  const effCity = getEffectiveCityIndustry(gs.settings.cityId, gs.settings.industryId ?? 'bakery');
  const pendingLedger = gs.pendingBankLedger ?? [];

  if (payload.kind === 'murabaha') {
    if (firm.status !== 'active') return { nextState: null, errorKey: 'bank_qard_err_bankrupt' };
    const contract = createMurabahaContract(
      nextActionId(`mur_r${gs.currentRound}`),
      firm.id,
      gs.currentRound,
      payload.units,
      effCity.avc,
      payload.installments,
      gs.policy
    );
    if (gs.treasuryBalance < contract.supplierCost) {
      return { nextState: null, errorKey: 'bank_err_treasury_low' };
    }
    const tx = createLedgerTx(
      nextActionId(`tx_mur_buy_r${gs.currentRound}`),
      gs.currentRound,
      'murabaha_purchase',
      `Murabaha: bank purchased ${contract.units} raw units for ${firm.name}`,
      'ext:treasury',
      'ext:suppliers',
      contract.supplierCost
    );
    if (!tx) return { nextState: null, errorKey: null };
    assertLedgerBalanced([tx]);
    return {
      errorKey: null,
      nextState: {
        ...gs,
        treasuryBalance: gs.treasuryBalance - contract.supplierCost,
        pendingBankLedger: [...pendingLedger, tx],
        firms: gs.firms.map((f) =>
          f.id === firm.id
            ? {
                ...f,
                inventory: f.inventory + contract.units,
                murabahaContracts: [...f.murabahaContracts, contract]
              }
            : f
        )
      }
    };
  }

  if (payload.kind === 'mudaraba_biz') {
    if (firm.status !== 'active') return { nextState: null, errorKey: 'bank_qard_err_bankrupt' };
    const safeAmt = Math.max(100_000, Math.round(payload.amount));
    if (gs.treasuryBalance < safeAmt) {
      return { nextState: null, errorKey: 'bank_err_treasury_low' };
    }
    const contract = createMudarabaBusinessContract(
      nextActionId(`mud_r${gs.currentRound}`),
      firm.id,
      gs.currentRound,
      safeAmt,
      gs.policy
    );
    const tx = createLedgerTx(
      nextActionId(`tx_mud_inv_r${gs.currentRound}`),
      gs.currentRound,
      'mudaraba_invest',
      `Mudaraba capital invested into ${firm.name}`,
      'ext:treasury',
      `firm:${firm.id}`,
      safeAmt
    );
    if (!tx) return { nextState: null, errorKey: null };
    assertLedgerBalanced([tx]);
    return {
      errorKey: null,
      nextState: {
        ...gs,
        treasuryBalance: gs.treasuryBalance - safeAmt,
        pendingBankLedger: [...pendingLedger, tx],
        firms: gs.firms.map((f) =>
          f.id === firm.id
            ? {
                ...f,
                cash: f.cash + safeAmt,
                mudarabaContracts: [...f.mudarabaContracts, contract]
              }
            : f
        )
      }
    };
  }

  if (payload.kind === 'mudaraba_invest') {
    const safeAmt = Math.max(0, Math.round(payload.amount));
    if (safeAmt <= 0 || actor.personalCash < safeAmt) {
      return { nextState: null, errorKey: 'bank_err_wallet_low' };
    }
    const tx = createLedgerTx(
      nextActionId(`tx_pmud_in_r${gs.currentRound}`),
      gs.currentRound,
      'mudaraba_invest',
      `${actor.name} invested into Mudaraba account`,
      `player_wallet:${actor.id}`,
      'mudaraba_fund:pool',
      safeAmt
    );
    if (!tx) return { nextState: null, errorKey: null };
    assertLedgerBalanced([tx]);
    return {
      errorKey: null,
      nextState: {
        ...gs,
        mudarabaPoolBalance: gs.mudarabaPoolBalance + safeAmt,
        pendingBankLedger: [...pendingLedger, tx],
        players: gs.players.map((p) =>
          p.id === actor.id
            ? {
                ...p,
                personalCash: p.personalCash - safeAmt,
                mudarabaFundBalance: p.mudarabaFundBalance + safeAmt
              }
            : p
        )
      }
    };
  }

  if (payload.kind === 'mudaraba_withdraw') {
    const safeAmt = Math.min(
      actor.mudarabaFundBalance,
      gs.mudarabaPoolBalance,
      Math.max(0, Math.round(payload.amount))
    );
    if (safeAmt <= 0) {
      return { nextState: null, errorKey: 'bank_err_wallet_low' };
    }
    const tx = createLedgerTx(
      nextActionId(`tx_pmud_out_r${gs.currentRound}`),
      gs.currentRound,
      'mudaraba_payout',
      `${actor.name} withdrew from Mudaraba account`,
      'mudaraba_fund:pool',
      `player_wallet:${actor.id}`,
      safeAmt
    );
    if (!tx) return { nextState: null, errorKey: null };
    assertLedgerBalanced([tx]);
    return {
      errorKey: null,
      nextState: {
        ...gs,
        mudarabaPoolBalance: gs.mudarabaPoolBalance - safeAmt,
        pendingBankLedger: [...pendingLedger, tx],
        players: gs.players.map((p) =>
          p.id === actor.id
            ? {
                ...p,
                personalCash: p.personalCash + safeAmt,
                mudarabaFundBalance: p.mudarabaFundBalance - safeAmt
              }
            : p
        )
      }
    };
  }

  if (payload.kind === 'ijara') {
    if (firm.status !== 'active') return { nextState: null, errorKey: 'bank_qard_err_bankrupt' };
    const contract = createIjaraContract(nextActionId(`ij_r${gs.currentRound}`), firm.id, gs.currentRound);
    return {
      errorKey: null,
      nextState: {
        ...gs,
        firms: gs.firms.map((f) =>
          f.id === firm.id
            ? { ...f, ijaraContracts: [...(f.ijaraContracts ?? []), contract] }
            : f
        )
      }
    };
  }

  if (payload.kind === 'salam') {
    if (firm.status !== 'active') return { nextState: null, errorKey: 'bank_qard_err_bankrupt' };
    const contract = createSalamContract(
      nextActionId(`sal_r${gs.currentRound}`),
      firm.id,
      gs.currentRound,
      payload.units,
      effCity.avc
    );
    if (firm.cash < contract.prepaidAmount) {
      return { nextState: null, errorKey: 'bank_err_wallet_low' };
    }
    const tx = createLedgerTx(
      nextActionId(`tx_sal_r${gs.currentRound}`),
      gs.currentRound,
      'salam_prepay',
      `Salam advance payment for ${contract.units} units by ${firm.name}`,
      `firm:${firm.id}`,
      'ext:suppliers',
      contract.prepaidAmount
    );
    if (!tx) return { nextState: null, errorKey: null };
    assertLedgerBalanced([tx]);
    return {
      errorKey: null,
      nextState: {
        ...gs,
        pendingBankLedger: [...pendingLedger, tx],
        firms: gs.firms.map((f) =>
          f.id === firm.id
            ? {
                ...f,
                cash: f.cash - contract.prepaidAmount,
                salamContracts: [...(f.salamContracts ?? []), contract]
              }
            : f
        )
      }
    };
  }

  if (payload.kind === 'rahn') {
    if (firm.status !== 'active' || firm.inventory < payload.units || payload.units <= 0) {
      return { nextState: null, errorKey: 'bank_err_wallet_low' };
    }
    const pledge = createRahnPledge(
      nextActionId(`rahn_r${gs.currentRound}`),
      firm.id,
      gs.currentRound,
      payload.units,
      effCity.avc
    );
    return {
      errorKey: null,
      nextState: {
        ...gs,
        firms: gs.firms.map((f) =>
          f.id === firm.id
            ? { ...f, rahnPledges: [...(f.rahnPledges ?? []), pledge] }
            : f
        )
      }
    };
  }

  const eligibility = canRequestQardAlHasan(firm);
  if (!eligibility.allowed) {
    return { nextState: null, errorKey: eligibility.reasonKey };
  }
  const contract = createQardAlHasanContract(
    nextActionId(`qard_r${gs.currentRound}`),
    firm.id,
    gs.currentRound,
    payload.amount
  );
  if (gs.sadaqaPoolBalance < contract.principal) {
    return { nextState: null, errorKey: 'bank_err_treasury_low' };
  }
  const tx = createLedgerTx(
    nextActionId(`tx_qard_iss_r${gs.currentRound}`),
    gs.currentRound,
    'qard_issue',
    `Qard al-Hasan issued to ${firm.name}`,
    'ext:sadaqa_fund',
    `firm:${firm.id}`,
    contract.principal
  );
  if (!tx) return { nextState: null, errorKey: null };
  assertLedgerBalanced([tx]);
  return {
    errorKey: null,
    nextState: {
      ...gs,
      sadaqaPoolBalance: gs.sadaqaPoolBalance - contract.principal,
      pendingBankLedger: [...pendingLedger, tx],
      firms: gs.firms.map((f) =>
        f.id === firm.id
          ? {
              ...f,
              cash: f.cash + contract.principal,
              qardContracts: [...f.qardContracts, contract]
            }
          : f
      )
    }
  };
}
