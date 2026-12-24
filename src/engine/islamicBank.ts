import { splitAmount, splitInstallments } from './ledger';
import type {
  FirmState,
  HokimPolicy,
  IjaraContract,
  MudarabaBusinessContract,
  MurabahaContract,
  QardAlHasanContract,
  RahnPledge,
  SalamContract
} from './types';

export const QARD_MAX_CAPITAL_THRESHOLD = 25_000_000;
export const QARD_RAHN_CAPITAL_THRESHOLD = 35_000_000;
export const QARD_MAX_AMOUNT = 10_000_000;
export const QARD_DEFAULT_INSTALLMENTS = 4;

export const IJARA_CAPACITY_BONUS = 2_000;
export const IJARA_RENT_PER_ROUND = 1_200_000;
export const IJARA_DURATION_ROUNDS = 3;
export const SALAM_DISCOUNT_RATIO = 0.85; // 15% discount for advance payment

export interface MurabahaPreview {
  units: number;
  supplierCost: number;
  bankMarkup: number;
  totalAmount: number;
  schedule: number[];
}

export function previewMurabaha(
  units: number,
  avc: number,
  installments: number,
  policy: HokimPolicy
): MurabahaPreview {
  const safeUnits = Math.max(100, Math.round(units));
  const safeInstallments = Math.max(1, Math.min(6, Math.round(installments)));
  const supplierCost = safeUnits * Math.round(avc);
  const bankMarkup = safeUnits * Math.max(0, Math.round(policy.murabahaMarkupPerUnit));
  const totalAmount = supplierCost + bankMarkup;
  const schedule = splitInstallments(totalAmount, safeInstallments);
  return {
    units: safeUnits,
    supplierCost,
    bankMarkup,
    totalAmount,
    schedule
  };
}

export function createMurabahaContract(
  id: string,
  firmId: string,
  round: number,
  units: number,
  avc: number,
  installments: number,
  policy: HokimPolicy
): MurabahaContract {
  const preview = previewMurabaha(units, avc, installments, policy);
  return {
    id,
    firmId,
    roundCreated: round,
    units: preview.units,
    supplierCost: preview.supplierCost,
    bankMarkup: preview.bankMarkup,
    totalAmount: preview.totalAmount,
    installmentsTotal: Math.max(1, Math.min(6, Math.round(installments))),
    installmentsPaid: 0,
    remainingAmount: preview.totalAmount,
    deferredCount: 0,
    ownershipStatus: 'sold_to_player'
  };
}

export function getNextMurabahaInstallment(contract: MurabahaContract): number {
  if (contract.remainingAmount <= 0) return 0;
  const remainingCount = Math.max(1, contract.installmentsTotal - contract.installmentsPaid);
  if (remainingCount === 1) {
    return contract.remainingAmount;
  }
  const schedule = splitInstallments(contract.totalAmount, contract.installmentsTotal);
  const idx = Math.min(contract.installmentsPaid, schedule.length - 1);
  return Math.min(contract.remainingAmount, schedule[idx]);
}

export function createMudarabaBusinessContract(
  id: string,
  firmId: string,
  round: number,
  investedCapital: number,
  policy: HokimPolicy
): MudarabaBusinessContract {
  const investorShare = Math.max(0.05, Math.min(0.95, policy.mudarabaBankShare));
  const managerShare = Number((1 - investorShare).toFixed(2));
  return {
    id,
    firmId,
    investorType: 'bank',
    roundCreated: round,
    investedCapital: Math.round(investedCapital),
    remainingCapital: Math.round(investedCapital),
    managerShare,
    investorShare,
    active: true,
    totalProfitPaidToInvestor: 0
  };
}

export function canRequestQardAlHasan(firm: FirmState): { allowed: boolean; reasonKey: string | null } {
  if (firm.status !== 'active') {
    return { allowed: false, reasonKey: 'bank_qard_err_bankrupt' };
  }
  const hasActiveQard = firm.qardContracts.some((q) => q.active && q.remainingAmount > 0);
  if (hasActiveQard) {
    return { allowed: false, reasonKey: 'bank_qard_err_active' };
  }
  const hasActiveRahn = (firm.rahnPledges ?? []).some((r) => r.active);
  const threshold = hasActiveRahn ? QARD_RAHN_CAPITAL_THRESHOLD : QARD_MAX_CAPITAL_THRESHOLD;
  if (firm.cash >= threshold) {
    return { allowed: false, reasonKey: 'bank_qard_err_capital' };
  }
  return { allowed: true, reasonKey: null };
}

export function createQardAlHasanContract(
  id: string,
  firmId: string,
  round: number,
  amount: number
): QardAlHasanContract {
  const principal = Math.max(100_000, Math.min(QARD_MAX_AMOUNT, Math.round(amount)));
  return {
    id,
    firmId,
    roundCreated: round,
    principal,
    installmentsTotal: QARD_DEFAULT_INSTALLMENTS,
    installmentsPaid: 0,
    remainingAmount: principal,
    deferredCount: 0,
    active: true
  };
}

export function settleMudarabaProfit(
  netProfitAfterTax: number,
  contract: MudarabaBusinessContract
): { investorPayout: number; managerRetained: number } {
  if (!contract.active) {
    return { investorPayout: 0, managerRetained: netProfitAfterTax };
  }
  if (netProfitAfterTax <= 0) {
    return { investorPayout: 0, managerRetained: netProfitAfterTax };
  }
  const { part: investorPayout, remainder: managerRetained } = splitAmount(
    netProfitAfterTax,
    contract.investorShare
  );
  return { investorPayout, managerRetained };
}

// --- Stage 3: Ijara, Salam, Rahn, Zakat ---

export function createIjaraContract(
  id: string,
  firmId: string,
  round: number
): IjaraContract {
  return {
    id,
    firmId,
    roundCreated: round,
    capacityBonus: IJARA_CAPACITY_BONUS,
    rentPerRound: IJARA_RENT_PER_ROUND,
    roundsRemaining: IJARA_DURATION_ROUNDS,
    deferredCount: 0,
    active: true
  };
}

export function previewSalam(units: number, avc: number): { units: number; unitPrice: number; prepaidAmount: number } {
  const safeUnits = Math.max(200, Math.round(units));
  const unitPrice = Math.max(100, Math.round(avc * SALAM_DISCOUNT_RATIO));
  return {
    units: safeUnits,
    unitPrice,
    prepaidAmount: safeUnits * unitPrice
  };
}

export function createSalamContract(
  id: string,
  firmId: string,
  round: number,
  units: number,
  avc: number
): SalamContract {
  const preview = previewSalam(units, avc);
  return {
    id,
    firmId,
    roundCreated: round,
    deliveryRound: round + 1,
    units: preview.units,
    prepaidAmount: preview.prepaidAmount,
    delivered: false
  };
}

export function createRahnPledge(
  id: string,
  firmId: string,
  round: number,
  pledgedUnits: number,
  avc: number
): RahnPledge {
  const safeUnits = Math.max(0, Math.round(pledgedUnits));
  const assessedValue = Math.round(safeUnits * avc * 0.8);
  return {
    id,
    firmId,
    roundCreated: round,
    pledgedUnits: safeUnits,
    assessedValue,
    active: safeUnits > 0
  };
}

export interface ZakatCalculationInput {
  businessCash: number;
  inventoryValue: number;
  personalCash: number;
  mudarabaBalance: number;
  shortTermPayables: number; // Murabaha remaining + Qard remaining
  nisabUzs: number;
  hawlCompleted: boolean;
}

export interface ZakatCalculationResult {
  grossZakatableAssets: number;
  deductiblePayables: number;
  netZakatableWealth: number;
  meetsNisab: boolean;
  zakatDue: number; // 2.5% = Math.floor(net * 0.025) when nisab & hawl met
}

/**
 * Pure Zakat calculator (2.5% = 1/40) strictly separate from profit tax.
 * Educational simulation only — not a fatwa.
 */
export function calculateZakat(input: ZakatCalculationInput): ZakatCalculationResult {
  const gross =
    Math.max(0, Math.round(input.businessCash)) +
    Math.max(0, Math.round(input.inventoryValue)) +
    Math.max(0, Math.round(input.personalCash)) +
    Math.max(0, Math.round(input.mudarabaBalance));
  const payables = Math.max(0, Math.round(input.shortTermPayables));
  const net = Math.max(0, gross - payables);
  const meetsNisab = net >= Math.max(1, Math.round(input.nisabUzs));
  const zakatDue = meetsNisab && input.hawlCompleted ? Math.floor(net * 0.025) : 0;

  return {
    grossZakatableAssets: gross,
    deductiblePayables: payables,
    netZakatableWealth: net,
    meetsNisab,
    zakatDue
  };
}