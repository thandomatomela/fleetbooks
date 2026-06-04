// Pure helpers for rental-payment scheduling. Zero dependencies on
// React/Supabase so the logic is unit-testable in isolation.
//
// Semantics:
//   * Each billing period starts on Monday (Weekly), the Monday of the
//     join-date's week (Fortnightly, in 14-day blocks), or the 1st of the
//     calendar month (Monthly).
//   * Within each period, payment is due on `payment_day`:
//       - Weekly/Fortnightly: ISO weekday (1=Mon \u2026 7=Sun) relative to the
//         period's start Monday.
//       - Monthly: day-of-month, clamped to the last valid day of the month.
//   * The due time is 12:00 (noon) on the due day — the grace-hours clock
//     starts from noon, so a default 12h grace means a driver becomes
//     overdue at midnight at the end of the due day.
//   * A payment recorded anywhere in the current period covers it.
//   * `overdue` is true when no payment is recorded in the current period AND
//     `now` is past `dueDate + grace_hours`.
//   * `lastDueDate` returns the current period's due date \u2014 which may be in
//     the future (e.g. Tuesday with a Friday payment day).

import type { DriverRow, PayFrequency } from "@/types/database";

/** Midnight-local for the calendar day of `d`. */
function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Noon-local (12:00) for the calendar day of `d`. The grace-hours clock is
 * anchored here, so overdue ticks in from noon on the due day. */
function noonOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0, 0);
}

/** ISO-weekday (Mon=1 \u2026 Sun=7) for JS Date (getDay returns Sun=0). */
function isoWeekday(d: Date): number {
  const js = d.getDay();
  return js === 0 ? 7 : js;
}

/** Clamp `day` to the last valid day of the month `(year, monthIdx)`. */
function clampMonthDay(year: number, monthIdx: number, day: number): number {
  const lastDay = new Date(year, monthIdx + 1, 0).getDate();
  return Math.min(day, lastDay);
}

/** Most recent date with ISO-weekday == `weekday` that is <= `asOf`. */
function mostRecentWeekday(asOf: Date, weekday: number): Date {
  const anchor = startOfDay(asOf);
  const diff = (isoWeekday(anchor) - weekday + 7) % 7;
  anchor.setDate(anchor.getDate() - diff);
  return anchor;
}

/**
 * Midnight-local start of the current billing period:
 *   - Weekly: Monday of the current ISO week.
 *   - Fortnightly: Monday of the 14-day block anchored on `join_date`'s week.
 *   - Monthly: the 1st of `asOf`'s calendar month.
 * Returns `null` if the driver has no schedule configured.
 */
export function currentPeriodStart(driver: DriverRow, asOf: Date): Date | null {
  const freq = driver.payment_frequency;
  if (!freq) return null;

  if (freq === "Weekly") {
    return mostRecentWeekday(asOf, 1); // Monday
  }

  if (freq === "Fortnightly") {
    // Anchor on the Monday of the join-date's ISO week, then step in 14-day
    // blocks until we pass `asOf`, then step one block back.
    const anchor = mostRecentWeekday(new Date(driver.join_date), 1);
    const millisPerDay = 86_400_000;
    const diffDays = Math.floor((startOfDay(asOf).getTime() - anchor.getTime()) / millisPerDay);
    const periods = Math.floor(diffDays / 14);
    const start = new Date(anchor);
    start.setDate(start.getDate() + periods * 14);
    return start;
  }

  return new Date(asOf.getFullYear(), asOf.getMonth(), 1);
}

/**
 * The current period's due date. May be in the past or future relative to
 * `asOf` (e.g. Tuesday with a Friday payment day returns the upcoming Friday).
 * Returns `null` if the driver has no schedule configured.
 */
export function lastDueDate(driver: DriverRow, asOf: Date): Date | null {
  const freq = driver.payment_frequency;
  const day = driver.payment_day;
  if (!freq || day == null) return null;

  const start = currentPeriodStart(driver, asOf);
  if (!start) return null;

  if (freq === "Weekly" || freq === "Fortnightly") {
    // `day` is ISO weekday (1=Mon \u2026 7=Sun). Offset from the Monday start,
    // then anchor at 12:00 so the grace clock starts at noon.
    const due = new Date(start);
    due.setDate(due.getDate() + (day - 1));
    return noonOfDay(due);
  }

  // Monthly: clamp payment_day to the last valid day of this month.
  const y = start.getFullYear();
  const m = start.getMonth();
  return new Date(y, m, clampMonthDay(y, m, day), 12, 0, 0, 0);
}

export interface OverdueResult {
  /** Due date of the current period. May be in the future. */
  dueAt: Date;
  /** Whether the driver is overdue right now (past due + past grace window). */
  overdue: boolean;
  /** Hours past the due date. Negative if due date is in the future. */
  hoursOverdue: number;
  /** True if the full expected amount has been paid in the current period. */
  covered: boolean;
  /** True if a non-zero payment lands in the period but is short of the expected amount. */
  partial: boolean;
  /** Sum of rental payments recorded in the current period. */
  paidInPeriod: number;
  /** Expected rental amount for this period (driver.payment_amount), or null if not configured. */
  expectedAmount: number | null;
  /** max(expected - paid, 0), or null if expected is unknown. */
  outstanding: number | null;
}

/**
 * Computes overdue status. Pass the total rental-payment amount recorded in
 * the current billing period. Returns `null` if no schedule is configured.
 *
 * A driver is overdue when:
 *   1. No payment (or less than a full payment when `payment_amount` is set)
 *      has been recorded in the current billing period, AND
 *   2. `now` is past `dueAt + grace_hours`.
 *
 * "Partial" means >0 paid but less than the expected amount. A partial payment
 * does NOT count as overdue \u2014 it gets its own tone so the UI can distinguish
 * "hasn't paid anything" from "still owes a balance".
 */
export function computeOverdue(
  driver: DriverRow,
  paidInPeriod: number,
  now: Date,
): OverdueResult | null {
  const dueAt = lastDueDate(driver, now);
  const periodStart = currentPeriodStart(driver, now);
  if (!dueAt || !periodStart) return null;

  const hoursOverdue = (now.getTime() - dueAt.getTime()) / 3_600_000;
  const expectedAmount =
    driver.payment_amount != null && Number(driver.payment_amount) > 0
      ? Number(driver.payment_amount)
      : null;
  const paid = Math.max(0, Number(paidInPeriod) || 0);
  // When the expected amount is known, require the full amount to count as covered.
  // When it isn't set, any payment in the period counts (legacy behaviour).
  const covered = expectedAmount != null ? paid >= expectedAmount : paid > 0;
  const partial = !covered && paid > 0 && expectedAmount != null;
  const outstanding = expectedAmount != null ? Math.max(0, expectedAmount - paid) : null;
  const pastGrace = hoursOverdue > (driver.grace_hours ?? 12);
  return {
    dueAt,
    hoursOverdue,
    covered,
    partial,
    paidInPeriod: paid,
    expectedAmount,
    outstanding,
    overdue: !covered && !partial && pastGrace,
  };
}

/**
 * Sum of rental-payment income recorded in the driver's current billing
 * period. Pass the raw transaction list \u2014 this filters to Income /
 * "Rental Payment" / matching driver_id / tx_date on or after the period
 * start.
 */
export function paidInCurrentPeriod(
  driver: DriverRow,
  transactions: ReadonlyArray<{
    type: string;
    category: string;
    driver_id: string | null;
    tx_date: string;
    amount: number | string;
  }>,
  now: Date,
): number {
  const start = currentPeriodStart(driver, now);
  if (!start) return 0;
  let total = 0;
  for (const t of transactions) {
    if (t.type !== "Income" || t.category !== "Rental Payment") continue;
    if (t.driver_id !== driver.id) continue;
    const d = startOfDay(new Date(t.tx_date + "T00:00:00"));
    if (d.getTime() >= start.getTime()) total += Number(t.amount) || 0;
  }
  return total;
}

/** Bulk variant of `paidInCurrentPeriod` keyed by driver_id. */
export function paidInCurrentPeriodByDriver(
  drivers: ReadonlyArray<DriverRow>,
  transactions: ReadonlyArray<{
    type: string;
    category: string;
    driver_id: string | null;
    tx_date: string;
    amount: number | string;
  }>,
  now: Date,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const d of drivers) out.set(d.id, paidInCurrentPeriod(d, transactions, now));
  return out;
}

/** Advance `from` by exactly one billing period for the driver's frequency. */
function addOnePeriod(driver: DriverRow, from: Date): Date {
  const next = new Date(from);
  const freq = driver.payment_frequency;
  if (freq === "Weekly") next.setDate(next.getDate() + 7);
  else if (freq === "Fortnightly") next.setDate(next.getDate() + 14);
  else {
    const y = next.getFullYear();
    const m = next.getMonth() + 1;
    next.setFullYear(y, m, clampMonthDay(y, m, driver.payment_day!));
  }
  return next;
}

/**
 * Next scheduled due date strictly AFTER `asOf`. Useful for UI countdowns.
 * If the current period's due date is still in the future, it *is* the next
 * due date; otherwise we step forward by one period.
 */
export function nextDueDate(driver: DriverRow, asOf: Date): Date | null {
  const freq = driver.payment_frequency;
  if (!freq) return null;
  const current = lastDueDate(driver, asOf);
  if (!current) return null;
  if (current.getTime() > asOf.getTime()) return current;
  return addOnePeriod(driver, current);
}

/** Pretty string for UI: "2 days overdue" / "due today" / "due in 3 days".
 * Both sides are normalised to start-of-day so a noon `dueAt` on the same
 * calendar day as `now` still reads as "due today". */
export function formatDueRelative(dueAt: Date, now: Date): string {
  const ms = startOfDay(dueAt).getTime() - startOfDay(now).getTime();
  const days = Math.round(ms / 86_400_000);
  if (days === 0) return "due today";
  if (days > 0) return days === 1 ? "due tomorrow" : `due in ${days} days`;
  const past = -days;
  return past === 1 ? "1 day overdue" : `${past} days overdue`;
}

export type PaymentStatusTone =
  | "paid"
  | "upcoming"
  | "due-soon"
  | "partial"
  | "overdue"
  | "none";

export interface PaymentStatus {
  tone: PaymentStatusTone;
  /** Short label for a badge / inline summary. */
  label: string;
  /** Longer explanation for a tooltip or secondary line. */
  detail: string;
  /** The period's due date, if any. */
  dueAt: Date | null;
  /** Outstanding balance for the period (expected - paid), or null if unknown. */
  outstanding: number | null;
  /** Expected amount for the period, or null if unknown. */
  expectedAmount: number | null;
  /** Sum of payments recorded in the period. */
  paidInPeriod: number;
}

function moneyShort(n: number): string {
  // Compact no-decimals ZAR for labels, e.g. "R 1 200".
  return `R ${Math.round(n).toLocaleString("en-ZA")}`;
}

/**
 * One-line payment status for the current billing period, combining
 * coverage + grace-window state into a single UI-friendly result.
 */
export function paymentStatus(
  driver: DriverRow,
  paidInPeriod: number,
  now: Date,
): PaymentStatus {
  const overdue = computeOverdue(driver, paidInPeriod, now);
  if (!overdue) {
    return {
      tone: "none",
      label: "No schedule",
      detail: "No payment schedule configured",
      dueAt: null,
      outstanding: null,
      expectedAmount: null,
      paidInPeriod: 0,
    };
  }
  const dueLabel = overdue.dueAt.toLocaleDateString("en-ZA", { weekday: "short", day: "2-digit", month: "short" });
  const base = {
    dueAt: overdue.dueAt,
    outstanding: overdue.outstanding,
    expectedAmount: overdue.expectedAmount,
    paidInPeriod: overdue.paidInPeriod,
  };
  if (overdue.covered) {
    // "Next due" must be the FOLLOWING period's due date \u2014 the current one
    // has already been paid, so quoting it as "next" would show a past date
    // for the rest of the period.
    const nextDue = addOnePeriod(driver, overdue.dueAt);
    const nextLabel = nextDue.toLocaleDateString("en-ZA", { weekday: "short", day: "2-digit", month: "short" });
    return { tone: "paid", label: "Paid this period", detail: `Next due ${nextLabel}`, ...base };
  }
  if (overdue.partial) {
    const owed = overdue.outstanding ?? 0;
    return {
      tone: "partial",
      label: `Owes ${moneyShort(owed)}`,
      detail:
        `${moneyShort(overdue.paidInPeriod)} of ${moneyShort(overdue.expectedAmount ?? 0)} paid \u00b7 ` +
        `${moneyShort(owed)} outstanding (due ${dueLabel})`,
      ...base,
    };
  }
  if (overdue.overdue) {
    const h = Math.round(overdue.hoursOverdue);
    const relative = h >= 48
      ? `${Math.floor(h / 24)} days past due`
      : `${h} hours past due`;
    const owedSuffix = overdue.expectedAmount != null
      ? ` \u00b7 ${moneyShort(overdue.expectedAmount)} outstanding`
      : "";
    return { tone: "overdue", label: "Overdue", detail: `${relative} (${dueLabel})${owedSuffix}`, ...base };
  }
  // Not covered, not yet overdue.
  const hoursToDue = -overdue.hoursOverdue;
  if (hoursToDue <= 24) {
    return { tone: "due-soon", label: `Due ${dueLabel}`, detail: `Within 24 hours`, ...base };
  }
  return { tone: "upcoming", label: `Due ${dueLabel}`, detail: formatDueRelative(overdue.dueAt, now), ...base };
}

export type { PayFrequency };
