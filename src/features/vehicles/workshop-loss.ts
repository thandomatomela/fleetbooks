// Pure helpers for the "money lost while a vehicle sits in workshop" metric.
//
// The DB trigger maintains `workshop_since` so this layer just has to:
//   * skip vehicles that aren't currently in Workshop,
//   * skip vehicles with no weekly_target configured,
//   * prorate the weekly target across the time-in-workshop window.
//
// The proration is done in fractional days (hours / 24) so a vehicle that
// has only been in the workshop for a few hours still shows a non-zero
// loss. The display layer can round however it likes.

import type { VehicleRow } from "@/types/database";

export interface WorkshopLoss {
  /** Daily slice of the weekly target (target / 7). */
  dailyTarget: number;
  /** Fractional days the vehicle has been in workshop. */
  daysInWorkshop: number;
  /** Whole days, for compact UI labels. */
  wholeDays: number;
  /** Accrued revenue loss = dailyTarget * daysInWorkshop. */
  accruedLoss: number;
  /** ISO timestamp from `workshop_since` (parsed). */
  since: Date;
}

/**
 * Returns the loss accrued so far for a single vehicle, or `null` if the
 * vehicle isn't currently in Workshop, has no `workshop_since` timestamp,
 * or has no weekly target set (or set to 0).
 */
export function workshopLoss(vehicle: VehicleRow, now: Date = new Date()): WorkshopLoss | null {
  if (vehicle.status !== "Workshop") return null;
  if (!vehicle.workshop_since) return null;
  const target = Number(vehicle.weekly_target ?? 0);
  if (!Number.isFinite(target) || target <= 0) return null;

  const since = new Date(vehicle.workshop_since);
  if (Number.isNaN(since.getTime())) return null;

  const ms = Math.max(0, now.getTime() - since.getTime());
  const daysInWorkshop = ms / 86_400_000;
  const dailyTarget = target / 7;
  const accruedLoss = dailyTarget * daysInWorkshop;

  return {
    dailyTarget,
    daysInWorkshop,
    wholeDays: Math.floor(daysInWorkshop),
    accruedLoss,
    since,
  };
}

/**
 * Sum of accrued losses across the fleet right now. Useful for a dashboard
 * tile. Vehicles that aren't in Workshop or have no target contribute 0.
 */
export function totalWorkshopLoss(
  vehicles: ReadonlyArray<VehicleRow>,
  now: Date = new Date(),
): number {
  let sum = 0;
  for (const v of vehicles) {
    const loss = workshopLoss(v, now);
    if (loss) sum += loss.accruedLoss;
  }
  return sum;
}
