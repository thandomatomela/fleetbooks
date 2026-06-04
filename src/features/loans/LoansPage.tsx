import { useMemo, useState } from "react";
import { FileDown } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { QueryState } from "@/components/shared/QueryState";
import { RowActions } from "@/components/shared/RowActions";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { formatDate, money } from "@/lib/format";
import type { LoanRow } from "@/types/database";
import { INACTIVE_DRIVER_CLASS, isInactiveDriver, useDrivers } from "@/features/drivers/api";

import { AddLoanDialog } from "./AddLoanDialog";
import { useDeleteLoan, useLoans } from "./api";
import { generateDriverLoanStatement } from "./pdf";

export function LoansPage() {
  const [editing, setEditing] = useState<LoanRow | null>(null);
  const [pdfDriverId, setPdfDriverId] = useState<string | null>(null);
  const loans = useLoans();
  const drivers = useDrivers();
  const remove = useDeleteLoan();

  const driverById = useMemo(
    () => new Map((drivers.data ?? []).map((d) => [d.id, d])),
    [drivers.data],
  );

  // Roll up every loan into a single row per driver so the top of the page
  // shows "who owes what" at a glance. Outstanding is capped at zero so
  // over-repayments don't show as negative balances here.
  const perDriver = useMemo(() => {
    const map = new Map<
      string,
      { count: number; lent: number; repaid: number; outstanding: number; open: number }
    >();
    for (const l of loans.data ?? []) {
      const row = map.get(l.driver_id) ?? { count: 0, lent: 0, repaid: 0, outstanding: 0, open: 0 };
      row.count += 1;
      row.lent += Number(l.amount);
      row.repaid += Number(l.repaid);
      row.outstanding += Math.max(0, Number(l.amount) - Number(l.repaid));
      if (l.status === "Open") row.open += 1;
      map.set(l.driver_id, row);
    }
    return Array.from(map.entries())
      .map(([driver_id, v]) => ({ driver_id, ...v }))
      .sort((a, b) => b.outstanding - a.outstanding || b.lent - a.lent);
  }, [loans.data]);

  const totals = useMemo(() => {
    return perDriver.reduce(
      (acc, r) => {
        acc.count += r.count;
        acc.lent += r.lent;
        acc.repaid += r.repaid;
        acc.outstanding += r.outstanding;
        acc.open += r.open;
        return acc;
      },
      { count: 0, lent: 0, repaid: 0, outstanding: 0, open: 0 },
    );
  }, [perDriver]);

  async function onDownloadStatement(driverId: string) {
    const d = driverById.get(driverId);
    if (!d) {
      toast.error("Driver not found");
      return;
    }
    const driverLoans = (loans.data ?? []).filter((l) => l.driver_id === driverId);
    setPdfDriverId(driverId);
    try {
      await generateDriverLoanStatement(d, driverLoans);
      toast.success(`Statement generated for ${d.full_name}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate statement");
    } finally {
      setPdfDriverId(null);
    }
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Driver loans"
        description="Track advances, repayments, balances, and reasons."
        action={<AddLoanDialog />}
      />

      <Card>
        <CardContent className="space-y-3 p-4 pb-0 md:p-5 md:pb-0">
          <div>
            <h3 className="text-sm font-semibold">Per-driver tally</h3>
            <p className="text-xs text-muted-foreground">
              Rolled-up totals across every loan, sorted by outstanding balance.
            </p>
          </div>
        </CardContent>
        <CardContent className="p-0">
          <QueryState
            isLoading={loans.isLoading || drivers.isLoading}
            isError={loans.isError}
            error={loans.error}
            isEmpty={!loans.isLoading && perDriver.length === 0}
            emptyMessage="No loans recorded."
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Driver</TableHead>
                  <TableHead className="text-right">Loans</TableHead>
                  <TableHead className="text-right">Total lent</TableHead>
                  <TableHead className="text-right">Repaid</TableHead>
                  <TableHead className="text-right">Outstanding</TableHead>
                  <TableHead className="text-right">Open</TableHead>
                  <TableHead className="w-32 text-right">Statement</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {perDriver.map((r) => {
                  const d = driverById.get(r.driver_id);
                  const busy = pdfDriverId === r.driver_id;
                  return (
                    <TableRow key={r.driver_id}>
                      <TableCell className={isInactiveDriver(d) ? INACTIVE_DRIVER_CLASS : undefined}>
                        <span className="font-medium">{d?.full_name ?? "—"}</span>
                        {d?.code ? (
                          <span className="ml-2 font-mono text-xs text-muted-foreground">{d.code}</span>
                        ) : null}
                        {isInactiveDriver(d) ? (
                          <span className="ml-2 text-xs text-muted-foreground">(inactive)</span>
                        ) : null}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{r.count}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(r.lent)}</TableCell>
                      <TableCell className="text-right tabular-nums">{money(r.repaid)}</TableCell>
                      <TableCell className="text-right font-medium tabular-nums">
                        {money(r.outstanding)}
                      </TableCell>
                      <TableCell className="text-right">
                        {r.open > 0 ? (
                          <Badge variant="warning">{r.open}</Badge>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-8"
                          disabled={busy || !d}
                          onClick={() => onDownloadStatement(r.driver_id)}
                        >
                          <FileDown className="mr-1.5 h-3.5 w-3.5" />
                          {busy ? "Building…" : "PDF"}
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
                <TableRow className="border-t bg-muted/40 font-medium">
                  <TableCell>Total</TableCell>
                  <TableCell className="text-right tabular-nums">{totals.count}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(totals.lent)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(totals.repaid)}</TableCell>
                  <TableCell className="text-right tabular-nums">{money(totals.outstanding)}</TableCell>
                  <TableCell className="text-right tabular-nums">{totals.open}</TableCell>
                  <TableCell />
                </TableRow>
              </TableBody>
            </Table>
          </QueryState>
        </CardContent>
      </Card>

      <Card>
        <CardContent className="space-y-3 p-4 pb-0 md:p-5 md:pb-0">
          <div>
            <h3 className="text-sm font-semibold">All loans</h3>
            <p className="text-xs text-muted-foreground">
              Individual loan records. Use the tally above for per-driver totals.
            </p>
          </div>
        </CardContent>
        <CardContent className="p-0">
          <QueryState
            isLoading={loans.isLoading || drivers.isLoading}
            isError={loans.isError}
            error={loans.error}
            isEmpty={!loans.isLoading && (loans.data ?? []).length === 0}
            emptyMessage="No loans recorded."
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Driver</TableHead>
                  <TableHead>Issue date</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Repaid</TableHead>
                  <TableHead>Balance</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Reason</TableHead>
                  <TableHead className="w-28 text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(loans.data ?? []).map((l) => {
                  const ld = driverById.get(l.driver_id);
                  return (
                  <TableRow key={l.id}>
                    <TableCell className={isInactiveDriver(ld) ? INACTIVE_DRIVER_CLASS : undefined}>
                      {ld?.full_name ?? "—"}
                      {isInactiveDriver(ld) ? " (inactive)" : ""}
                    </TableCell>
                    <TableCell>{formatDate(l.issue_date)}</TableCell>
                    <TableCell>{money(l.amount)}</TableCell>
                    <TableCell>{money(l.repaid)}</TableCell>
                    <TableCell className="font-medium">{money(l.balance)}</TableCell>
                    <TableCell>
                      <Badge variant={l.status === "Open" ? "warning" : "secondary"}>
                        {l.status}
                      </Badge>
                    </TableCell>
                    <TableCell>{l.reason ?? "—"}</TableCell>
                    <TableCell>
                      <RowActions
                        onEdit={() => setEditing(l)}
                        onDelete={() => remove.mutateAsync(l.id)}
                        deleting={remove.isPending && remove.variables === l.id}
                        confirmMessage={`Delete loan ${l.code} (${money(l.amount)})?`}
                      />
                    </TableCell>
                  </TableRow>
                );})}
              </TableBody>
            </Table>
          </QueryState>
        </CardContent>
      </Card>

      {editing ? (
        <AddLoanDialog
          value={editing}
          open={!!editing}
          onOpenChange={(o) => !o && setEditing(null)}
        />
      ) : null}
    </div>
  );
}
