import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { ArrowRight, Banknote } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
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
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/FormField";
import { money } from "@/lib/format";

import { useAccountBalances, useDepositCashToBank } from "./api";

const schema = z.object({
  from_account_id: z.string().min(1, "Pick a cash account"),
  to_account_id: z.string().min(1, "Pick a bank account"),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  tx_date: z.string().min(1, "Date is required"),
  note: z.string(),
});

type FormValues = z.infer<typeof schema>;

const BLANK = (): FormValues => ({
  from_account_id: "",
  to_account_id: "",
  amount: 0,
  tx_date: new Date().toISOString().slice(0, 10),
  note: "",
});

export function DepositCashDialog() {
  const [open, setOpen] = useState(false);
  const balances = useAccountBalances();
  const deposit = useDepositCashToBank();

  const { cashAccounts, bankAccounts } = useMemo(() => {
    const rows = balances.data.filter((b) => b.account.is_active);
    return {
      cashAccounts: rows.filter((b) => b.account.kind === "Cash"),
      bankAccounts: rows.filter((b) => b.account.kind === "Bank"),
    };
  }, [balances.data]);

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: BLANK(),
  });

  useEffect(() => {
    if (open) reset(BLANK());
  }, [open, reset]);

  const fromId = useWatch({ control, name: "from_account_id" });
  const cashBalance = useMemo(() => {
    const match = cashAccounts.find((b) => b.account.id === fromId);
    return match?.expectedBalance ?? 0;
  }, [cashAccounts, fromId]);

  const onSubmit = handleSubmit(async (values) => {
    if (values.amount > cashBalance + 0.005) {
      toast.error(`Amount exceeds available cash balance of ${money(cashBalance)}.`);
      return;
    }
    try {
      await deposit.mutateAsync({
        from_account_id: values.from_account_id,
        to_account_id: values.to_account_id,
        amount: values.amount,
        tx_date: values.tx_date,
        note: values.note ? values.note : null,
      });
      toast.success(`Moved ${money(values.amount)} from cash to bank`);
      reset(BLANK());
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Deposit failed");
    }
  });

  const disabled = cashAccounts.length === 0 || bankAccounts.length === 0;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary" className="gap-2" disabled={disabled}>
          <Banknote className="h-4 w-4" /> Deposit cash to bank
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Deposit cash to bank</DialogTitle>
        </DialogHeader>
        {disabled ? (
          <p className="text-sm text-muted-foreground">
            You need at least one active Cash account and one active Bank account to record a deposit.
          </p>
        ) : (
          <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
            <FormField label="From (cash)" error={errors.from_account_id?.message}>
              <Controller
                control={control}
                name="from_account_id"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger><SelectValue placeholder="Pick a cash account" /></SelectTrigger>
                    <SelectContent>
                      {cashAccounts.map((b) => (
                        <SelectItem key={b.account.id} value={b.account.id}>
                          {b.account.name} — {money(b.expectedBalance)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
            <FormField label="To (bank)" error={errors.to_account_id?.message}>
              <Controller
                control={control}
                name="to_account_id"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger><SelectValue placeholder="Pick a bank account" /></SelectTrigger>
                    <SelectContent>
                      {bankAccounts.map((b) => (
                        <SelectItem key={b.account.id} value={b.account.id}>
                          {b.account.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
            <FormField
              label="Amount"
              error={errors.amount?.message}
              hint={fromId ? `Available cash: ${money(cashBalance)}` : undefined}
            >
              <div className="flex gap-2">
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder="0.00"
                  {...register("amount")}
                />
                <Button
                  type="button"
                  variant="outline"
                  disabled={!fromId || cashBalance <= 0}
                  onClick={() =>
                    setValue("amount", Number(cashBalance.toFixed(2)), {
                      shouldValidate: true,
                    })
                  }
                >
                  Use all
                </Button>
              </div>
            </FormField>
            <FormField label="Date" error={errors.tx_date?.message}>
              <Input type="date" {...register("tx_date")} />
            </FormField>
            <div className="md:col-span-2">
              <FormField label="Note">
                <Textarea
                  placeholder="Optional — e.g. bank reference, slip number"
                  {...register("note")}
                />
              </FormField>
            </div>
            <div className="flex items-center justify-between md:col-span-2">
              <p className="flex items-center gap-1 text-xs text-muted-foreground">
                <ArrowRight className="h-3 w-3" />
                Posts a paired expense + income at category "Transfer" so it
                doesn't double-count in Money In / Out.
              </p>
              <Button type="submit" disabled={isSubmitting || deposit.isPending}>
                {isSubmitting || deposit.isPending ? "Depositing…" : "Deposit"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
