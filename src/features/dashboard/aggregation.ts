import { dateInMonth, type MonthCursor } from "@/lib/date";
import type { CashflowByCategoryRow, TransactionRow } from "@/types/database";
import { isOperationalTransaction } from "@/features/transactions/categories";

export interface MonthAggregates {
  income: number;
  expense: number;
  net: number;
  maintenance: number;
  txCount: number;
}

/**
 * Monthly totals for the dashboard. Ignores reconciliation adjustments so that
 * balance-snapping entries don't inflate Money In / Money Out. The adjustments
 * still affect the running account balance (shown on the Expected balance
 * tiles) — they just don't masquerade as operational cashflow here.
 */
export function aggregate(
  transactions: TransactionRow[],
  maintenanceCosts: { service_date: string; cost: number }[],
  cursor: MonthCursor,
): MonthAggregates {
  let income = 0;
  let expense = 0;
  let txCount = 0;
  for (const t of transactions) {
    if (!dateInMonth(t.tx_date, cursor)) continue;
    if (!isOperationalTransaction(t)) continue;
    txCount += 1;
    if (t.type === "Income") income += Number(t.amount);
    else expense += Number(t.amount);
  }
  let maintenance = 0;
  for (const m of maintenanceCosts) {
    if (dateInMonth(m.service_date, cursor)) maintenance += Number(m.cost);
  }
  return { income, expense, net: income - expense, maintenance, txCount };
}

/** Expense breakdown by category for the month. Reconciliation is excluded. */
export function expenseSplit(
  transactions: TransactionRow[],
  cursor: MonthCursor,
): CashflowByCategoryRow[] {
  const byCat = new Map<string, number>();
  for (const t of transactions) {
    if (t.type !== "Expense") continue;
    if (!dateInMonth(t.tx_date, cursor)) continue;
    if (!isOperationalTransaction(t)) continue;
    byCat.set(t.category, (byCat.get(t.category) ?? 0) + Number(t.amount));
  }
  return Array.from(byCat.entries())
    .map(([category, value]) => ({ category, value }))
    .sort((a, b) => b.value - a.value);
}

/**
 * Keeps only operational transactions in the given month — used by the daily
 * cashflow chart so its bars match the Money-In/Out tiles above it.
 */
export function operationalMonthTransactions(
  transactions: TransactionRow[],
  cursor: MonthCursor,
): TransactionRow[] {
  return transactions.filter(
    (t) => dateInMonth(t.tx_date, cursor) && isOperationalTransaction(t),
  );
}
