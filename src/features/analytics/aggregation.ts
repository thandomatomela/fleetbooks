// Pure aggregation helpers for the Analytics page. Keeping the math in one
// place (and out of React) means the same totals can be exercised by unit
// tests and reused by different views without accidental drift.

import type {
  DriverRow,
  MaintenanceRow,
  TransactionRow,
  VehicleIssueRow,
  VehicleRow,
  VehicleType,
} from "@/types/database";
import { isOperationalTransaction } from "@/features/transactions/categories";

export type AnalyticsWindow = "this-month" | "last-month" | "ytd" | "all-time";

export const WINDOW_LABELS: Record<AnalyticsWindow, string> = {
  "this-month": "This month",
  "last-month": "Last month",
  ytd: "Year to date",
  "all-time": "All time",
};

/** True if `isoDate` falls inside the selected analytics window (inclusive). */
export function dateInWindow(
  isoDate: string,
  window: AnalyticsWindow,
  now: Date = new Date(),
): boolean {
  const [y, m] = isoDate.slice(0, 10).split("-").map(Number);
  if (!y || !m) return false;
  const cy = now.getFullYear();
  const cm = now.getMonth() + 1;
  if (window === "all-time") return true;
  if (window === "ytd") return y === cy;
  if (window === "this-month") return y === cy && m === cm;
  // last-month: previous calendar month, crossing year boundary if needed
  const lm = cm === 1 ? 12 : cm - 1;
  const ly = cm === 1 ? cy - 1 : cy;
  return y === ly && m === lm;
}

export interface VehicleEarningRow {
  vehicle_id: string;
  vehicle_code: string;
  vehicle_name: string;
  registration: string;
  type: VehicleType;
  income: number;
  expenses: number;
  net: number;
}

export function vehicleEarnings(
  transactions: TransactionRow[],
  vehicles: VehicleRow[],
  window: AnalyticsWindow,
  now: Date = new Date(),
): VehicleEarningRow[] {
  const byVehicle = new Map<string, VehicleEarningRow>();
  for (const v of vehicles) {
    byVehicle.set(v.id, {
      vehicle_id: v.id,
      vehicle_code: v.code,
      vehicle_name: `${v.make} ${v.model}`,
      registration: v.registration,
      type: v.type,
      income: 0,
      expenses: 0,
      net: 0,
    });
  }
  for (const t of transactions) {
    if (!t.vehicle_id) continue;
    if (!isOperationalTransaction(t)) continue;
    if (!dateInWindow(t.tx_date, window, now)) continue;
    const row = byVehicle.get(t.vehicle_id);
    if (!row) continue;
    if (t.type === "Income") row.income += Number(t.amount);
    else row.expenses += Number(t.amount);
    row.net = row.income - row.expenses;
  }
  return Array.from(byVehicle.values());
}

export interface DriverEarningRow {
  driver_id: string;
  driver_code: string;
  driver_name: string;
  income: number;
  expenses: number;
  net: number;
}

export function driverEarnings(
  transactions: TransactionRow[],
  drivers: DriverRow[],
  window: AnalyticsWindow,
  now: Date = new Date(),
): DriverEarningRow[] {
  const byDriver = new Map<string, DriverEarningRow>();
  for (const d of drivers) {
    byDriver.set(d.id, {
      driver_id: d.id,
      driver_code: d.code,
      driver_name: d.full_name,
      income: 0,
      expenses: 0,
      net: 0,
    });
  }
  for (const t of transactions) {
    if (!t.driver_id) continue;
    if (!isOperationalTransaction(t)) continue;
    if (!dateInWindow(t.tx_date, window, now)) continue;
    const row = byDriver.get(t.driver_id);
    if (!row) continue;
    if (t.type === "Income") row.income += Number(t.amount);
    else row.expenses += Number(t.amount);
    row.net = row.income - row.expenses;
  }
  return Array.from(byDriver.values());
}

export interface VehicleIssueStats {
  vehicle_id: string;
  vehicle_code: string;
  vehicle_name: string;
  registration: string;
  type: VehicleType;
  total: number;
  open: number;
  resolved: number;
  cost: number;
  avgResolutionDays: number | null;
}

/** Days between two ISO dates (end − start). Null if either is missing. */
function daysBetween(startIso: string | null, endIso: string | null): number | null {
  if (!startIso || !endIso) return null;
  const [sy, sm, sd] = startIso.slice(0, 10).split("-").map(Number);
  const [ey, em, ed] = endIso.slice(0, 10).split("-").map(Number);
  if (!sy || !sm || !sd || !ey || !em || !ed) return null;
  const start = new Date(sy, sm - 1, sd).getTime();
  const end = new Date(ey, em - 1, ed).getTime();
  return Math.max(0, Math.round((end - start) / 86_400_000));
}

export function vehicleIssueStats(
  issues: VehicleIssueRow[],
  vehicles: VehicleRow[],
  maintenance: MaintenanceRow[],
  transactions: TransactionRow[],
): VehicleIssueStats[] {
  const maintById = new Map(maintenance.map((m) => [m.id, m]));
  const txById = new Map(transactions.map((t) => [t.id, t]));

  const byVehicle = new Map<string, VehicleIssueStats & { _resSum: number; _resCount: number }>();
  for (const v of vehicles) {
    byVehicle.set(v.id, {
      vehicle_id: v.id,
      vehicle_code: v.code,
      vehicle_name: `${v.make} ${v.model}`,
      registration: v.registration,
      type: v.type,
      total: 0,
      open: 0,
      resolved: 0,
      cost: 0,
      avgResolutionDays: null,
      _resSum: 0,
      _resCount: 0,
    });
  }
  for (const i of issues) {
    const row = byVehicle.get(i.vehicle_id);
    if (!row) continue;
    row.total += 1;
    if (i.status === "Open" || i.status === "In Progress") row.open += 1;
    if (i.status === "Resolved") row.resolved += 1;

    // Cost = linked maintenance cost + linked expense transaction amount.
    // Only expense-side transactions count toward issue cost (an income
    // linked by accident shouldn't reduce the figure).
    const m = i.linked_maintenance_id ? maintById.get(i.linked_maintenance_id) : null;
    const t = i.linked_transaction_id ? txById.get(i.linked_transaction_id) : null;
    if (m) row.cost += Number(m.cost);
    if (t && t.type === "Expense") row.cost += Number(t.amount);

    const dd = daysBetween(i.reported_date, i.resolved_date);
    if (dd !== null) {
      row._resSum += dd;
      row._resCount += 1;
    }
  }
  return Array.from(byVehicle.values()).map((r) => ({
    vehicle_id: r.vehicle_id,
    vehicle_code: r.vehicle_code,
    vehicle_name: r.vehicle_name,
    registration: r.registration,
    type: r.type,
    total: r.total,
    open: r.open,
    resolved: r.resolved,
    cost: r.cost,
    avgResolutionDays: r._resCount > 0 ? r._resSum / r._resCount : null,
  }));
}

export interface DriverIssueStats {
  driver_id: string;
  driver_code: string;
  driver_name: string;
  total: number;
  open: number;
  resolved: number;
  vehiclesDriven: number;
}

/**
 * Rolls issues up by the driver that was attributed at report time. Reads
 * the stored `reported_by_driver_id` snapshot so history stays stable after
 * a vehicle is reassigned. Falls back to the vehicle's current driver only
 * for rows where the snapshot is missing (pre-migration data that could
 * not be backfilled because the vehicle had no assignment at that point).
 */
export function driverIssueStats(
  issues: VehicleIssueRow[],
  vehicles: VehicleRow[],
  drivers: DriverRow[],
): DriverIssueStats[] {
  const driverById = new Map(drivers.map((d) => [d.id, d]));
  const vehicleById = new Map(vehicles.map((v) => [v.id, v]));

  interface Bucket extends DriverIssueStats {
    _vehicles: Set<string>;
  }
  const byDriver = new Map<string, Bucket>();

  for (const i of issues) {
    const driverId =
      i.reported_by_driver_id ?? vehicleById.get(i.vehicle_id)?.assigned_driver_id ?? null;
    if (!driverId) continue;
    const d = driverById.get(driverId);
    if (!d) continue;

    let b = byDriver.get(driverId);
    if (!b) {
      b = {
        driver_id: driverId,
        driver_code: d.code,
        driver_name: d.full_name,
        total: 0,
        open: 0,
        resolved: 0,
        vehiclesDriven: 0,
        _vehicles: new Set(),
      };
      byDriver.set(driverId, b);
    }
    b.total += 1;
    if (i.status === "Open" || i.status === "In Progress") b.open += 1;
    if (i.status === "Resolved") b.resolved += 1;
    b._vehicles.add(i.vehicle_id);
  }

  return Array.from(byDriver.values()).map((b) => ({
    driver_id: b.driver_id,
    driver_code: b.driver_code,
    driver_name: b.driver_name,
    total: b.total,
    open: b.open,
    resolved: b.resolved,
    vehiclesDriven: b._vehicles.size,
  }));
}

export interface SubcategoryCount {
  subcategory: string;
  count: number;
}

/** Counts of issues grouped by subcategory. Missing subcategory is bucketed
 * as `"Unspecified"`. Optionally scoped to a single vehicle. */
export function subcategoryCounts(
  issues: VehicleIssueRow[],
  vehicleId?: string,
): SubcategoryCount[] {
  const byKey = new Map<string, number>();
  for (const i of issues) {
    if (vehicleId && i.vehicle_id !== vehicleId) continue;
    const key = (i.subcategory?.trim() || "Unspecified");
    byKey.set(key, (byKey.get(key) ?? 0) + 1);
  }
  return Array.from(byKey.entries())
    .map(([subcategory, count]) => ({ subcategory, count }))
    .sort((a, b) => b.count - a.count);
}

/** Top-N helper that keeps only rows with non-zero activity. */
export function topN<T>(rows: T[], n: number, score: (r: T) => number): T[] {
  return rows
    .filter((r) => score(r) !== 0)
    .sort((a, b) => score(b) - score(a))
    .slice(0, n);
}

export interface VehicleTrendPoint {
  /** Month anchor in "YYYY-MM" form. */
  month: string;
  /** Short human label like "Nov 25" / "Apr 26". */
  label: string;
  income: number;
}

export interface VehicleTrend {
  vehicle_id: string;
  vehicle_code: string;
  registration: string;
  vehicle_name: string;
  type: VehicleType;
  total: number;
  points: VehicleTrendPoint[];
}

const MONTH_ABBREV = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Builds an inclusive N-month window ending at `now`, oldest first.
 *  e.g. for now=April 2026 & n=6 → Nov-25 … Apr-26. */
function monthWindow(n: number, now: Date): { year: number; month: number; key: string; label: string }[] {
  const out: { year: number; month: number; key: string; label: string }[] = [];
  let y = now.getFullYear();
  let m = now.getMonth() + 1; // 1..12
  for (let i = 0; i < n; i++) {
    out.push({
      year: y,
      month: m,
      key: `${y}-${String(m).padStart(2, "0")}`,
      label: `${MONTH_ABBREV[m - 1]} ${String(y).slice(2)}`,
    });
    m -= 1;
    if (m === 0) { m = 12; y -= 1; }
  }
  return out.reverse();
}

/** Monthly income per vehicle over the last `months` calendar months,
 *  excluding reconciliation. Oldest month first on each series. */
export function monthlyVehicleIncome(
  transactions: TransactionRow[],
  vehicles: VehicleRow[],
  months: number = 6,
  now: Date = new Date(),
): VehicleTrend[] {
  const win = monthWindow(months, now);
  const keyIndex = new Map(win.map((w, i) => [w.key, i]));

  const out: VehicleTrend[] = vehicles.map((v) => ({
    vehicle_id: v.id,
    vehicle_code: v.code,
    registration: v.registration,
    vehicle_name: `${v.make} ${v.model}`,
    type: v.type,
    total: 0,
    points: win.map((w) => ({ month: w.key, label: w.label, income: 0 })),
  }));
  const byId = new Map(out.map((r) => [r.vehicle_id, r]));

  for (const t of transactions) {
    if (!t.vehicle_id) continue;
    if (t.type !== "Income") continue;
    if (!isOperationalTransaction(t)) continue;
    const key = t.tx_date.slice(0, 7);
    const idx = keyIndex.get(key);
    if (idx === undefined) continue;
    const row = byId.get(t.vehicle_id);
    if (!row) continue;
    const pt = row.points[idx];
    if (!pt) continue;
    pt.income += Number(t.amount);
    row.total += Number(t.amount);
  }
  return out;
}


