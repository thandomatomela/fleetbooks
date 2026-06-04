import { describe, expect, it } from "vitest";

import type {
  DriverRow,
  MaintenanceRow,
  TransactionRow,
  TxType,
  VehicleIssueRow,
  VehicleRow,
} from "@/types/database";

import {
  dateInWindow,
  driverEarnings,
  driverIssueStats,
  monthlyVehicleIncome,
  subcategoryCounts,
  topN,
  vehicleEarnings,
  vehicleIssueStats,
} from "./aggregation";

const NOW = new Date(2026, 3, 15); // 15 April 2026 (month is 0-indexed in Date)

function tx(overrides: Partial<TransactionRow> & { type: TxType; amount: number }): TransactionRow {
  return {
    id: Math.random().toString(),
    code: "T000",
    tx_date: "2026-04-10",
    category: "Rental Payment",
    account_id: "a1",
    vehicle_id: null,
    driver_id: null,
    note: null,
    created_at: "2026-04-10T00:00:00Z",
    updated_at: "2026-04-10T00:00:00Z",
    ...overrides,
  } as TransactionRow;
}

function vehicle(overrides: Partial<VehicleRow> & { id: string; code: string }): VehicleRow {
  return {
    type: "Car", make: "Toyota", model: "Corolla", registration: "ABC123",
    odometer_km: 0, next_service_km: 10000, status: "Available",
    assigned_driver_id: null, weekly_target: 0, workshop_since: null,
    insurance_due: null, license_due: null,
    notes: null, created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  } as VehicleRow;
}

function driver(overrides: Partial<DriverRow> & { id: string; code: string; full_name: string }): DriverRow {
  return {
    phone: null, email: null, status: "Active",
    deposit_balance: 0, loan_balance: 0, join_date: "2026-01-01",
    rating: "Good", notes: null,
    created_at: "2026-01-01T00:00:00Z", updated_at: "2026-01-01T00:00:00Z",
    ...overrides,
  } as DriverRow;
}

function issue(overrides: Partial<VehicleIssueRow> & { id: string; vehicle_id: string }): VehicleIssueRow {
  return {
    code: "I001", title: "t", description: null,
    category: "Mechanical", subcategory: null, priority: "Medium", status: "Open",
    reported_date: "2026-04-01", due_date: null, resolved_date: null, resolution_note: null,
    linked_maintenance_id: null, linked_transaction_id: null,
    created_at: "2026-04-01T00:00:00Z", updated_at: "2026-04-01T00:00:00Z",
    ...overrides,
  } as VehicleIssueRow;
}

describe("dateInWindow", () => {
  it("this-month matches only current month", () => {
    expect(dateInWindow("2026-04-01", "this-month", NOW)).toBe(true);
    expect(dateInWindow("2026-03-31", "this-month", NOW)).toBe(false);
  });
  it("last-month crosses year boundary", () => {
    const jan = new Date(2026, 0, 10);
    expect(dateInWindow("2025-12-15", "last-month", jan)).toBe(true);
    expect(dateInWindow("2026-01-01", "last-month", jan)).toBe(false);
  });
  it("ytd keeps current calendar year", () => {
    expect(dateInWindow("2026-01-01", "ytd", NOW)).toBe(true);
    expect(dateInWindow("2025-12-31", "ytd", NOW)).toBe(false);
  });
  it("all-time accepts anything", () => {
    expect(dateInWindow("2020-01-01", "all-time", NOW)).toBe(true);
  });
});

describe("vehicleEarnings", () => {
  it("sums income/expense per vehicle and excludes reconciliation + out-of-window rows", () => {
    const v1 = vehicle({ id: "v1", code: "V001" });
    const rows = vehicleEarnings(
      [
        tx({ type: "Income", amount: 500, vehicle_id: "v1" }),
        tx({ type: "Expense", amount: 100, vehicle_id: "v1", category: "Fuel" }),
        tx({ type: "Income", amount: 9999, vehicle_id: "v1", category: "Reconciliation" }),
        tx({ type: "Income", amount: 50, vehicle_id: "v1", tx_date: "2026-03-10" }),
      ],
      [v1],
      "this-month",
      NOW,
    );
    expect(rows[0]).toMatchObject({ income: 500, expenses: 100, net: 400 });
  });
});

describe("driverEarnings", () => {
  it("buckets by driver_id only", () => {
    const d1 = driver({ id: "d1", code: "D001", full_name: "A" });
    const rows = driverEarnings(
      [
        tx({ type: "Income", amount: 200, driver_id: "d1" }),
        tx({ type: "Income", amount: 50, driver_id: null }),
      ],
      [d1], "all-time", NOW,
    );
    expect(rows[0]?.income).toBe(200);
  });
});

describe("vehicleIssueStats", () => {
  it("counts open/resolved and sums linked maintenance + expense costs", () => {
    const v = vehicle({ id: "v1", code: "V001" });
    const m: MaintenanceRow = { id: "m1", code: "M1", vehicle_id: "v1", service_date: "2026-04-02",
      type: "Repair", cost: 300, provider: null, odometer_km: 0, next_service_km: 0,
      status: "Completed", notes: null, created_at: "", updated_at: "" } as MaintenanceRow;
    const t = tx({ id: "t1", type: "Expense", amount: 150, vehicle_id: "v1", category: "Parts" });
    const stats = vehicleIssueStats(
      [
        issue({ id: "i1", vehicle_id: "v1", status: "Open" }),
        issue({ id: "i2", vehicle_id: "v1", status: "Resolved",
          reported_date: "2026-04-01", resolved_date: "2026-04-05",
          linked_maintenance_id: "m1", linked_transaction_id: "t1" }),
      ],
      [v], [m], [t],
    );
    expect(stats[0]).toMatchObject({ total: 2, open: 1, resolved: 1, cost: 450, avgResolutionDays: 4 });
  });
});

describe("driverIssueStats", () => {
  it("attributes by the stored snapshot, not the current vehicle assignment", () => {
    const d1 = driver({ id: "d1", code: "D001", full_name: "Alice" });
    const d2 = driver({ id: "d2", code: "D002", full_name: "Bob" });
    // Vehicle currently assigned to Bob, but the issue snapshot says Alice.
    const v1 = vehicle({ id: "v1", code: "V001", assigned_driver_id: "d2" });
    const rows = driverIssueStats(
      [issue({ id: "i1", vehicle_id: "v1", reported_by_driver_id: "d1" })],
      [v1],
      [d1, d2],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ driver_id: "d1", total: 1, vehiclesDriven: 1 });
  });

  it("rolls up counts per driver and tracks distinct vehicles", () => {
    const d1 = driver({ id: "d1", code: "D001", full_name: "Alice" });
    const v1 = vehicle({ id: "v1", code: "V001" });
    const v2 = vehicle({ id: "v2", code: "V002" });
    const rows = driverIssueStats(
      [
        issue({ id: "i1", vehicle_id: "v1", status: "Open", reported_by_driver_id: "d1" }),
        issue({ id: "i2", vehicle_id: "v1", status: "Resolved", reported_by_driver_id: "d1" }),
        issue({ id: "i3", vehicle_id: "v2", status: "In Progress", reported_by_driver_id: "d1" }),
      ],
      [v1, v2],
      [d1],
    );
    expect(rows[0]).toMatchObject({ total: 3, open: 2, resolved: 1, vehiclesDriven: 2 });
  });

  it("falls back to the vehicle's current driver only when the snapshot is null", () => {
    const d1 = driver({ id: "d1", code: "D001", full_name: "Alice" });
    const v1 = vehicle({ id: "v1", code: "V001", assigned_driver_id: "d1" });
    const rows = driverIssueStats(
      [issue({ id: "i1", vehicle_id: "v1", reported_by_driver_id: null })],
      [v1],
      [d1],
    );
    expect(rows[0]?.driver_id).toBe("d1");
  });

  it("drops issues with no snapshot and no current driver", () => {
    const v = vehicle({ id: "v1", code: "V001", assigned_driver_id: null });
    const rows = driverIssueStats(
      [issue({ id: "i1", vehicle_id: "v1", reported_by_driver_id: null })],
      [v],
      [],
    );
    expect(rows).toEqual([]);
  });
});

describe("subcategoryCounts", () => {
  it("groups by subcategory with Unspecified bucket, sorted desc", () => {
    const out = subcategoryCounts([
      issue({ id: "1", vehicle_id: "v", subcategory: "Engine" }),
      issue({ id: "2", vehicle_id: "v", subcategory: "Engine" }),
      issue({ id: "3", vehicle_id: "v", subcategory: null }),
    ]);
    expect(out).toEqual([{ subcategory: "Engine", count: 2 }, { subcategory: "Unspecified", count: 1 }]);
  });
});

describe("topN", () => {
  it("keeps only non-zero rows and sorts by score desc", () => {
    expect(topN([{ v: 0 }, { v: 3 }, { v: 1 }], 5, (r) => r.v)).toEqual([{ v: 3 }, { v: 1 }]);
  });
});

describe("monthlyVehicleIncome", () => {
  it("produces N points per vehicle with oldest month first and no expenses mixed in", () => {
    const v1 = vehicle({ id: "v1", code: "V001" });
    const rows = monthlyVehicleIncome(
      [
        tx({ type: "Income",  amount: 100, vehicle_id: "v1", tx_date: "2026-04-10" }),
        tx({ type: "Income",  amount:  50, vehicle_id: "v1", tx_date: "2026-04-20" }),
        tx({ type: "Expense", amount: 999, vehicle_id: "v1", tx_date: "2026-04-15" }),
        tx({ type: "Income",  amount: 200, vehicle_id: "v1", tx_date: "2026-02-05" }),
        tx({ type: "Income",  amount:   9, vehicle_id: "v1", tx_date: "2025-10-01" }), // outside 6-month window
      ],
      [v1], 6, NOW,
    );
    expect(rows).toHaveLength(1);
    const pts = rows[0]!.points;
    expect(pts).toHaveLength(6);
    expect(pts[0]?.month).toBe("2025-11"); // oldest first
    expect(pts.at(-1)?.month).toBe("2026-04");
    expect(pts.find((p) => p.month === "2026-04")?.income).toBe(150);
    expect(pts.find((p) => p.month === "2026-02")?.income).toBe(200);
    expect(rows[0]!.total).toBe(350);
  });

  it("excludes reconciliation and rows without a vehicle", () => {
    const v1 = vehicle({ id: "v1", code: "V001" });
    const rows = monthlyVehicleIncome(
      [
        tx({ type: "Income", amount: 777, vehicle_id: "v1", tx_date: "2026-04-10", category: "Reconciliation" }),
        tx({ type: "Income", amount: 555, vehicle_id: null,  tx_date: "2026-04-10" }),
      ],
      [v1], 6, NOW,
    );
    expect(rows[0]?.total).toBe(0);
  });
});

