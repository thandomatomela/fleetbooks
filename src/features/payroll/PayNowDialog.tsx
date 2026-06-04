import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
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
import type { EmployeeRow, PayslipRow } from "@/types/database";

import { useAccounts } from "@/features/accounts/api";

import { usePayNow } from "./api";

export interface PayNowDialogProps {
  payslip: PayslipRow | null;
  employee: EmployeeRow | null;
  onOpenChange: (open: boolean) => void;
}

export function PayNowDialog({ payslip, employee, onOpenChange }: PayNowDialogProps) {
  const accounts = useAccounts();
  const payNow = usePayNow();
  const activeAccounts = useMemo(
    () => (accounts.data ?? []).filter((a) => a.is_active),
    [accounts.data],
  );

  const hasTx = !!payslip?.transaction_id;
  const [accountId, setAccountId] = useState("");
  const [payDate, setPayDate] = useState("");

  useEffect(() => {
    if (!payslip) return;
    setAccountId(payslip.account_id ?? "");
    setPayDate(payslip.pay_date ?? new Date().toISOString().slice(0, 10));
  }, [payslip]);

  const canSubmit = hasTx || accountId.length > 0;
  const submitLabel = hasTx ? "Mark as Paid" : "Pay now & post expense";

  const handleSubmit = async () => {
    if (!payslip) return;
    try {
      await payNow.mutateAsync({
        payslip,
        account_id: accountId || undefined,
        pay_date: payDate || undefined,
        employee_label: employee ? `${employee.code} · ${employee.full_name}` : undefined,
      });
      toast.success(hasTx ? "Payslip marked as Paid" : "Payslip paid and Salary expense posted");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to process payment");
    }
  };

  return (
    <Dialog open={!!payslip} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Pay {payslip?.code ?? "payslip"}</DialogTitle>
        </DialogHeader>

        {payslip ? (
          <div className="space-y-3">
            <div className="rounded-md border bg-muted/30 p-3 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Employee</span>
                <span className="font-medium">
                  {employee ? `${employee.code} · ${employee.full_name}` : "—"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Net pay</span>
                <span className="font-semibold">{money(Number(payslip.net))}</span>
              </div>
              <div className="flex justify-between text-xs text-muted-foreground">
                <span>Period</span>
                <span>{payslip.period_start} → {payslip.period_end}</span>
              </div>
            </div>

            {hasTx ? (
              <p className="text-sm text-muted-foreground">
                A Salary expense is already linked to this payslip. Confirming will mark it as
                <span className="font-medium"> Paid</span>.
              </p>
            ) : (
              <>
                <FormField label="Pay from account">
                  <Select value={accountId} onValueChange={setAccountId}>
                    <SelectTrigger><SelectValue placeholder="Select account" /></SelectTrigger>
                    <SelectContent>
                      {activeAccounts.length === 0 ? (
                        <div className="p-2 text-xs text-muted-foreground">No active accounts.</div>
                      ) : (
                        activeAccounts.map((a) => (
                          <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>
                        ))
                      )}
                    </SelectContent>
                  </Select>
                </FormField>
                <FormField label="Pay date">
                  <Input type="date" value={payDate} onChange={(e) => setPayDate(e.target.value)} />
                </FormField>
              </>
            )}
          </div>
        ) : null}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={payNow.isPending}>
            Cancel
          </Button>
          <Button onClick={handleSubmit} disabled={!canSubmit || payNow.isPending}>
            {payNow.isPending ? "Saving…" : submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
