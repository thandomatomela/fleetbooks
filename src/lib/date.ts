// Month-centric date helpers. All functions are pure and work with local time
// so calendar-day boundaries match what the user sees on screen.

export interface MonthCursor {
  year: number;
  /** 1-12 (human month number). */
  month: number;
}

export function currentMonth(now: Date = new Date()): MonthCursor {
  return { year: now.getFullYear(), month: now.getMonth() + 1 };
}

export function startOfMonth({ year, month }: MonthCursor): Date {
  return new Date(year, month - 1, 1, 0, 0, 0, 0);
}

export function endOfMonth({ year, month }: MonthCursor): Date {
  return new Date(year, month, 0, 23, 59, 59, 999);
}

export function addMonths(cursor: MonthCursor, delta: number): MonthCursor {
  const d = new Date(cursor.year, cursor.month - 1 + delta, 1);
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

export function isSameMonth(a: MonthCursor, b: MonthCursor): boolean {
  return a.year === b.year && a.month === b.month;
}

export function monthKey({ year, month }: MonthCursor): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

const MONTH_LONG = new Intl.DateTimeFormat("en-ZA", { month: "long", year: "numeric" });
const MONTH_SHORT = new Intl.DateTimeFormat("en-ZA", { month: "short", year: "numeric" });

export function formatMonthLabel(cursor: MonthCursor, variant: "long" | "short" = "long"): string {
  const fmt = variant === "long" ? MONTH_LONG : MONTH_SHORT;
  return fmt.format(startOfMonth(cursor));
}

/** True if the transaction/service date falls inside the given month. */
export function dateInMonth(isoDate: string, cursor: MonthCursor): boolean {
  // ISO dates like `2026-04-15` are parsed as UTC; extract y/m lexically so we
  // don't get shifted across timezones.
  const [y, m] = isoDate.slice(0, 10).split("-").map(Number);
  return y === cursor.year && m === cursor.month;
}

/** Returns [1..daysInMonth] as ISO date strings (YYYY-MM-DD) for the cursor. */
export function daysInMonth(cursor: MonthCursor): string[] {
  const last = endOfMonth(cursor).getDate();
  return Array.from({ length: last }, (_, i) => {
    const d = i + 1;
    return `${cursor.year}-${String(cursor.month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  });
}

const CLOCK_FMT = new Intl.DateTimeFormat("en-ZA", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

const LONG_DATE_FMT = new Intl.DateTimeFormat("en-ZA", {
  weekday: "long",
  day: "2-digit",
  month: "long",
  year: "numeric",
});

export function formatClock(now: Date): string {
  return CLOCK_FMT.format(now);
}

export function formatLongDate(now: Date): string {
  return LONG_DATE_FMT.format(now);
}

/** Whole calendar days between today (local midnight) and the given ISO date.
 * Positive = in the future, negative = overdue, null = no date given. */
export function daysUntil(isoDate: string | null | undefined): number | null {
  if (!isoDate) return null;
  const [y, m, d] = isoDate.slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return null;
  const target = new Date(y, m - 1, d).getTime();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((target - today.getTime()) / msPerDay);
}
