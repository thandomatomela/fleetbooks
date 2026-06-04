import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Info, MessageSquare } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { QueryState } from "@/components/shared/QueryState";
import { RowActions } from "@/components/shared/RowActions";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { formatDate, money } from "@/lib/format";
import type { DriverRow } from "@/types/database";
import { useVehicles } from "@/features/vehicles/api";
import { useLoans } from "@/features/loans/api";
import { useTransactions } from "@/features/transactions/api";
import { paidInCurrentPeriodByDriver, paymentStatus, type PaymentStatusTone } from "@/features/drivers/payment-logic";
import { useEnqueueReminder } from "@/features/notifications/api";

import { AddDriverDialog } from "./AddDriverDialog";
import { INACTIVE_DRIVER_CLASS, isInactiveDriver, useDeleteDriver, useDrivers } from "./api";

function ratingVariant(rating: string) {
  switch (rating) {
    case "Good":
      return "success" as const;
    case "Watch":
      return "warning" as const;
    default:
      return "destructive" as const;
  }
}

function toneVariant(tone: PaymentStatusTone) {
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

export function DriversPage() {
  const [editing, setEditing] = useState<DriverRow | null>(null);
  const drivers = useDrivers();
  const vehicles = useVehicles();
  const loans = useLoans();
  const transactions = useTransactions();
  const remove = useDeleteDriver();
  const enqueue = useEnqueueReminder();

  const vehicleById = useMemo(() => {
    return new Map((vehicles.data ?? []).map((v) => [v.id, v]));
  }, [vehicles.data]);

  // Rental drivers are managed here; salaried drivers are managed from the
  // Employees tab (their driver row is auto-synced and hidden from this list).
  const rentalDrivers = useMemo(
    () => (drivers.data ?? []).filter((d) => d.type === "Rental"),
    [drivers.data],
  );
  const salariedCount = useMemo(
    () => (drivers.data ?? []).filter((d) => d.type === "Salaried").length,
    [drivers.data],
  );

  // Outstanding loan balance per driver, computed from the loans table.
  const outstandingByDriver = useMemo(() => {
    const map = new Map<string, number>();
    for (const l of loans.data ?? []) {
      if (l.status !== "Open") continue;
      const outstanding = Math.max(0, Number(l.amount) - Number(l.repaid));
      map.set(l.driver_id, (map.get(l.driver_id) ?? 0) + outstanding);
    }
    return map;
  }, [loans.data]);

  const paidByDriver = useMemo(
    () => paidInCurrentPeriodByDriver(rentalDrivers, transactions.data ?? [], new Date()),
    [rentalDrivers, transactions.data],
  );

  async function handleRemind(
    d: DriverRow,
    kind: "rental_payment_overdue" | "manual",
    outstanding: number | null,
    expectedAmount: number | null,
    paidInPeriod: number,
  ) {
    if (!d.phone) {
      toast.error("Driver has no phone number on file");
      return;
    }
    try {
      await enqueue.mutateAsync({
        driver_id: d.id,
        kind,
        phone: d.phone,
        payload: {
          driver_name: d.full_name,
          amount: expectedAmount,
          paid: paidInPeriod,
          outstanding,
        },
      });
      toast.success("WhatsApp reminder queued");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed to queue reminder");
    }
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Rental drivers"
        description="Gig drivers who rent a vehicle from the company. Salaried drivers are managed under Employees."
        action={<AddDriverDialog />}
      />

      {salariedCount > 0 ? (
        <div className="flex items-start gap-2 rounded-md border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            {salariedCount} salaried driver{salariedCount === 1 ? "" : "s"} managed under{" "}
            <Link to="/employees" className="font-medium underline underline-offset-2">Employees</Link>.
          </span>
        </div>
      ) : null}

      <QueryState
        isLoading={drivers.isLoading || vehicles.isLoading || loans.isLoading}
        isError={drivers.isError}
        error={drivers.error}
        isEmpty={!drivers.isLoading && rentalDrivers.length === 0}
        emptyMessage="No rental drivers on file yet."
      >
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          {rentalDrivers.map((d) => {
            const assigned = vehicles.data?.find((v) => v.assigned_driver_id === d.id);
            const status = paymentStatus(d, paidByDriver.get(d.id) ?? 0, new Date());
            const isOverdue = status.tone === "overdue" || status.tone === "partial";
            const pending = enqueue.isPending && enqueue.variables?.driver_id === d.id;
            const inactive = isInactiveDriver(d);
            return (
              <Card key={d.id} className={inactive ? INACTIVE_DRIVER_CLASS : undefined}>
                <CardContent className="space-y-4 p-5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-lg font-semibold">{d.full_name}</h3>
                      <p className="text-sm text-muted-foreground">{d.phone ?? "—"}</p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge>{d.status}</Badge>
                      <Badge variant={ratingVariant(d.rating)}>{d.rating}</Badge>
                      {status.tone !== "none" ? (
                        <Badge
                          variant={toneVariant(status.tone)}
                          title={status.detail}
                        >
                          {status.label}
                        </Badge>
                      ) : null}
                    </div>
                  </div>
                  <div className="space-y-2 text-sm">
                    <Row label="Assigned vehicle" value={
                      assigned
                        ? `${assigned.make} ${assigned.model}`
                        : d.status === "Active"
                          ? (vehicleById.size ? "None" : "—")
                          : "None"
                    } />
                    <Row label="Deposit balance" value={money(d.deposit_balance)} />
                    <Row label="Loan balance"    value={money(outstandingByDriver.get(d.id) ?? 0)} />
                    <Row label="Join date"       value={formatDate(d.join_date)} />
                    {status.tone !== "none" ? (
                      <Row label="Rent status" value={status.detail} />
                    ) : null}
                  </div>
                  <div className="flex items-center justify-end gap-1 border-t pt-3">
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => handleRemind(
                        d,
                        isOverdue ? "rental_payment_overdue" : "manual",
                        status.outstanding,
                        status.expectedAmount,
                        status.paidInPeriod,
                      )}
                      disabled={pending || !d.phone}
                      title={
                        !d.phone
                          ? "No phone number on file"
                          : isOverdue
                            ? "Send overdue-payment WhatsApp reminder"
                            : "Send WhatsApp reminder"
                      }
                      aria-label="Send WhatsApp reminder"
                    >
                      <MessageSquare className="h-4 w-4" />
                    </Button>
                    <RowActions
                      onEdit={() => setEditing(d)}
                      onDelete={() => remove.mutateAsync(d.id)}
                      deleting={remove.isPending && remove.variables === d.id}
                      confirmMessage={`Delete ${d.full_name}? Their loans will also be removed; any vehicle assignment and transactions will be kept but unlinked.`}
                    />
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </QueryState>

      {editing ? (
        <AddDriverDialog
          value={editing}
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
        />
      ) : null}
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium">{value}</span>
    </div>
  );
}
