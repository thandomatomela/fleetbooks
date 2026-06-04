import { describe, expect, it } from "vitest";

import type { DriverRow, TransactionRow, VehicleIssueRow, VehicleRow } from "@/types/database";

import { computeNotifications, lastRentalPaymentByDriver } from "./engine";

const NOW = new Date(2026, 3, 15, 12, 0); // Wed Apr 15, 2026, noon

function vehicle(overrides: Partial<VehicleRow> = {}): VehicleRow {
  return {
    id: "v1", code: "V001", type: "Car", use_type: "Rental",
    make: "Toyota", model: "Corolla", registration: "ABC 123 GP",
    odometer_km: 50_000, next_service_km: 60_000,
    status: "Available", assigned_driver_id: null,
    weekly_target: 0, workshop_since: null,
    insurance_due: null, license_due: null, notes: null,
    created_at: "2026-01-01T00:00:00Z", updated_at: "2026-04-01T00:00:00Z",
    ...overrides,
  };
}

function driver(overrides: Partial<DriverRow> = {}): DriverRow {
  return {
    id: "d1", code: "D001", full_name: "Driver One",
    phone: null, email: null, id_number: null,
    status: "Active", type: "Rental", employee_id: null,
    deposit_balance: 0, loan_balance: 0, join_date: "2026-01-05",
    rating: "Good",
    payment_frequency: null, payment_day: null, payment_amount: null, grace_hours: 12,
    notes: null, created_at: "2026-01-05T00:00:00Z", updated_at: "2026-01-05T00:00:00Z",
    ...overrides,
  };
}

function issue(overrides: Partial<VehicleIssueRow> = {}): VehicleIssueRow {
  return {
    id: "i1", code: "I001", vehicle_id: "v1", title: "Brake pads",
    description: null, category: "Mechanical", subcategory: null,
    priority: "Medium", status: "Open",
    reported_date: "2026-04-10", due_date: null, resolved_date: null,
    resolution_note: null, linked_maintenance_id: null, linked_transaction_id: null,
    reported_by_driver_id: null, cost_estimate: null,
    created_at: "2026-04-10T00:00:00Z", updated_at: "2026-04-10T00:00:00Z",
    ...overrides,
  };
}

function tx(overrides: Partial<TransactionRow> & { type: "Income" | "Expense"; amount: number }): TransactionRow {
  return {
    id: Math.random().toString(), code: "T000",
    tx_date: "2026-04-01", category: "Rental Payment",
    account_id: "a1", vehicle_id: null, driver_id: null, note: null,
    created_at: "", updated_at: "",
    ...overrides,
  } as TransactionRow;
}

describe("lastRentalPaymentByDriver", () => {
  it("takes only Income/Rental Payment rows and keeps the latest date per driver", () => {
    const map = lastRentalPaymentByDriver([
      tx({ type: "Income", amount: 100, driver_id: "d1", tx_date: "2026-04-01" }),
      tx({ type: "Income", amount: 100, driver_id: "d1", tx_date: "2026-04-08" }),
      tx({ type: "Income", amount: 100, driver_id: "d1", tx_date: "2026-03-20", category: "Deposit" }),
      tx({ type: "Expense", amount: 50, driver_id: "d1", tx_date: "2026-04-09" }),
      tx({ type: "Income", amount: 100, driver_id: "d2", tx_date: "2026-04-05" }),
    ]);
    expect(map.get("d1")).toBe("2026-04-08");
    expect(map.get("d2")).toBe("2026-04-05");
  });
});

describe("computeNotifications", () => {
  it("returns an empty list when everything is healthy", () => {
    const result = computeNotifications({
      vehicles: [vehicle({ odometer_km: 10_000, next_service_km: 60_000, license_due: "2027-01-01", insurance_due: "2027-01-01" })],
      drivers: [], issues: [], transactions: [], now: NOW,
    });
    expect(result).toEqual([]);
  });

  it("flags service overdue as critical and near-service as warning", () => {
    const result = computeNotifications({
      vehicles: [
        vehicle({ id: "v1", odometer_km: 61_000, next_service_km: 60_000 }),
        vehicle({ id: "v2", odometer_km: 59_700, next_service_km: 60_000 }),
      ],
      drivers: [], issues: [], transactions: [], now: NOW,
    });
    expect(result).toHaveLength(2);
    expect(result[0]?.severity).toBe("critical");
    expect(result[0]?.id).toBe("service_due:v1");
    expect(result[1]?.severity).toBe("warning");
    expect(result[1]?.id).toBe("service_due:v2");
  });

  it("flags license expiring vs expired with correct severity", () => {
    const result = computeNotifications({
      vehicles: [
        vehicle({ id: "v1", license_due: "2026-04-01" }),                // expired
        vehicle({ id: "v2", license_due: "2026-04-20" }),                // warn (in 5 days)
        vehicle({ id: "v3", license_due: "2026-09-01" }),                // fine
      ],
      drivers: [], issues: [], transactions: [], now: NOW,
    });
    const ids = result.map((n) => n.id);
    expect(ids).toContain("license_expiring:v1");
    expect(ids).toContain("license_expiring:v2");
    expect(ids).not.toContain("license_expiring:v3");
    expect(result.find((n) => n.entityId === "v1")!.severity).toBe("critical");
    expect(result.find((n) => n.entityId === "v2")!.severity).toBe("warning");
  });

  it("flags open critical issues and overdue open issues", () => {
    const result = computeNotifications({
      vehicles: [], drivers: [], transactions: [],
      issues: [
        issue({ id: "i1", priority: "Critical", status: "Open" }),
        issue({ id: "i2", priority: "Medium", status: "Open", due_date: "2026-04-10" }),
        issue({ id: "i3", priority: "Medium", status: "Resolved", due_date: "2026-04-01" }),
      ],
      now: NOW,
    });
    const ids = result.map((n) => n.id);
    expect(ids).toContain("issue_critical_open:i1");
    expect(ids).toContain("issue_overdue:i2");
    expect(ids).not.toContain("issue_overdue:i3"); // resolved is ignored
  });

  it("flags rental overdue but ignores salaried and inactive drivers", () => {
    const result = computeNotifications({
      vehicles: [], issues: [], transactions: [],
      drivers: [
        // Weekly on Monday, never paid, past 12h grace \u2192 overdue.
        driver({ id: "d1", payment_frequency: "Weekly", payment_day: 1 }),
        // Salaried \u2192 ignored.
        driver({ id: "d2", type: "Salaried", payment_frequency: "Weekly", payment_day: 1 }),
        // Inactive \u2192 ignored.
        driver({ id: "d3", status: "Suspended", payment_frequency: "Weekly", payment_day: 1 }),
        // No schedule \u2192 ignored.
        driver({ id: "d4" }),
      ],
      now: NOW,
    });
    const ids = result.map((n) => n.id);
    expect(ids).toEqual(["rental_overdue:d1"]);
  });

  it("sorts critical ahead of warning, with oldest trigger first within a tier", () => {
    const result = computeNotifications({
      vehicles: [
        vehicle({ id: "v1", license_due: "2026-04-20" }),  // warning, 2026-04-20
        vehicle({ id: "v2", license_due: "2026-04-01" }),  // critical, expired
        vehicle({ id: "v3", license_due: "2026-03-20" }),  // critical, expired, older
      ],
      drivers: [], issues: [], transactions: [], now: NOW,
    });
    expect(result.map((n) => n.id)).toEqual([
      "license_expiring:v3",
      "license_expiring:v2",
      "license_expiring:v1",
    ]);
  });
});
