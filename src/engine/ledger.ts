import type { LedgerPosting, LedgerTransaction } from './types';

/**
 * Remainder rule for integer UZS splitting:
 * Recipient gets Math.floor(total * ratio), payer/second side keeps (total - part).
 */
export function splitAmount(total: number, ratio: number): { part: number; remainder: number } {
  const safeTotal = Math.round(total);
  const clampedRatio = Math.max(0, Math.min(1, ratio));
  const part = Math.floor(safeTotal * clampedRatio);
  const remainder = safeTotal - part;
  return { part, remainder };
}

/**
 * Remainder rule for splitting an integer into N equal parts.
 * The last installment receives the integer division remainder.
 */
export function splitInstallments(total: number, count: number): number[] {
  const safeTotal = Math.round(total);
  const n = Math.max(1, Math.floor(count));
  const base = Math.floor(safeTotal / n);
  const parts: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    parts.push(base);
  }
  parts.push(safeTotal - base * (n - 1));
  return parts;
}

export function createLedgerTx(
  id: string,
  round: number,
  type: LedgerTransaction['type'],
  description: string,
  fromAccount: string,
  toAccount: string,
  amount: number
): LedgerTransaction | null {
  const intAmount = Math.round(amount);
  if (intAmount <= 0) {
    return null;
  }
  const entries: LedgerPosting[] = [
    { accountId: fromAccount, amount: -intAmount },
    { accountId: toAccount, amount: intAmount }
  ];
  return {
    id,
    round,
    type,
    description,
    entries
  };
}

export function assertLedgerBalanced(transactions: LedgerTransaction[]): void {
  let grandTotal = 0;
  for (const tx of transactions) {
    let txSum = 0;
    for (const entry of tx.entries) {
      if (!Number.isInteger(entry.amount)) {
        throw new Error(`Non-integer ledger amount in ${tx.id}: ${entry.amount}`);
      }
      txSum += entry.amount;
    }
    if (txSum !== 0) {
      throw new Error(`Unbalanced transaction ${tx.id}: sum=${txSum}`);
    }
    grandTotal += txSum;
  }
  if (grandTotal !== 0) {
    throw new Error(`Unbalanced ledger total: ${grandTotal}`);
  }
}