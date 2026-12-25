import { useMemo } from "react";

import { useAuth } from "@/features/auth/AuthProvider";
import { useVehicles } from "@/features/vehicles/api";
import { useDrivers } from "@/features/drivers/api";
import { useIssues } from "@/features/issues/api";
import { useTransactions } from "@/features/transactions/api";

import {
  computeNotifications,
  type Notification,
} from "./engine";

import { useNotificationDismissals } from "./api";

export function dismissalKeyFor(
  n: Pick<Notification, "id" | "timestamp">,
): string {
  return `${n.id}@${n.timestamp}`;
}

export interface UseNotificationsResult {
  notifications: Notification[];
  dismissedKeys: Set<string>;
  isLoading: boolean;
  isError: boolean;
  error: unknown;
}

export function useNotifications(): UseNotificationsResult {
  const { permissions } = useAuth();

  const canViewFinance =
    permissions?.canViewFinance === true;

  const vehicles = useVehicles();
  const drivers = useDrivers();
  const issues = useIssues();
  const transactions = useTransactions();
  const dismissals = useNotificationDismissals();

  const dismissedKeys = useMemo(
    () =>
      new Set(
        (dismissals.data ?? []).map(
          (d) => d.notification_key,
        ),
      ),
    [dismissals.data],
  );

  const notifications = useMemo(() => {
    if (!vehicles.data || !issues.data) {
      return [];
    }

    const canComputeRentalAlerts =
      canViewFinance &&
      !drivers.isError &&
      !transactions.isError &&
      !!drivers.data &&
      !!transactions.data;

    const all = computeNotifications({
      vehicles: vehicles.data,
      drivers: canComputeRentalAlerts
        ? drivers.data ?? []
        : [],
      issues: issues.data,
      transactions: canComputeRentalAlerts
        ? transactions.data ?? []
        : [],
    });

    return all.filter(
      (n) => !dismissedKeys.has(dismissalKeyFor(n)),
    );
  }, [
    vehicles.data,
    drivers.data,
    drivers.isError,
    issues.data,
    transactions.data,
    transactions.isError,
    dismissedKeys,
    canViewFinance,
  ]);

  const isLoading =
    vehicles.isLoading ||
    issues.isLoading ||
    dismissals.isLoading ||
    (canViewFinance &&
      (drivers.isLoading || transactions.isLoading));

  const isError =
    vehicles.isError ||
    issues.isError ||
    dismissals.isError ||
    (canViewFinance &&
      (drivers.isError || transactions.isError));

  const error =
    vehicles.error ??
    issues.error ??
    dismissals.error ??
    (canViewFinance
      ? drivers.error ?? transactions.error
      : null);

  return {
    notifications,
    dismissedKeys,
    isLoading,
    isError,
    error,
  };
}

export function useNotificationCount(): {
  total: number;
  critical: number;
} {
  const { notifications } = useNotifications();

  return useMemo(
    () => ({
      total: notifications.length,
      critical: notifications.filter(
        (n) => n.severity === "critical",
      ).length,
    }),
    [notifications],
  );
}