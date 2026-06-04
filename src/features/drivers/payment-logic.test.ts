import { describe, expect, it } from "vitest";

import type { DriverRow } from "@/types/database";

import {
  computeOverdue,
  formatDueRelative,
  lastDueDate,
  nextDueDate,
  paidInCurrentPeriod,
  paidInCurrentPeriodByDriver,
  paymentStatus,
} from "./payment-logic";

function driver(overrides: Partial<DriverRow> = {}): DriverRow {
  return {
    id: "d1",
    code: "D001",
    full_name: "Test Driver",
    phone: null,
    email: null,
    id_number: null,
    status: "Active",
    type: "Rental",
    employee_id: null,
    deposit_balance: 0,
    loan_balance: 0,
    join_date: "2026-01-05", // Monday
    rating: "Good",
    payment_frequency: null,
    payment_day: null,
    payment_amount: null,
    grace_hours: 12,
    notes: null,
    created_at: "2026-01-05T00:00:00Z",
    updated_at: "2026-01-05T00:00:00Z",
    ...overrides,
  };
}

describe("lastDueDate", () => {
  it("returns null when no schedule is configured", () => {
    expect(lastDueDate(driver(), new Date("2026-04-10"))).toBeNull();
  });

  it("weekly: returns the current week's payment day (earlier weekday in same week)", () => {
    // payment_day = 3 (Wed). asOf = Fri Apr 10 \u2192 current week's Wed is Apr 8.
    const d = driver({ payment_frequency: "Weekly", payment_day: 3 });
    const due = lastDueDate(d, new Date(2026, 3, 10))!;
    expect(due.getFullYear()).toBe(2026);
    expect(due.getMonth()).toBe(3);
    expect(due.getDate()).toBe(8);
  });

  it("weekly: returns today when asOf is on the payment weekday", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 5 });
    const due = lastDueDate(d, new Date(2026, 3, 10))!; // Friday
    expect(due.getDate()).toBe(10);
  });

  it("weekly: returns the upcoming payment day when asOf is before it in the same week", () => {
    // payment_day = 5 (Fri). asOf = Tue Apr 14 2026 \u2192 Mon week-start = Apr 13.
    // Current week's Fri = Apr 17, which is in the future.
    const d = driver({ payment_frequency: "Weekly", payment_day: 5 });
    const due = lastDueDate(d, new Date(2026, 3, 14))!;
    expect(due.getMonth()).toBe(3);
    expect(due.getDate()).toBe(17);
  });

  it("fortnightly: returns the current 14-day block's payment day", () => {
    // join_date = Mon 2026-01-05, payment_day = 1 (Monday). Blocks anchored at
    // Jan 5, Jan 19, Feb 2, Feb 16, Mar 2, Mar 16, Mar 30, Apr 13 \u2026
    const d = driver({ payment_frequency: "Fortnightly", payment_day: 1 });
    const due = lastDueDate(d, new Date(2026, 3, 15))!; // Wed Apr 15
    expect(due.getDate()).toBe(13);
    expect(due.getMonth()).toBe(3);
  });

  it("monthly: returns this month's due date even if it is still in the future", () => {
    const d = driver({ payment_frequency: "Monthly", payment_day: 25 });
    const beforeDue = lastDueDate(d, new Date(2026, 3, 10))!;
    expect(beforeDue.getMonth()).toBe(3);
    expect(beforeDue.getDate()).toBe(25);
    const atDue = lastDueDate(d, new Date(2026, 3, 25))!;
    expect(atDue.getMonth()).toBe(3);
    expect(atDue.getDate()).toBe(25);
  });

  it("monthly: clamps to last day of short months (day=31 in Feb)", () => {
    const d = driver({ payment_frequency: "Monthly", payment_day: 31 });
    const due = lastDueDate(d, new Date(2026, 1, 28))!; // Feb 28, 2026 (non-leap)
    expect(due.getMonth()).toBe(1);
    expect(due.getDate()).toBe(28);
  });

  it("anchors the due time at 12:00 (noon) on the due day", () => {
    const weekly = driver({ payment_frequency: "Weekly", payment_day: 5 });
    expect(lastDueDate(weekly, new Date(2026, 3, 14))!.getHours()).toBe(12);
    const monthly = driver({ payment_frequency: "Monthly", payment_day: 10 });
    expect(lastDueDate(monthly, new Date(2026, 3, 10))!.getHours()).toBe(12);
  });
});

describe("computeOverdue", () => {
  it("returns null for drivers without a schedule", () => {
    expect(computeOverdue(driver(), 0, new Date())).toBeNull();
  });

  it("is not overdue when a payment has been recorded in the current period", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 1 }); // Monday
    const now = new Date(2026, 3, 15, 18, 0); // Wed Apr 15, 18:00
    // Any payment in the period counts when payment_amount is not set.
    const res = computeOverdue(d, 100, now)!;
    expect(res.covered).toBe(true);
    expect(res.overdue).toBe(false);
  });

  it("is not overdue if still inside the grace window", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 1, grace_hours: 12 });
    // Grace clock starts at 12:00 on the due day, so 20:00 is 8h into grace.
    const now = new Date(2026, 3, 13, 20, 0);
    const res = computeOverdue(d, 0, now)!;
    expect(res.covered).toBe(false);
    expect(res.overdue).toBe(false);
    expect(res.hoursOverdue).toBeCloseTo(8, 5);
  });

  it("flags overdue once past the grace window with no payment in period", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 1, grace_hours: 12 });
    // dueAt = Mon 12:00; 24h later (Tue 12:00) is past the 12h grace.
    const now = new Date(2026, 3, 14, 12, 0);
    const res = computeOverdue(d, 0, now)!;
    expect(res.covered).toBe(false);
    expect(res.overdue).toBe(true);
    expect(res.hoursOverdue).toBeCloseTo(24, 5);
  });

  it("flags overdue when the driver has never paid", () => {
    const d = driver({ payment_frequency: "Monthly", payment_day: 1, grace_hours: 12 });
    const res = computeOverdue(d, 0, new Date(2026, 3, 10))!;
    expect(res.covered).toBe(false);
    expect(res.overdue).toBe(true);
  });

  it("is not overdue on Tuesday when Friday is the payment day, even with no payment yet", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 5, grace_hours: 12 });
    const now = new Date(2026, 3, 14, 10, 0); // Tue Apr 14 10:00
    const res = computeOverdue(d, 0, now)!;
    expect(res.overdue).toBe(false);
    expect(res.hoursOverdue).toBeLessThan(0); // due date is in the future
  });

  it("flags overdue after Friday + grace when the week's payment is still missing", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 5, grace_hours: 12 });
    const now = new Date(2026, 3, 18, 13, 0);
    const res = computeOverdue(d, 0, now)!;
    expect(res.covered).toBe(false);
    expect(res.overdue).toBe(true);
  });

  it("partial payment: flags partial (not overdue) when paid < expected in period", () => {
    const d = driver({
      payment_frequency: "Weekly", payment_day: 5, grace_hours: 12,
      payment_amount: 1000,
    });
    const now = new Date(2026, 3, 18, 13, 0); // Sat past Fri deadline
    const res = computeOverdue(d, 400, now)!;
    expect(res.covered).toBe(false);
    expect(res.partial).toBe(true);
    expect(res.overdue).toBe(false); // partial is not overdue \u2014 separate tone
    expect(res.outstanding).toBe(600);
    expect(res.expectedAmount).toBe(1000);
    expect(res.paidInPeriod).toBe(400);
  });

  it("partial cleared: flags covered when paid >= expected", () => {
    const d = driver({
      payment_frequency: "Weekly", payment_day: 5, grace_hours: 12,
      payment_amount: 1000,
    });
    const now = new Date(2026, 3, 18, 13, 0);
    const res = computeOverdue(d, 1000, now)!;
    expect(res.covered).toBe(true);
    expect(res.partial).toBe(false);
    expect(res.outstanding).toBe(0);
  });
});

describe("nextDueDate", () => {
  it("weekly: steps forward by 7 days", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 1 });
    const next = nextDueDate(d, new Date(2026, 3, 15))!; // Wed \u2192 last Mon = Apr 13
    expect(next.getDate()).toBe(20); // Mon Apr 20
  });

  it("monthly: rolls to next month", () => {
    const d = driver({ payment_frequency: "Monthly", payment_day: 10 });
    const next = nextDueDate(d, new Date(2026, 3, 15))!;
    expect(next.getMonth()).toBe(4); // May
    expect(next.getDate()).toBe(10);
  });

  it("returns the current period's due date when it is still in the future", () => {
    // payment_day=5 (Fri), asOf=Tue Apr 14 \u2192 upcoming Fri Apr 17 is the next due.
    const d = driver({ payment_frequency: "Weekly", payment_day: 5 });
    const next = nextDueDate(d, new Date(2026, 3, 14))!;
    expect(next.getDate()).toBe(17);
  });
});

describe("paymentStatus", () => {
  it("returns 'none' when no schedule", () => {
    expect(paymentStatus(driver(), 0, new Date()).tone).toBe("none");
  });

  it("paid: covered when a payment lands in the current period (no amount set)", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 5 });
    const now = new Date(2026, 3, 15, 10, 0);
    const status = paymentStatus(d, 100, now);
    expect(status.tone).toBe("paid");
  });

  it("paid: full amount paid when payment_amount is set", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 5, payment_amount: 1000 });
    const now = new Date(2026, 3, 15, 10, 0);
    const status = paymentStatus(d, 1000, now);
    expect(status.tone).toBe("paid");
    expect(status.outstanding).toBe(0);
  });

  it("paid: 'Next due' label points to the FOLLOWING period, not the one just paid", () => {
    // Weekly, payment_day=2 (Tue). asOf = Fri Apr 24 \u2192 current period due is
    // Tue Apr 21 (past). Driver has paid, so "Next due" must be Tue Apr 28.
    const d = driver({ payment_frequency: "Weekly", payment_day: 2, payment_amount: 500 });
    const now = new Date(2026, 3, 24, 9, 0);
    const status = paymentStatus(d, 500, now);
    expect(status.tone).toBe("paid");
    expect(status.detail).toContain("28 Apr");
    expect(status.detail).not.toContain("21 Apr");
  });

  it("partial: some paid but less than expected \u2192 'partial' tone with outstanding", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 5, payment_amount: 1000 });
    const now = new Date(2026, 3, 15, 10, 0);
    const status = paymentStatus(d, 400, now);
    expect(status.tone).toBe("partial");
    expect(status.outstanding).toBe(600);
    expect(status.expectedAmount).toBe(1000);
    expect(status.paidInPeriod).toBe(400);
    expect(status.label).toMatch(/Owes/);
  });

  it("upcoming: due later this period with no payment yet", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 5 });
    const now = new Date(2026, 3, 14, 10, 0);
    const status = paymentStatus(d, 0, now);
    expect(status.tone).toBe("upcoming");
  });

  it("due-soon: within 24h of the due date and not yet paid", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 5 });
    // dueAt = Fri Apr 17 12:00; Thu 15:00 is 21h before → due-soon.
    const now = new Date(2026, 3, 16, 15, 0);
    const status = paymentStatus(d, 0, now);
    expect(status.tone).toBe("due-soon");
  });

  it("overdue: past the grace window with no payment this period", () => {
    const d = driver({ payment_frequency: "Weekly", payment_day: 5, grace_hours: 12 });
    const now = new Date(2026, 3, 18, 13, 0);
    const status = paymentStatus(d, 0, now);
    expect(status.tone).toBe("overdue");
  });
});

describe("paidInCurrentPeriod / paidInCurrentPeriodByDriver", () => {
  const d1 = driver({ id: "d1", payment_frequency: "Weekly", payment_day: 5 });
  const d2 = driver({ id: "d2", payment_frequency: "Weekly", payment_day: 5 });
  const now = new Date(2026, 3, 15); // Wed of the week starting Mon Apr 13.

  const txs = [
    // Two payments for d1 in the current period (Mon Apr 13+).
    { type: "Income", category: "Rental Payment", driver_id: "d1", tx_date: "2026-04-14", amount: 300 },
    { type: "Income", category: "Rental Payment", driver_id: "d1", tx_date: "2026-04-15", amount: 200 },
    // Payment in previous week \u2014 should be ignored.
    { type: "Income", category: "Rental Payment", driver_id: "d1", tx_date: "2026-04-10", amount: 500 },
    // Not a rental-payment income \u2014 ignored.
    { type: "Expense", category: "Rental Payment", driver_id: "d1", tx_date: "2026-04-14", amount: 100 },
    { type: "Income", category: "Deposit", driver_id: "d1", tx_date: "2026-04-14", amount: 100 },
    // Another driver.
    { type: "Income", category: "Rental Payment", driver_id: "d2", tx_date: "2026-04-14", amount: 700 },
  ];

  it("sums in-period rental payments for a single driver", () => {
    expect(paidInCurrentPeriod(d1, txs, now)).toBe(500);
    expect(paidInCurrentPeriod(d2, txs, now)).toBe(700);
  });

  it("bulk variant returns one entry per driver", () => {
    const map = paidInCurrentPeriodByDriver([d1, d2], txs, now);
    expect(map.get("d1")).toBe(500);
    expect(map.get("d2")).toBe(700);
  });
});

describe("formatDueRelative", () => {
  it("labels today, future, and past", () => {
    const base = new Date(2026, 3, 10);
    expect(formatDueRelative(new Date(2026, 3, 10), base)).toBe("due today");
    expect(formatDueRelative(new Date(2026, 3, 11), base)).toBe("due tomorrow");
    expect(formatDueRelative(new Date(2026, 3, 13), base)).toBe("due in 3 days");
    expect(formatDueRelative(new Date(2026, 3, 9), base)).toBe("1 day overdue");
    expect(formatDueRelative(new Date(2026, 3, 7), base)).toBe("3 days overdue");
  });
});
