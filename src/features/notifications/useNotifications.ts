import { useMemo } from "react";

import { useVehicles } from "@/features/vehicles/api";
import { useDrivers } from "@/features/drivers/api";
import { useIssues } from "@/features/issues/api";
import { useTransactions } from "@/features/transactions/api";

import { computeNotifications, type Notification } from "./engine";
import { useNotificationDismissals } from "./api";

/** Stable dismissal key derived from a notification's id + trigger timestamp. */
export function dismissalKeyFor(n: Pick<Notification, "id" | "timestamp">): string {
  return `${n.id}@${n.timestamp}`;
}

export interface UseNotificationsResult {
  notifications: Notification[];
  dismissedKeys: Set<string>;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
}

/**
 * Aggregates live alerts across the fleet. Pulls vehicles, drivers, issues and
 * transactions from their existing query caches, runs the pure engine, and
 * filters out anything the user has previously dismissed (persisted in
 * `notification_dismissals`).
 */
export function useNotifications(): UseNotificationsResult {
  const vehicles = useVehicles();
  const drivers = useDrivers();
  const issues = useIssues();
  const transactions = useTransactions();
  const dismissals = useNotificationDismissals();

  const dismissedKeys = useMemo(
    () => new Set((dismissals.data ?? []).map((d) => d.notification_key)),
    [dismissals.data],
  );

  const notifications = useMemo(() => {
    if (!vehicles.data || !drivers.data || !issues.data || !transactions.data) return [];
    const all = computeNotifications({
      vehicles: vehicles.data,
      drivers: drivers.data,
      issues: issues.data,
      transactions: transactions.data,
    });
    return all.filter((n) => !dismissedKeys.has(dismissalKeyFor(n)));
  }, [vehicles.data, drivers.data, issues.data, transactions.data, dismissedKeys]);

  const isLoading =
    vehicles.isLoading || drivers.isLoading || issues.isLoading || transactions.isLoading ||
    dismissals.isLoading;
  const isError =
    vehicles.isError || drivers.isError || issues.isError || transactions.isError ||
    dismissals.isError;
  const error =
    vehicles.error ?? drivers.error ?? issues.error ?? transactions.error ?? dismissals.error;

  return { notifications, dismissedKeys, isLoading, isError, error };
}

/** Just the count \u2014 used by the bell badge. Reads the same caches. */
export function useNotificationCount(): { total: number; critical: number } {
  const { notifications } = useNotifications();
  return useMemo(
    () => ({
      total: notifications.length,
      critical: notifications.filter((n) => n.severity === "critical").length,
    }),
    [notifications],
  );
}
