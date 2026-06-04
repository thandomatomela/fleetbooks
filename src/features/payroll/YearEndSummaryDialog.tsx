import { useMemo, useState } from "react";
import { CalendarRange, Download, FileText, Loader2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { FormField } from "@/components/shared/FormField";
import { QueryState } from "@/components/shared/QueryState";
import { money } from "@/lib/format";

import { useEmployees } from "@/features/employees/api";

import { usePayslips } from "./api";
import { generateYearEndPdf } from "./year-end-pdf";
import {
  aggregateYearEnd,
  buildYearEndCsv,
  currentSaTaxYearStart,
  recentSaTaxYears,
  saTaxYearRange,
} from "./year-end";

function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function YearEndSummaryDialog() {
  const [open, setOpen] = useState(false);
  const [startYear, setStartYear] = useState<number>(() => currentSaTaxYearStart());
  const [pdfBusy, setPdfBusy] = useState(false);

  const payslips = usePayslips();
  const employees = useEmployees();

  const yearOptions = useMemo(() => recentSaTaxYears(5), []);
  const range = useMemo(() => saTaxYearRange(startYear), [startYear]);
  const rows = useMemo(
    () => aggregateYearEnd(payslips.data ?? [], employees.data ?? [], range),
    [payslips.data, employees.data, range],
  );

  const totals = useMemo(
    () =>
      rows.reduce(
        (acc, r) => ({
          gross: acc.gross + r.gross,
          paye:  acc.paye  + r.paye,
          uif:   acc.uif   + r.uif,
          other: acc.other + r.other_deductions,
          net:   acc.net   + r.net,
          count: acc.count + r.payslip_count,
        }),
        { gross: 0, paye: 0, uif: 0, other: 0, net: 0, count: 0 },
      ),
    [rows],
  );

  const handleCsv = () => {
    if (rows.length === 0) { toast.error("No payslips in this tax year"); return; }
    downloadCsv(`payroll-year-end-${range.label.replace("/", "-")}.csv`, buildYearEndCsv(rows));
  };

  const handlePdf = async () => {
    if (rows.length === 0) { toast.error("No payslips in this tax year"); return; }
    setPdfBusy(true);
    try {
      await generateYearEndPdf(rows, range);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not generate PDF");
    } finally {
      setPdfBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <CalendarRange className="h-4 w-4" /> Year-end
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-5xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Year-end payroll summary</DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-[220px_1fr]">
          <FormField label="Tax year">
            <Select value={String(startYear)} onValueChange={(v) => setStartYear(Number(v))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {yearOptions.map((y) => (
                  <SelectItem key={y.label} value={String(Number(y.start.slice(0, 4)))}>{y.label}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <div className="flex items-end text-sm text-muted-foreground">
            {range.start} — {range.end} &nbsp;·&nbsp; {totals.count} payslip(s) across {rows.length} employee(s)
          </div>
        </div>

        <QueryState isLoading={payslips.isLoading} isError={payslips.isError} error={payslips.error}>
          <div className="rounded-md border">
            <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Code</TableHead>
                    <TableHead>Employee</TableHead>
                    <TableHead>Role</TableHead>
                    <TableHead className="text-right"># Slips</TableHead>
                    <TableHead className="text-right">Gross</TableHead>
                    <TableHead className="text-right">PAYE</TableHead>
                    <TableHead className="text-right">UIF</TableHead>
                    <TableHead className="text-right">Other</TableHead>
                    <TableHead className="text-right">Net</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {rows.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={9} className="py-6 text-center text-sm text-muted-foreground">
                        No payslips in the {range.label} tax year.
                      </TableCell>
                    </TableRow>
                  ) : (
                    rows.map((r) => (
                      <TableRow key={r.employee_id}>
                        <TableCell className="font-mono text-xs">{r.employee_code}</TableCell>
                        <TableCell>{r.employee_name}</TableCell>
                        <TableCell className="text-muted-foreground">{r.role}</TableCell>
                        <TableCell className="text-right">{r.payslip_count}</TableCell>
                        <TableCell className="text-right">{money(r.gross)}</TableCell>
                        <TableCell className="text-right">{money(r.paye)}</TableCell>
                        <TableCell className="text-right">{money(r.uif)}</TableCell>
                        <TableCell className="text-right">{money(r.other_deductions)}</TableCell>
                        <TableCell className="text-right font-semibold">{money(r.net)}</TableCell>
                      </TableRow>
                    ))
                  )}
              </TableBody>
            </Table>
          </div>
        </QueryState>

        <div className="grid grid-cols-2 gap-2 rounded-md bg-muted/20 p-3 text-sm md:grid-cols-5">
          <div><span className="text-muted-foreground">Gross:</span> <span className="font-semibold">{money(totals.gross)}</span></div>
          <div><span className="text-muted-foreground">PAYE:</span> <span className="font-semibold">{money(totals.paye)}</span></div>
          <div><span className="text-muted-foreground">UIF:</span> <span className="font-semibold">{money(totals.uif)}</span></div>
          <div><span className="text-muted-foreground">Other:</span> <span className="font-semibold">{money(totals.other)}</span></div>
          <div><span className="text-muted-foreground">Net:</span> <span className="font-semibold">{money(totals.net)}</span></div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Close</Button>
          <Button variant="outline" onClick={handleCsv} disabled={rows.length === 0} className="gap-2">
            <Download className="h-4 w-4" /> CSV
          </Button>
          <Button onClick={handlePdf} disabled={rows.length === 0 || pdfBusy} className="gap-2">
            {pdfBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileText className="h-4 w-4" />}
            PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
