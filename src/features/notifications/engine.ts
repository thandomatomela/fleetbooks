// Pure notification aggregator. Consumes plain rows and returns a ranked
// alert list. Kept free of React/Supabase so the logic is unit-testable
// and can be reused anywhere (dashboard widget, bell dropdown, full page).
//
// Severity ranking (critical > warning > info) is used for sorting. Within
// a tier we sort by `timestamp` ascending \u2014 oldest issues surface first.

import type {
  DriverRow,
  TransactionRow,
  VehicleIssueRow,
  VehicleRow,
} from "@/types/database";
import { computeOverdue, paidInCurrentPeriodByDriver } from "@/features/drivers/payment-logic";

export type NotificationSeverity = "info" | "warning" | "critical";

export type NotificationKind =
  | "service_due"
  | "license_expiring"
  | "insurance_expiring"
  | "issue_critical_open"
  | "issue_overdue"
  | "rental_overdue"
  | "rental_partial";

export interface Notification {
  id: string;
  kind: NotificationKind;
  severity: NotificationSeverity;
  title: string;
  description: string;
  entityType: "vehicle" | "driver" | "issue";
  entityId: string;
  href: string;
  /** ISO timestamp used for tie-break sorting. Older-first within a tier. */
  timestamp: string;
}

export interface ComputeNotificationsInput {
  vehicles: VehicleRow[];
  drivers: DriverRow[];
  issues: VehicleIssueRow[];
  transactions: TransactionRow[];
  now?: Date;
  serviceThresholdKm?: number;
  licenseWarnDays?: number;
  insuranceWarnDays?: number;
}

const DEFAULT_SERVICE_THRESHOLD_KM = 500;
const DEFAULT_LICENSE_WARN_DAYS = 30;
const DEFAULT_INSURANCE_WARN_DAYS = 30;

/** Map of driver_id \u2192 ISO date of the most recent rental-payment transaction. */
export function lastRentalPaymentByDriver(transactions: TransactionRow[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of transactions) {
    if (t.type !== "Income" || t.category !== "Rental Payment" || !t.driver_id) continue;
    const prev = out.get(t.driver_id);
    if (!prev || t.tx_date > prev) out.set(t.driver_id, t.tx_date);
  }
  return out;
}

function daysBetween(aISO: string, b: Date): number {
  const a = new Date(aISO + "T00:00:00").getTime();
  const bMid = new Date(b.getFullYear(), b.getMonth(), b.getDate()).getTime();
  return Math.round((a - bMid) / 86_400_000);
}

function vehicleLabel(v: VehicleRow): string {
  return `${v.make} ${v.model} (${v.registration})`;
}

export function computeNotifications(input: ComputeNotificationsInput): Notification[] {
  const now = input.now ?? new Date();
  const serviceThreshold = input.serviceThresholdKm ?? DEFAULT_SERVICE_THRESHOLD_KM;
  const licenseWarn = input.licenseWarnDays ?? DEFAULT_LICENSE_WARN_DAYS;
  const insuranceWarn = input.insuranceWarnDays ?? DEFAULT_INSURANCE_WARN_DAYS;
  const out: Notification[] = [];

  // --- vehicles: service / license / insurance ---
  for (const v of input.vehicles) {
    if (v.status === "Retired") continue;
    const remaining = v.next_service_km - v.odometer_km;
    if (remaining <= 0) {
      out.push({
        id: `service_due:${v.id}`, kind: "service_due", severity: "critical",
        title: `Service overdue \u2014 ${vehicleLabel(v)}`,
        description: `Overdue by ${Math.abs(remaining).toLocaleString()} km`,
        entityType: "vehicle", entityId: v.id, href: `/vehicles/${v.id}`,
        timestamp: v.updated_at,
      });
    } else if (remaining <= serviceThreshold) {
      out.push({
        id: `service_due:${v.id}`, kind: "service_due", severity: "warning",
        title: `Service due soon \u2014 ${vehicleLabel(v)}`,
        description: `${remaining.toLocaleString()} km to next service`,
        entityType: "vehicle", entityId: v.id, href: `/vehicles/${v.id}`,
        timestamp: v.updated_at,
      });
    }

    if (v.license_due) {
      const days = daysBetween(v.license_due, now);
      if (days < 0) {
        out.push({
          id: `license_expiring:${v.id}`, kind: "license_expiring", severity: "critical",
          title: `License expired \u2014 ${vehicleLabel(v)}`,
          description: `Expired ${-days} day${-days === 1 ? "" : "s"} ago`,
          entityType: "vehicle", entityId: v.id, href: `/vehicles/${v.id}`,
          timestamp: v.license_due,
        });
      } else if (days <= licenseWarn) {
        out.push({
          id: `license_expiring:${v.id}`, kind: "license_expiring", severity: "warning",
          title: `License expiring \u2014 ${vehicleLabel(v)}`,
          description: days === 0 ? "Expires today" : `Expires in ${days} day${days === 1 ? "" : "s"}`,
          entityType: "vehicle", entityId: v.id, href: `/vehicles/${v.id}`,
          timestamp: v.license_due,
        });
      }
    }

    if (v.insurance_due) {
      const days = daysBetween(v.insurance_due, now);
      if (days < 0) {
        out.push({
          id: `insurance_expiring:${v.id}`, kind: "insurance_expiring", severity: "critical",
          title: `Insurance expired \u2014 ${vehicleLabel(v)}`,
          description: `Expired ${-days} day${-days === 1 ? "" : "s"} ago`,
          entityType: "vehicle", entityId: v.id, href: `/vehicles/${v.id}`,
          timestamp: v.insurance_due,
        });
      } else if (days <= insuranceWarn) {
        out.push({
          id: `insurance_expiring:${v.id}`, kind: "insurance_expiring", severity: "warning",
          title: `Insurance expiring \u2014 ${vehicleLabel(v)}`,
          description: days === 0 ? "Expires today" : `Expires in ${days} day${days === 1 ? "" : "s"}`,
          entityType: "vehicle", entityId: v.id, href: `/vehicles/${v.id}`,
          timestamp: v.insurance_due,
        });
      }
    }
  }

  // --- issues ---
  for (const i of input.issues) {
    if (i.status !== "Open" && i.status !== "In Progress") continue;
    if (i.priority === "Critical") {
      out.push({
        id: `issue_critical_open:${i.id}`, kind: "issue_critical_open", severity: "critical",
        title: `Critical issue open \u2014 ${i.code}`,
        description: i.title,
        entityType: "issue", entityId: i.id, href: `/issues`,
        timestamp: i.reported_date,
      });
    }
    if (i.due_date && daysBetween(i.due_date, now) < 0) {
      const past = -daysBetween(i.due_date, now);
      out.push({
        id: `issue_overdue:${i.id}`, kind: "issue_overdue",
        severity: i.priority === "Critical" ? "critical" : "warning",
        title: `Issue overdue \u2014 ${i.code}`,
        description: `${i.title} \u00b7 ${past} day${past === 1 ? "" : "s"} past due`,
        entityType: "issue", entityId: i.id, href: `/issues`,
        timestamp: i.due_date,
      });
    }
  }

  // --- rental payments: overdue (unpaid past grace) + partial (underpaid past grace) ---
  const paidByDriver = paidInCurrentPeriodByDriver(input.drivers, input.transactions, now);
  for (const d of input.drivers) {
    if (d.type !== "Rental") continue;
    if (d.status !== "Active") continue;
    const res = computeOverdue(d, paidByDriver.get(d.id) ?? 0, now);
    if (!res) continue;
    const pastGrace = res.hoursOverdue > (d.grace_hours ?? 12);
    const hours = Math.round(res.hoursOverdue);
    const pastDesc = hours >= 24
      ? `${Math.floor(hours / 24)} day${Math.floor(hours / 24) === 1 ? "" : "s"} past due`
      : `${hours} hour${hours === 1 ? "" : "s"} past due`;
    const outstandingSuffix = res.outstanding != null && res.outstanding > 0
      ? ` \u00b7 R ${Math.round(res.outstanding).toLocaleString("en-ZA")} outstanding`
      : "";
    // Partial payment past grace \u2192 warning (separate from fully-unpaid overdue).
    if (res.partial && pastGrace) {
      out.push({
        id: `rental_partial:${d.id}`, kind: "rental_partial", severity: "warning",
        title: `Rent partially paid \u2014 ${d.full_name}`,
        description: `${pastDesc}${outstandingSuffix}`,
        entityType: "driver", entityId: d.id, href: `/drivers`,
        timestamp: res.dueAt.toISOString(),
      });
      continue;
    }
    if (res.overdue) {
      out.push({
        id: `rental_overdue:${d.id}`, kind: "rental_overdue", severity: "critical",
        title: `Rent overdue \u2014 ${d.full_name}`,
        description: `${pastDesc}${outstandingSuffix}`,
        entityType: "driver", entityId: d.id, href: `/drivers`,
        timestamp: res.dueAt.toISOString(),
      });
    }
  }

  const sevRank: Record<NotificationSeverity, number> = { critical: 0, warning: 1, info: 2 };
  out.sort((a, b) => {
    const s = sevRank[a.severity] - sevRank[b.severity];
    if (s !== 0) return s;
    return a.timestamp.localeCompare(b.timestamp);
  });
  return out;
}

