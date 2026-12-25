import { useMemo } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Bell, CheckCircle2, MessageSquare, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { useAuth } from "@/features/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { QueryState } from "@/components/shared/QueryState";
import { cn } from "@/lib/utils";
import { useDrivers } from "@/features/drivers/api";
import { useTransactions } from "@/features/transactions/api";
import { paidInCurrentPeriodByDriver, paymentStatus, type PaymentStatusTone } from "@/features/drivers/payment-logic";

import { type Notification, type NotificationSeverity } from "./engine";
import { dismissalKeyFor, useNotifications } from "./useNotifications";
import {
  useDismissNotification,
  useEnqueueReminder,
  useEnqueueRemindersBulk,
} from "./api";

const sevLabel: Record<NotificationSeverity, { text: string; variant: "destructive" | "secondary" | "success" }> = {
  critical: { text: "Critical", variant: "destructive" },
  warning: { text: "Warning", variant: "secondary" },
  info: { text: "Info", variant: "secondary" },
};

function kindEmoji(kind: Notification["kind"]): string {
  switch (kind) {
    case "service_due": return "\ud83d\udd27";
    case "license_expiring": return "\ud83d\udcc4";
    case "insurance_expiring": return "\ud83d\udee1\ufe0f";
    case "issue_critical_open": return "\ud83d\udea8";
    case "issue_overdue": return "\u23f0";
    case "rental_overdue": return "\ud83d\udcb0";
    case "rental_partial": return "\ud83d\udcb8";
  }
}

export function NotificationsPage() {
  const { permissions } = useAuth();
  const canViewFinance = permissions?.canViewFinance === true;
  const canManageReminders = permissions?.canManageReminders === true;
  const { notifications, isLoading, isError, error } = useNotifications();
  const drivers = useDrivers();
  const transactions = useTransactions();
  const dismiss = useDismissNotification();
  const enqueue = useEnqueueReminder();
  const bulk = useEnqueueRemindersBulk();

  const driverById = useMemo(
    () => new Map((drivers.data ?? []).map((d) => [d.id, d])),
    [drivers.data],
  );

  const overdueRental = notifications.filter(
    (n) => n.kind === "rental_overdue" || n.kind === "rental_partial",
  );
  const grouped = useMemo(() => {
    const by: Record<NotificationSeverity, Notification[]> = { critical: [], warning: [], info: [] };
    for (const n of notifications) by[n.severity].push(n);
    return by;
  }, [notifications]);

  // Per-driver current-period status, sorted worst-first.
  const rentalStatuses = useMemo(() => {
    if (!canViewFinance || !transactions.data || transactions.isError) return [];
    const rentals = (drivers.data ?? []).filter(
      (d) => d.type === "Rental" && d.status === "Active" && d.payment_frequency && d.payment_day != null,
    );
    const now = new Date();
    const paidByDriver = paidInCurrentPeriodByDriver(rentals, transactions.data ?? [], now);
    const toneOrder: Record<PaymentStatusTone, number> = {
      overdue: 0, partial: 1, "due-soon": 2, upcoming: 3, paid: 4, none: 5,
    };
    return rentals
      .map((d) => ({ driver: d, status: paymentStatus(d, paidByDriver.get(d.id) ?? 0, now) }))
      .sort((a, b) => toneOrder[a.status.tone] - toneOrder[b.status.tone]);
  }, [drivers.data, transactions.data, transactions.isError, canViewFinance]);

  async function handleDismiss(n: Notification) {
    try {
      await dismiss.mutateAsync(dismissalKeyFor(n));
      toast.success("Notification dismissed");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to dismiss");
    }
  }

  async function handleRemind(n: Notification) {
    if (!canManageReminders) return;
    const d = driverById.get(n.entityId);
    if (!d) {
      toast.error("Driver not found");
      return;
    }
    if (!d.phone) {
      toast.error("Driver has no phone number on file");
      return;
    }
    const entry = rentalStatuses.find((r) => r.driver.id === d.id);
    const status = entry?.status;
    try {
      await enqueue.mutateAsync({
        driver_id: d.id,
        kind: "rental_payment_overdue",
        phone: d.phone,
        payload: {
          driver_name: d.full_name,
          description: n.description,
          amount: status?.expectedAmount ?? null,
          paid: status?.paidInPeriod ?? null,
          outstanding: status?.outstanding ?? null,
        },
      });
      toast.success("WhatsApp reminder queued");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to queue reminder");
    }
  }

  async function handleBulkRemind() {
    if (!canManageReminders) return;
    const withPhone = overdueRental
      .map((n) => driverById.get(n.entityId))
      .filter((d): d is NonNullable<typeof d> => !!d && !!d.phone);
    if (withPhone.length === 0) {
      toast.warning("No overdue drivers have a phone number on file");
      return;
    }
    try {
      await bulk.mutateAsync({
        driverIds: withPhone.map((d) => d.id),
        kind: "rental_payment_overdue",
        phonesById: Object.fromEntries(withPhone.map((d) => [d.id, d.phone!])),
      });
      toast.success(`Queued ${withPhone.length} WhatsApp reminder${withPhone.length === 1 ? "" : "s"}`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to queue reminders");
    }
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold">
            <Bell className="h-6 w-6" /> Notifications
          </h1>
          <p className="text-sm text-muted-foreground">
            Live alerts across your fleet. Dismissed items resurface only if the underlying data changes.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {canManageReminders && (
            <Button variant="outline" asChild>
              <Link to="/admin/reminders"><MessageSquare className="mr-2 h-4 w-4" />Reminder history</Link>
            </Button>
          )}
          {canManageReminders && overdueRental.length > 0 ? (
            <Button onClick={handleBulkRemind} disabled={bulk.isPending}>
              <MessageSquare className="mr-2 h-4 w-4" />
              {bulk.isPending ? "Queuing…" : `Send WhatsApp to ${overdueRental.length} overdue driver${overdueRental.length === 1 ? "" : "s"}`}
            </Button>
          ) : null}
        </div>
      </div>

      <QueryState
        isLoading={isLoading}
        isError={isError}
        error={error}
        isEmpty={!isLoading && notifications.length === 0}
        emptyMessage="All clear \u2014 no active alerts."
      >
        {(["critical", "warning", "info"] as const).map((sev) =>
          grouped[sev].length === 0 ? null : (
            <Card key={sev}>
              <CardHeader className="flex flex-row items-center justify-between py-3">
                <CardTitle className="flex items-center gap-2 text-base">
                  {sev === "critical" ? <AlertTriangle className="h-4 w-4 text-destructive" /> : <CheckCircle2 className="h-4 w-4" />}
                  {sevLabel[sev].text}
                  <Badge variant={sevLabel[sev].variant}>{grouped[sev].length}</Badge>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 pt-0">
                {grouped[sev].map((n) => (
                  <div
                    key={`${n.id}@${n.timestamp}`}
                    className={cn(
                      "flex items-start justify-between gap-3 rounded-md border p-3",
                      sev === "critical" && "border-destructive/30 bg-destructive/5",
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span aria-hidden>{kindEmoji(n.kind)}</span>
                        <Link to={n.href} className="font-medium hover:underline">{n.title}</Link>
                      </div>
                      <p className="mt-0.5 text-sm text-muted-foreground">{n.description}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {canManageReminders && (n.kind === "rental_overdue" || n.kind === "rental_partial") ? (
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleRemind(n)}
                          disabled={enqueue.isPending}
                          title="Queue WhatsApp reminder"
                        >
                          <MessageSquare className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDismiss(n)}
                        disabled={dismiss.isPending}
                        title="Dismiss"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          ),
        )}
      </QueryState>

      {canViewFinance && rentalStatuses.length > 0 ? (
        <Card>
          <CardHeader className="flex flex-row items-center justify-between py-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <span aria-hidden>💰</span> Rental payment status
              <Badge variant="secondary">{rentalStatuses.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 pt-0">
            {rentalStatuses.map(({ driver: d, status }) => (
              <div
                key={d.id}
                className={cn(
                  "flex items-center justify-between gap-3 rounded-md border p-3",
                  status.tone === "overdue" && "border-destructive/30 bg-destructive/5",
                  status.tone === "partial" && "border-orange-300 bg-orange-50",
                )}
              >
                <div className="min-w-0">
                  <Link to={`/drivers`} className="font-medium hover:underline">{d.full_name}</Link>
                  <p className="mt-0.5 text-sm text-muted-foreground">{status.detail}</p>
                </div>
                <Badge variant={statusBadgeVariant(status.tone)}>{status.label}</Badge>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}

function statusBadgeVariant(tone: PaymentStatusTone) {
  switch (tone) {
    case "paid":
      return "success" as const;
    case "upcoming":
      return "secondary" as const;
    case "due-soon":
      return "warning" as const;
    case "partial":
      return "orange" as const;
    case "overdue":
      return "destructive" as const;
    default:
      return "secondary" as const;
  }
}
