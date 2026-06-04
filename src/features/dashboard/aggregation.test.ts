import { describe, expect, it } from "vitest";

import type { MonthCursor } from "@/lib/date";
import type { TransactionRow, TxType } from "@/types/database";

import { aggregate, expenseSplit, operationalMonthTransactions } from "./aggregation";

const APRIL_2026: MonthCursor = { year: 2026, month: 4 }; // 1-12, human month number

function tx(overrides: Partial<TransactionRow> & { type: TxType; amount: number }): TransactionRow {
  return {
    id: Math.random().toString(),
    code: "T000",
    tx_date: "2026-04-10",
    category: "Fuel",
    account_id: "a1",
    vehicle_id: null,
    driver_id: null,
    note: null,
    created_at: "2026-04-10T00:00:00Z",
    updated_at: "2026-04-10T00:00:00Z",
    ...overrides,
  } as TransactionRow;
}

describe("aggregate", () => {
  it("sums income and expense for transactions in the month", () => {
    const txs = [
      tx({ type: "Income", amount: 100, category: "Rental Payment" }),
      tx({ type: "Expense", amount: 40, category: "Fuel" }),
      tx({ type: "Expense", amount: 10, category: "Parts", tx_date: "2026-03-28" }), // prev month
    ];
    const a = aggregate(txs, [], APRIL_2026);
    expect(a.income).toBe(100);
    expect(a.expense).toBe(40);
    expect(a.net).toBe(60);
    expect(a.txCount).toBe(2);
  });

  it("excludes Reconciliation adjustments from monthly totals (the dashboard bug repro)", () => {
    // Scenario: user reconciles +10 then reverses with -10. Both entries are
    // in the current month. Operational cashflow should be unchanged (0 / 0),
    // regardless of these ledger-snap adjustments.
    const txs = [
      tx({ type: "Income", amount: 10, category: "Reconciliation" }),
      tx({ type: "Expense", amount: 10, category: "Reconciliation" }),
    ];
    const a = aggregate(txs, [], APRIL_2026);
    expect(a.income).toBe(0);
    expect(a.expense).toBe(0);
    expect(a.net).toBe(0);
    expect(a.txCount).toBe(0);
  });

  it("aggregates maintenance by service_date within the cursor month", () => {
    const a = aggregate(
      [],
      [
        { service_date: "2026-04-05", cost: 250 },
        { service_date: "2026-03-29", cost: 999 }, // prev month, ignored
      ],
      APRIL_2026,
    );
    expect(a.maintenance).toBe(250);
  });
});

describe("expenseSplit", () => {
  it("groups expenses by category, sorted descending", () => {
    const split = expenseSplit(
      [
        tx({ type: "Expense", amount: 100, category: "Fuel" }),
        tx({ type: "Expense", amount: 50, category: "Parts" }),
        tx({ type: "Expense", amount: 20, category: "Fuel" }),
        tx({ type: "Income", amount: 500, category: "Rental Payment" }),
      ],
      APRIL_2026,
    );
    expect(split).toEqual([
      { category: "Fuel", value: 120 },
      { category: "Parts", value: 50 },
    ]);
  });

  it("excludes Reconciliation adjustments from the expense breakdown", () => {
    const split = expenseSplit(
      [
        tx({ type: "Expense", amount: 10, category: "Reconciliation" }),
        tx({ type: "Expense", amount: 40, category: "Fuel" }),
      ],
      APRIL_2026,
    );
    expect(split).toEqual([{ category: "Fuel", value: 40 }]);
  });
});

describe("operationalMonthTransactions", () => {
  it("keeps only in-month, non-reconciliation rows", () => {
    const txs = [
      tx({ type: "Income", amount: 100 }),
      tx({ type: "Expense", amount: 50, category: "Reconciliation" }),
      tx({ type: "Expense", amount: 5, tx_date: "2026-03-28" }), // prev month
    ];
    const kept = operationalMonthTransactions(txs, APRIL_2026);
    expect(kept).toHaveLength(1);
    expect(kept[0]?.amount).toBe(100);
  });
});
