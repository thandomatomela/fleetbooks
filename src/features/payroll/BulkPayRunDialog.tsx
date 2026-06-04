import { useEffect, useMemo, useState } from "react";
import { Users } from "lucide-react";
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
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormField } from "@/components/shared/FormField";
import { money } from "@/lib/format";

import { useAccounts } from "@/features/accounts/api";
import { useEmployees } from "@/features/employees/api";

import { useCreatePayslip } from "./api";
import { computePayslip } from "./aggregation";
import { buildBankCsv, downloadBankCsv, type BankCsvEntry } from "./bank-csv";

const NONE_ACCOUNT = "__none__";

function isoToday(): string { return new Date().toISOString().slice(0, 10); }
function firstOfThisMonth(): string {
  const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
}
function lastOfThisMonth(): string {
  const d = new Date(); return new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10);
}

interface Entry { selected: boolean; basic: string }

export function BulkPayRunDialog() {
  const [open, setOpen] = useState(false);
  const employees = useEmployees();
  const accounts = useAccounts();
  const create = useCreatePayslip();

  const activeEmployees = useMemo(
    () => (employees.data ?? []).filter((e) => e.status === "Active"),
    [employees.data],
  );
  const activeAccounts = useMemo(
    () => (accounts.data ?? []).filter((a) => a.is_active),
    [accounts.data],
  );

  const [periodStart, setPeriodStart] = useState(firstOfThisMonth());
  const [periodEnd,   setPeriodEnd]   = useState(lastOfThisMonth());
  const [payDate,     setPayDate]     = useState(isoToday());
  const [applyPaye,   setApplyPaye]   = useState(false);
  const [applyUif,    setApplyUif]    = useState(true);
  const [accountId,   setAccountId]   = useState(NONE_ACCOUNT);
  const [wantCsv,     setWantCsv]     = useState(true);
  const [entries,     setEntries]     = useState<Record<string, Entry>>({});
  const [busy,        setBusy]        = useState(false);

  // Reinitialise the per-employee grid when the dialog opens or the employee
  // list changes, preserving any typed-in basic amount the user already set.
  useEffect(() => {
    if (!open) return;
    setEntries((prev) => {
      const next: Record<string, Entry> = {};
      for (const e of activeEmployees) {
        next[e.id] = prev[e.id] ?? { selected: true, basic: "" };
      }
      return next;
    });
  }, [open, activeEmployees]);

  const selectedEntries = useMemo(
    () =>
      activeEmployees
        .map((e) => ({ employee: e, entry: entries[e.id] }))
        .filter((r): r is { employee: typeof r.employee; entry: Entry } => !!r.entry && r.entry.selected),
    [activeEmployees, entries],
  );

  const runTotal = useMemo(
    () =>
      selectedEntries.reduce((sum, r) => {
        const basic = Number(r.entry.basic) || 0;
        const p = computePayslip({
          earnings: [{ label: "Basic", amount: basic }],
          manualDeductions: [],
          frequency: r.employee.pay_frequency,
          applyPaye, applyUif,
        });
        return sum + p.net;
      }, 0),
    [selectedEntries, applyPaye, applyUif],
  );

  const runReady = selectedEntries.length > 0 && selectedEntries.every((r) => Number(r.entry.basic) > 0);

  const handleSubmit = async () => {
    if (!runReady) { toast.error("Add a Basic amount for every selected employee"); return; }
    setBusy(true);
    const csvEntries: BankCsvEntry[] = [];
    let successes = 0;
    for (const { employee, entry } of selectedEntries) {
      const basic = Number(entry.basic) || 0;
      const p = computePayslip({
        earnings: [{ label: "Basic", amount: basic }],
        manualDeductions: [],
        frequency: employee.pay_frequency,
        applyPaye, applyUif,
      });
      try {
        await create.mutateAsync({
          employee_id: employee.id,
          period_start: periodStart,
          period_end: periodEnd,
          pay_date: payDate,
          earnings: [{ label: "Basic", amount: basic }],
          deductions: p.deductions,
          gross: p.gross,
          total_deductions: p.totalDeductions,
          net: p.net,
          apply_paye: applyPaye,
          apply_uif: applyUif,
          status: accountId === NONE_ACCOUNT ? "Issued" : "Paid",
          account_id: accountId === NONE_ACCOUNT ? null : accountId,
          notes: null,
          employee_label: `${employee.code} · ${employee.full_name}`,
        });
        successes += 1;
        csvEntries.push({
          reference: `${periodStart}-${employee.code}`,
          beneficiary: employee.full_name,
          bank: employee.bank_name,
          account_number: employee.bank_account_number,
          branch_code: employee.bank_branch_code,
          amount: p.net,
        });
      } catch (err) {
        toast.error(`${employee.code}: ${err instanceof Error ? err.message : "failed"}`);
      }
    }
    if (wantCsv && csvEntries.length > 0) {
      downloadBankCsv(`bank-payments-${payDate}.csv`, buildBankCsv(csvEntries));
    }
    toast.success(`Pay run complete: ${successes}/${selectedEntries.length} payslips created`);
    setBusy(false);
    setOpen(false);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="gap-2">
          <Users className="h-4 w-4" /> Bulk run
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Bulk pay run</DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <FormField label="Period start">
            <Input type="date" value={periodStart} onChange={(e) => setPeriodStart(e.target.value)} />
          </FormField>
          <FormField label="Period end">
            <Input type="date" value={periodEnd} onChange={(e) => setPeriodEnd(e.target.value)} />
          </FormField>
          <FormField label="Pay date">
            <Input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
          </FormField>
        </div>

        <div className="grid grid-cols-1 gap-3 rounded-md border bg-muted/30 p-3 md:grid-cols-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={applyPaye} onChange={(e) => setApplyPaye(e.target.checked)} />
            Apply PAYE
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={applyUif} onChange={(e) => setApplyUif(e.target.checked)} />
            Apply UIF
          </label>
          <FormField label="Pay from account">
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE_ACCOUNT}>— Don't post yet —</SelectItem>
                {activeAccounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="h-4 w-4 accent-primary" checked={wantCsv} onChange={(e) => setWantCsv(e.target.checked)} />
            Download bank CSV after
          </label>
        </div>

        <div className="rounded-md border">
          <div className="grid grid-cols-[auto_1fr_160px_140px] gap-2 border-b bg-muted/30 px-3 py-2 text-xs font-medium text-muted-foreground">
            <span />
            <span>Employee</span>
            <span>Bank account</span>
            <span className="text-right">Basic</span>
          </div>
          {activeEmployees.length === 0 ? (
            <div className="p-6 text-center text-sm text-muted-foreground">No active employees.</div>
          ) : (
            activeEmployees.map((e) => {
              const entry = entries[e.id] ?? { selected: false, basic: "" };
              return (
                <div key={e.id} className="grid grid-cols-[auto_1fr_160px_140px] items-center gap-2 border-b px-3 py-2 last:border-b-0">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-primary"
                    checked={entry.selected}
                    onChange={(ev) =>
                      setEntries((prev) => ({ ...prev, [e.id]: { ...entry, selected: ev.target.checked } }))
                    }
                  />
                  <div>
                    <div className="text-sm font-medium">{e.full_name}</div>
                    <div className="text-xs text-muted-foreground">{e.code} · {e.role} · {e.pay_frequency}</div>
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {e.bank_name
                      ? `${e.bank_name} · ${e.bank_account_number ?? "—"}`
                      : <span className="italic">No bank details</span>}
                  </div>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    className="text-right"
                    value={entry.basic}
                    onChange={(ev) =>
                      setEntries((prev) => ({ ...prev, [e.id]: { ...entry, basic: ev.target.value } }))
                    }
                    disabled={!entry.selected}
                  />
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between rounded-md bg-muted/20 px-3 py-2 text-sm">
          <span>{selectedEntries.length} employee(s) selected</span>
          <span className="font-semibold">Run net total: {money(runTotal)}</span>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={!runReady || busy}>
            {busy ? "Processing…" : `Create ${selectedEntries.length} payslip(s)`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
