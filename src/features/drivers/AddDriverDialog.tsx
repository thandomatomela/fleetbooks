import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Info, Plus } from "lucide-react";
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
import type { DriverRow } from "@/types/database";
import { useTransactions } from "@/features/transactions/api";
import { paidInCurrentPeriod, paymentStatus } from "@/features/drivers/payment-logic";

import { useCreateDriver, useUpdateDriver } from "./api";

// This dialog only creates / edits Rental drivers. Salaried drivers are
// managed end-to-end from the Employees tab (the backing driver row is
// auto-created and kept in sync with the employee record).
const schema = z.object({
  full_name: z.string().min(1, "Name is required"),
  phone: z.string(),
  email: z.string().email("Invalid email").or(z.literal("")),
  id_number: z.string(),
  status: z.enum(["Active", "Pending", "Suspended", "Inactive"]),
  rating: z.enum(["Good", "Watch", "High Risk"]),
  deposit_balance: z.coerce.number().min(0),
  loan_balance: z.coerce.number().min(0),
  join_date: z.string().min(1, "Join date is required"),
  // Payment schedule. Empty string = not configured.
  payment_frequency: z.enum(["", "Weekly", "Fortnightly", "Monthly"]),
  payment_day: z.string(), // validated against frequency below
  payment_amount: z.string(),
  grace_hours: z.coerce.number().int().min(0).max(168),
  notes: z.string(),
}).superRefine((v, ctx) => {
  if (v.payment_frequency === "") return;
  const day = Number(v.payment_day);
  if (!v.payment_day.trim() || Number.isNaN(day)) {
    ctx.addIssue({ code: "custom", path: ["payment_day"], message: "Required when a frequency is set" });
    return;
  }
  const max = v.payment_frequency === "Monthly" ? 31 : 7;
  if (day < 1 || day > max) {
    ctx.addIssue({
      code: "custom", path: ["payment_day"],
      message: v.payment_frequency === "Monthly"
        ? "Day must be 1–31"
        : "Day must be 1–7 (Mon=1, Sun=7)",
    });
  }
  if (v.payment_amount.trim() && Number(v.payment_amount) <= 0) {
    ctx.addIssue({ code: "custom", path: ["payment_amount"], message: "Must be greater than 0" });
  }
});

type FormValues = z.infer<typeof schema>;

interface Props {
  value?: DriverRow;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function rowToValues(row: DriverRow): FormValues {
  return {
    full_name: row.full_name,
    phone: row.phone ?? "",
    email: row.email ?? "",
    id_number: row.id_number ?? "",
    status: row.status,
    rating: row.rating,
    deposit_balance: Number(row.deposit_balance),
    loan_balance: Number(row.loan_balance),
    join_date: row.join_date,
    payment_frequency: row.payment_frequency ?? "",
    payment_day: row.payment_day != null ? String(row.payment_day) : "",
    payment_amount: row.payment_amount != null ? String(row.payment_amount) : "",
    grace_hours: row.grace_hours ?? 12,
    notes: row.notes ?? "",
  };
}

const BLANK = (): FormValues => ({
  full_name: "",
  phone: "",
  email: "",
  id_number: "",
  status: "Pending",
  rating: "Good",
  deposit_balance: 0,
  loan_balance: 0,
  join_date: new Date().toISOString().slice(0, 10),
  payment_frequency: "",
  payment_day: "",
  payment_amount: "",
  grace_hours: 12,
  notes: "",
});

export function AddDriverDialog({ value, open: openProp, onOpenChange }: Props) {
  const isEdit = !!value;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const create = useCreateDriver();
  const update = useUpdateDriver();
  const transactions = useTransactions();

  const isSalariedEdit = isEdit && value?.type === "Salaried";

  // Current-period payment status for this driver (edit mode only). Used to
  // render a compact banner with paid / outstanding figures so the operator
  // can see at a glance whether the driver still owes money for the period.
  const periodStatus = (() => {
    if (!isEdit || !value || value.type !== "Rental") return null;
    if (!value.payment_frequency || value.payment_day == null) return null;
    const now = new Date();
    const paid = paidInCurrentPeriod(value, transactions.data ?? [], now);
    return paymentStatus(value, paid, now);
  })();

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: value ? rowToValues(value) : BLANK(),
  });

  const frequency = watch("payment_frequency");
  const hasSchedule = frequency !== "";

  useEffect(() => {
    if (open) reset(value ? rowToValues(value) : BLANK());
  }, [open, value, reset]);

  const onSubmit = handleSubmit(async (values) => {
    const hasSchedule = values.payment_frequency !== "";
    const payload = {
      full_name: values.full_name,
      phone: values.phone || null,
      email: values.email || null,
      id_number: values.id_number.trim() || null,
      status: values.status,
      rating: values.rating,
      type: "Rental" as const,
      employee_id: null,
      deposit_balance: values.deposit_balance,
      loan_balance: values.loan_balance,
      join_date: values.join_date,
      payment_frequency: hasSchedule ? (values.payment_frequency as "Weekly" | "Fortnightly" | "Monthly") : null,
      payment_day: hasSchedule ? Number(values.payment_day) : null,
      payment_amount: hasSchedule && values.payment_amount.trim() ? Number(values.payment_amount) : null,
      grace_hours: values.grace_hours,
      notes: values.notes || null,
    };
    try {
      if (isEdit && value) {
        await update.mutateAsync({ id: value.id, input: payload });
        toast.success("Driver updated");
      } else {
        await create.mutateAsync(payload);
        toast.success("Driver added");
      }
      reset(BLANK());
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save driver");
    }
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? null : (
        <DialogTrigger asChild>
          <Button className="gap-2">
            <Plus className="h-4 w-4" /> Add rental driver
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit driver" : "Add rental driver"}</DialogTitle>
        </DialogHeader>
        {isSalariedEdit ? (
          <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
            <Info className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              This driver is <strong>salaried</strong> and is managed from the{" "}
              <strong>Employees</strong> tab. Edit name, contact, and pay details on the
              linked employee record — they stay in sync automatically.
            </div>
          </div>
        ) : null}
        {periodStatus && periodStatus.tone !== "none" ? (
          <PeriodStatusBanner status={periodStatus} />
        ) : null}
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <FormField label="Full name" error={errors.full_name?.message}>
              <Input placeholder="John Dlamini" {...register("full_name")} />
            </FormField>
          </div>
          <FormField label="Phone">
            <Input placeholder="+27 82 000 0000" {...register("phone")} />
          </FormField>
          <FormField label="Email" error={errors.email?.message}>
            <Input type="email" placeholder="john@example.com" {...register("email")} />
          </FormField>
          <FormField label="ID number" hint="SA ID or passport">
            <Input placeholder="9001015800087" {...register("id_number")} />
          </FormField>
          <FormField label="Status">
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="Suspended">Suspended</SelectItem>
                    <SelectItem value="Inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField label="Rating">
            <Controller
              control={control}
              name="rating"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Good">Good</SelectItem>
                    <SelectItem value="Watch">Watch</SelectItem>
                    <SelectItem value="High Risk">High Risk</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField label="Deposit balance (ZAR)" error={errors.deposit_balance?.message}>
            <Input type="number" step="0.01" {...register("deposit_balance")} />
          </FormField>
          <FormField
            label={isEdit ? "Loan balance (ZAR)" : "Initial loan balance (ZAR)"}
            error={errors.loan_balance?.message}
            hint={
              isEdit
                ? "Managed via the Loans tab"
                : "If > 0, a matching loan record will be created automatically"
            }
          >
            <Input
              type="number"
              step="0.01"
              disabled={isEdit}
              {...register("loan_balance")}
            />
          </FormField>
          <FormField label="Join date" error={errors.join_date?.message}>
            <Input type="date" {...register("join_date")} />
          </FormField>

          {/* Rental payment schedule. Optional — leave frequency as "Not set"
              to skip overdue-detection for this driver. */}
          <div className="md:col-span-2 mt-2 rounded-md border border-border/60 p-3">
            <div className="mb-2 text-sm font-medium">Rental payment schedule</div>
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <FormField label="Frequency" hint="When rent is due">
                <Controller
                  control={control}
                  name="payment_frequency"
                  render={({ field }) => (
                    <Select
                      value={field.value === "" ? "none" : field.value}
                      onValueChange={(v) => field.onChange(v === "none" ? "" : v)}
                    >
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not set</SelectItem>
                        <SelectItem value="Weekly">Weekly</SelectItem>
                        <SelectItem value="Fortnightly">Fortnightly</SelectItem>
                        <SelectItem value="Monthly">Monthly</SelectItem>
                      </SelectContent>
                    </Select>
                  )}
                />
              </FormField>
              <FormField
                label={frequency === "Monthly" ? "Day of month (1–31)" : "Day of week (1=Mon, 7=Sun)"}
                error={errors.payment_day?.message}
              >
                <Input
                  type="number"
                  min={1}
                  max={frequency === "Monthly" ? 31 : 7}
                  disabled={!hasSchedule}
                  {...register("payment_day")}
                />
              </FormField>
              <FormField
                label="Expected rent (ZAR)"
                error={errors.payment_amount?.message}
                hint="Optional — enables underpayment detection"
              >
                <Input
                  type="number"
                  step="0.01"
                  min={0}
                  disabled={!hasSchedule}
                  {...register("payment_amount")}
                />
              </FormField>
              <FormField
                label="Grace period (hours)"
                error={errors.grace_hours?.message}
                hint="Hours after due date before flagging overdue"
              >
                <Input type="number" min={0} max={168} {...register("grace_hours")} />
              </FormField>
            </div>
          </div>

          <div className="md:col-span-2">
            <FormField label="Notes">
              <Textarea placeholder="Optional notes" {...register("notes")} />
            </FormField>
          </div>
          <div className="flex justify-end md:col-span-2">
            <Button type="submit" disabled={isSubmitting || isSalariedEdit}>
              {isSubmitting ? "Saving…" : isEdit ? "Save changes" : "Save driver"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Compact banner shown in the edit dialog summarising the current billing
 * period's payment status. Colour-codes the border / background by tone:
 *   - paid \u2192 emerald, overdue \u2192 red, partial \u2192 orange, due-soon \u2192 amber, upcoming \u2192 slate.
 */
function PeriodStatusBanner({ status }: { status: ReturnType<typeof paymentStatus> }) {
  const palette = {
    paid: "border-emerald-200 bg-emerald-50 text-emerald-900",
    partial: "border-orange-300 bg-orange-50 text-orange-900",
    overdue: "border-red-300 bg-red-50 text-red-900",
    "due-soon": "border-amber-200 bg-amber-50 text-amber-900",
    upcoming: "border-slate-200 bg-slate-50 text-slate-900",
    none: "border-slate-200 bg-slate-50 text-slate-900",
  }[status.tone];
  return (
    <div className={`flex items-start gap-2 rounded-md border p-3 text-sm ${palette}`}>
      <Info className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <div className="font-medium">{status.label}</div>
        <div className="text-xs opacity-90">{status.detail}</div>
      </div>
    </div>
  );
}
