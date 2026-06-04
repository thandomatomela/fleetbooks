import { useMemo, useState } from "react";

import { BadgeDollarSign, Download, Loader2, Pencil, Trash2 } from "lucide-react";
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
import { MetricCard } from "@/components/shared/MetricCard";
import { MonthNavigator } from "@/components/shared/MonthNavigator";
import { QueryState } from "@/components/shared/QueryState";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { currentMonth, dateInMonth, type MonthCursor } from "@/lib/date";
import { formatDate, money } from "@/lib/format";
import type { EmployeeRow, PayslipRow, PayslipStatus } from "@/types/database";

import { useEmployees } from "@/features/employees/api";

import { AddPayslipDialog, EditPayslipDialog } from "./AddPayslipDialog";
import { BulkPayRunDialog } from "./BulkPayRunDialog";
import { PayNowDialog } from "./PayNowDialog";
import { YearEndSummaryDialog } from "./YearEndSummaryDialog";
import { useDeletePayslip, usePayslips } from "./api";
import { generatePayslipPdf } from "./pdf";

function statusVariant(s: PayslipStatus) {
  switch (s) {
    case "Paid":   return "success" as const;
    case "Issued": return "secondary" as const;
    default:       return "outline" as const;
  }
}

export function PayrollPage() {
  const [cursor, setCursor] = useState<MonthCursor>(() => currentMonth());
  const [editing, setEditing] = useState<PayslipRow | null>(null);
  const [paying, setPaying] = useState<PayslipRow | null>(null);
  const payslips = usePayslips();
  const employees = useEmployees();
  const remove = useDeletePayslip();

  const empById = useMemo(() => {
    const m = new Map<string, EmployeeRow>();
    for (const e of employees.data ?? []) m.set(e.id, e);
    return m;
  }, [employees.data]);

  const rowsInMonth = useMemo<PayslipRow[]>(
    () => (payslips.data ?? []).filter((p) => dateInMonth(p.pay_date, cursor)),
    [payslips.data, cursor],
  );

  const totals = useMemo(
    () =>
      rowsInMonth.reduce(
        (acc, p) => {
          acc.gross += Number(p.gross);
          acc.deductions += Number(p.total_deductions);
          acc.net += Number(p.net);
          return acc;
        },
        { gross: 0, deductions: 0, net: 0 },
      ),
    [rowsInMonth],
  );

  const loading = payslips.isLoading || employees.isLoading;
  const error = payslips.isError || employees.isError;

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Payroll"
        description="Variable monthly, fortnightly, or weekly pay runs. Toggling PAYE/UIF uses SARS 2025/26."
        action={
          <div className="flex items-center gap-2">
            <YearEndSummaryDialog />
            <BulkPayRunDialog />
            <AddPayslipDialog />
          </div>
        }
      />

      <MonthNavigator value={cursor} onChange={setCursor} showClock={false} />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <MetricCard title="Gross"        value={money(totals.gross)}      subtitle={`${rowsInMonth.length} payslip(s) this month`} />
        <MetricCard title="Deductions"   value={money(totals.deductions)} subtitle="PAYE + UIF + manual" />
        <MetricCard title="Net paid out" value={money(totals.net)}        subtitle="Take-home total" />
      </div>

      <Card>
        <CardContent className="p-4">
          <QueryState
            isLoading={loading}
            isError={error}
            error={payslips.error ?? employees.error}
            isEmpty={!loading && rowsInMonth.length === 0}
            emptyMessage={
              (payslips.data ?? []).length === 0
                ? "No payslips yet. Add your first one to get started."
                : "No payslips in this month."
            }
          >
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Code</TableHead>
                  <TableHead>Employee</TableHead>
                  <TableHead>Period</TableHead>
                  <TableHead>Pay date</TableHead>
                  <TableHead className="text-right">Gross</TableHead>
                  <TableHead className="text-right">Deductions</TableHead>
                  <TableHead className="text-right">Net</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="w-[1%]" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {rowsInMonth.map((p) => {
                  const emp = empById.get(p.employee_id);
                  return (
                    <TableRow key={p.id}>
                      <TableCell className="font-mono text-xs">{p.code}</TableCell>
                      <TableCell className="font-medium">
                        {emp ? `${emp.code} · ${emp.full_name}` : "—"}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {formatDate(p.period_start)} → {formatDate(p.period_end)}
                      </TableCell>
                      <TableCell>{formatDate(p.pay_date)}</TableCell>
                      <TableCell className="text-right">{money(Number(p.gross))}</TableCell>
                      <TableCell className="text-right">{money(Number(p.total_deductions))}</TableCell>
                      <TableCell className="text-right font-semibold">{money(Number(p.net))}</TableCell>
                      <TableCell>
                        <Badge variant={statusVariant(p.status)}>{p.status}</Badge>
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-1">
                          {p.status !== "Paid" ? (
                            <Button
                              variant="ghost"
                              size="icon"
                              aria-label="Pay now"
                              title="Pay now"
                              onClick={() => setPaying(p)}
                            >
                              <BadgeDollarSign className="h-4 w-4 text-emerald-600" />
                            </Button>
                          ) : null}
                          <Button
                            variant="ghost"
                            size="icon"
                            aria-label="Edit payslip"
                            onClick={() => setEditing(p)}
                          >
                            <Pencil className="h-4 w-4" />
                          </Button>
                          <PdfButton disabled={!emp} onDownload={async () => {
                            if (!emp) return;
                            try {
                              await generatePayslipPdf(p, emp);
                            } catch (err) {
                              toast.error(err instanceof Error ? err.message : "Failed to generate PDF");
                            }
                          }} />
                          <DeleteButton
                            deleting={remove.isPending && remove.variables === p.id}
                            onDelete={async () => {
                              const msg = p.transaction_id
                                ? `Delete payslip ${p.code}? The linked Salary expense will also be removed.`
                                : `Delete payslip ${p.code}?`;
                              if (!window.confirm(msg)) return;
                              try {
                                await remove.mutateAsync(p.id);
                                toast.success("Payslip deleted");
                              } catch (err) {
                                toast.error(err instanceof Error ? err.message : "Failed to delete");
                              }
                            }}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
                {rowsInMonth.length > 0 ? (
                  <TableRow className="bg-muted/30">
                    <TableCell colSpan={4} className="text-right font-medium">Totals</TableCell>
                    <TableCell className="text-right">{money(totals.gross)}</TableCell>
                    <TableCell className="text-right">{money(totals.deductions)}</TableCell>
                    <TableCell className="text-right font-semibold">{money(totals.net)}</TableCell>
                    <TableCell colSpan={2} />
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          </QueryState>
        </CardContent>
      </Card>

      <EditPayslipDialog payslip={editing} onOpenChange={(o) => !o && setEditing(null)} />
      <PayNowDialog
        payslip={paying}
        employee={paying ? empById.get(paying.employee_id) ?? null : null}
        onOpenChange={(o) => !o && setPaying(null)}
      />
    </div>
  );
}

function DeleteButton({ deleting, onDelete }: { deleting: boolean; onDelete: () => Promise<void> }) {
  return (
    <Button
      variant="ghost"
      size="icon"
      onClick={onDelete}
      disabled={deleting}
      aria-label="Delete payslip"
      className="text-destructive hover:text-destructive"
    >
      {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
    </Button>
  );
}

function PdfButton({ disabled, onDownload }: { disabled: boolean; onDownload: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="ghost"
      size="icon"
      disabled={disabled || busy}
      aria-label="Download payslip PDF"
      onClick={async () => {
        setBusy(true);
        try { await onDownload(); } finally { setBusy(false); }
      }}
    >
      {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
    </Button>
  );
}
