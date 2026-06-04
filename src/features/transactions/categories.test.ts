import { describe, expect, it } from "vitest";

import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  LOAN_CATEGORIES,
  RECONCILIATION_CATEGORY,
  TRANSFER_CATEGORY,
  categoriesFor,
  isOperationalTransaction,
} from "./categories";

describe("categoriesFor", () => {
  it("returns income categories for Income type", () => {
    expect(categoriesFor("Income")).toEqual(INCOME_CATEGORIES);
  });

  it("returns expense categories for Expense type", () => {
    expect(categoriesFor("Expense")).toEqual(EXPENSE_CATEGORIES);
  });
});

describe("LOAN_CATEGORIES", () => {
  it("recognises the two loan-related categories used by the ledger", () => {
    expect(LOAN_CATEGORIES.has("Loan Repayment")).toBe(true);
    expect(LOAN_CATEGORIES.has("Loan")).toBe(true);
    expect(LOAN_CATEGORIES.has("Fuel")).toBe(false);
  });
});

describe("isOperationalTransaction", () => {
  it("treats ordinary categories as operational", () => {
    expect(isOperationalTransaction({ category: "Fuel" })).toBe(true);
    expect(isOperationalTransaction({ category: "Rental Payment" })).toBe(true);
  });

  it("excludes reconciliation adjustments", () => {
    expect(isOperationalTransaction({ category: RECONCILIATION_CATEGORY })).toBe(false);
  });

  it("excludes cash-to-bank transfers", () => {
    expect(isOperationalTransaction({ category: TRANSFER_CATEGORY })).toBe(false);
  });
});
