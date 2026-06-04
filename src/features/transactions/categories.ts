import type { TransactionRow, TxType } from "@/types/database";

export const INCOME_CATEGORIES = [
  "Rental Payment",
  "Loan Repayment",
  "Deposit",
  "Refund",
  "Other",
] as const;

export const EXPENSE_CATEGORIES = [
  "Fuel",
  "Parts",
  "Service",
  "Repair",
  "License Disc",
  "Insurance",
  "Tracker",
  "Installment",
  "Loan",
  "Salary",
  "Fine",
  "Bank Charges",
  "Other",
] as const;

export const LOAN_CATEGORIES = new Set<string>(["Loan Repayment", "Loan"]);

/**
 * Category used by the reconciliation feature when it auto-posts an adjustment
 * transaction to close a drift between expected and actual balances. These
 * entries keep the account balance honest but are *not* operational cashflow:
 * excluding them from monthly totals / splits / charts avoids double-counting
 * (e.g. a +R10 recon followed by a -R10 reversing recon would otherwise inflate
 * both Money In and Money Out despite netting to zero).
 */
export const RECONCILIATION_CATEGORY = "Reconciliation";

/**
 * Category used by the "Deposit cash to bank" feature. A deposit creates a
 * paired Expense (out of the cash account) + Income (into the bank account);
 * both rows carry this category so the money movement affects each account's
 * balance but is excluded from operational income/expense reports.
 */
export const TRANSFER_CATEGORY = "Transfer";

/** True for everyday income/expense entries; false for ledger-adjustment rows
 *  or internal transfers between the business's own accounts. */
export function isOperationalTransaction(t: Pick<TransactionRow, "category">): boolean {
  return t.category !== RECONCILIATION_CATEGORY && t.category !== TRANSFER_CATEGORY;
}

export function categoriesFor(type: TxType): readonly string[] {
  return type === "Income" ? INCOME_CATEGORIES : EXPENSE_CATEGORIES;
}
