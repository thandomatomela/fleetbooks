import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { MetricCard } from "@/components/shared/MetricCard";
import { MonthNavigator } from "@/components/shared/MonthNavigator";
import { QueryState } from "@/components/shared/QueryState";
import { RowActions } from "@/components/shared/RowActions";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { currentMonth, dateInMonth, formatMonthLabel, type MonthCursor } from "@/lib/date";
import { formatDate, money } from "@/lib/format";
import type { TransactionRow } from "@/types/database";
import { useAccounts } from "@/features/accounts/api";
import { INACTIVE_DRIVER_CLASS, isInactiveDriver, useDrivers } from "@/features/drivers/api";
import { useVehicles } from "@/features/vehicles/api";

import { AddTransactionDialog } from "./AddTransactionDialog";
import { useDeleteTransaction, useTransactions } from "./api";
import { TRANSFER_CATEGORY, isOperationalTransaction } from "./categories";

export function TransactionsPage() {
  const [editing, setEditing] = useState<TransactionRow | null>(null);
  const [cursor, setCursor] = useState<MonthCursor>(() => currentMonth());
  const transactions = useTransactions();
  const vehicles = useVehicles();
  const drivers = useDrivers();
  const accounts = useAccounts();
  const remove = useDeleteTransaction();

  const vehicleById = useMemo(
    () => new Map((vehicles.data ?? []).map((v) => [v.id, v])),
    [vehicles.data],
  );
  const driverById = useMemo(
    () => new Map((drivers.data ?? []).map((d) => [d.id, d])),
    [drivers.data],
  );
  const accountById = useMemo(
    () => new Map((accounts.data ?? []).map((a) => [a.id, a])),
    [accounts.data],
  );

  const monthTx = useMemo(
    () => (transactions.data ?? []).filter((t) => dateInMonth(t.tx_date, cursor)),
    [transactions.data, cursor],
  );
  const totals = useMemo(() => {
    let income = 0;
    let expense = 0;
    for (const t of monthTx) {
      // Transfers and reconciliation adjustments don't represent operational
      // cashflow — leaving them in would double-count a cash-to-bank deposit
      // on both sides.
      if (!isOperationalTransaction(t)) continue;
      if (t.type === "Income") income += Number(t.amount);
      else expense += Number(t.amount);
    }
    return { income, expense, net: income - expense };
  }, [monthTx]);

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Cashbook"
        description="Every income and expense, linked to vehicles and drivers when needed."
        action={<AddTransactionDialog />}
      />

      <MonthNavigator value={cursor} onChange={setCursor} showClock={false} />

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <MetricCard label="Income" value={money(totals.income)} subtitle={`${monthTx.length} entries`} />
        <MetricCard label="Expenses" value={money(totals.expense)} />
        <MetricCard label="Net cashflow" value={money(totals.net)} />
      </div>

      <Card>
        <CardContent className="p-0">
          <QueryState
            isLoading={transactions.isLoading}
            isError={transactions.isError}
            error={transactions.error}
            isEmpty={!transactions.isLoading && monthTx.length === 0}
            emptyMessage={`No transactions recorded in ${formatMonthLabel(cursor)}.`}
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Category</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Vehicle</TableHead>
                  <TableHead>Driver</TableHead>
                  <TableHead>Account</TableHead>
                  <TableHead>Note</TableHead>
                  <TableHead className="w-28 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {monthTx.map((t) => {
                  const v = t.vehicle_id ? vehicleById.get(t.vehicle_id) : null;
                  const d = t.driver_id ? driverById.get(t.driver_id) : null;
                  const isTransfer = t.category === TRANSFER_CATEGORY;
                  const typeLabel = isTransfer
                    ? t.type === "Income" ? "Transfer in" : "Transfer out"
                    : t.type;
                  const typeVariant = isTransfer
                    ? "outline"
                    : t.type === "Income" ? "success" : "secondary";
                  return (
                    <TableRow key={t.id}>
                      <TableCell>{formatDate(t.tx_date)}</TableCell>
                      <TableCell>
                        <Badge variant={typeVariant}>{typeLabel}</Badge>
                      </TableCell>
                      <TableCell>{t.category}</TableCell>
                      <TableCell className="font-medium">{money(t.amount)}</TableCell>
                      <TableCell>{v ? `${v.make} ${v.model}` : "—"}</TableCell>
                      <TableCell className={isInactiveDriver(d) ? INACTIVE_DRIVER_CLASS : undefined}>
                        {d ? d.full_name : "—"}
                        {isInactiveDriver(d) ? " (inactive)" : ""}
                      </TableCell>
                      <TableCell>{accountById.get(t.account_id)?.name ?? "—"}</TableCell>
                      <TableCell className="max-w-56 truncate">{t.note ?? "—"}</TableCell>
                      <TableCell>
                        <RowActions
                          onEdit={() => setEditing(t)}
                          onDelete={() => remove.mutateAsync(t.id)}
                          deleting={remove.isPending && remove.variables === t.id}
                          confirmMessage={`Delete ${typeLabel.toLowerCase()} ${t.code} (${money(t.amount)})?`}
                        />
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </QueryState>
        </CardContent>
      </Card>

      {editing ? (
        <AddTransactionDialog
          value={editing}
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
        />
      ) : null}
    </div>
  );
}
