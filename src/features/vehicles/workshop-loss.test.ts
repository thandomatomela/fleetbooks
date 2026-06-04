import { describe, expect, it } from "vitest";

import type { VehicleRow } from "@/types/database";

import { totalWorkshopLoss, workshopLoss } from "./workshop-loss";

function vehicle(overrides: Partial<VehicleRow> = {}): VehicleRow {
  return {
    id: "v1",
    code: "V001",
    type: "Car",
    use_type: "Rental",
    make: "Toyota",
    model: "Corolla",
    registration: "ABC 123 GP",
    odometer_km: 50_000,
    next_service_km: 60_000,
    status: "Available",
    assigned_driver_id: null,
    weekly_target: 0,
    workshop_since: null,
    insurance_due: null,
    license_due: null,
    notes: null,
    created_at: "2026-01-01T00:00:00Z",
    updated_at: "2026-04-01T00:00:00Z",
    ...overrides,
  };
}

describe("workshopLoss", () => {
  const now = new Date("2026-04-26T12:00:00Z");

  it("returns null for a vehicle that isn't in Workshop", () => {
    const v = vehicle({ status: "Available", weekly_target: 1400, workshop_since: "2026-04-20T00:00:00Z" });
    expect(workshopLoss(v, now)).toBeNull();
  });

  it("returns null when workshop_since is missing", () => {
    const v = vehicle({ status: "Workshop", weekly_target: 1400, workshop_since: null });
    expect(workshopLoss(v, now)).toBeNull();
  });

  it("returns null when weekly_target is 0 or negative", () => {
    const v = vehicle({ status: "Workshop", weekly_target: 0, workshop_since: "2026-04-20T00:00:00Z" });
    expect(workshopLoss(v, now)).toBeNull();
  });

  it("computes daily target as weekly / 7 and accrues by elapsed time", () => {
    // 6 full days at R 1400/wk \u2192 daily R 200, accrued R 1200.
    const v = vehicle({
      status: "Workshop",
      weekly_target: 1400,
      workshop_since: "2026-04-20T12:00:00Z",
    });
    const result = workshopLoss(v, now)!;
    expect(result.dailyTarget).toBe(200);
    expect(result.daysInWorkshop).toBe(6);
    expect(result.wholeDays).toBe(6);
    expect(result.accruedLoss).toBe(1200);
  });

  it("handles fractional days (hours)", () => {
    // 12 hours = 0.5 days at R 700/wk \u2192 daily R 100, accrued R 50.
    const v = vehicle({
      status: "Workshop",
      weekly_target: 700,
      workshop_since: "2026-04-26T00:00:00Z",
    });
    const result = workshopLoss(v, now)!;
    expect(result.daysInWorkshop).toBeCloseTo(0.5, 5);
    expect(result.wholeDays).toBe(0);
    expect(result.accruedLoss).toBeCloseTo(50, 5);
  });

  it("clamps to zero when workshop_since is in the future", () => {
    const v = vehicle({
      status: "Workshop",
      weekly_target: 1400,
      workshop_since: "2026-05-01T00:00:00Z",
    });
    const result = workshopLoss(v, now)!;
    expect(result.daysInWorkshop).toBe(0);
    expect(result.accruedLoss).toBe(0);
  });
});

describe("totalWorkshopLoss", () => {
  const now = new Date("2026-04-26T12:00:00Z");

  it("sums accrued losses across the fleet, ignoring non-workshop and no-target", () => {
    const vehicles: VehicleRow[] = [
      vehicle({ id: "v1", status: "Workshop", weekly_target: 1400, workshop_since: "2026-04-20T12:00:00Z" }),
      vehicle({ id: "v2", status: "Workshop", weekly_target: 700, workshop_since: "2026-04-23T12:00:00Z" }),
      vehicle({ id: "v3", status: "Available", weekly_target: 1400, workshop_since: null }),
      vehicle({ id: "v4", status: "Workshop", weekly_target: 0, workshop_since: "2026-04-20T12:00:00Z" }),
    ];
    // v1: 6d * 200 = 1200, v2: 3d * 100 = 300 \u2192 1500.
    expect(totalWorkshopLoss(vehicles, now)).toBe(1500);
  });

  it("returns 0 when no vehicles are in workshop with a target", () => {
    expect(totalWorkshopLoss([vehicle({ status: "Available" })], now)).toBe(0);
  });
});
