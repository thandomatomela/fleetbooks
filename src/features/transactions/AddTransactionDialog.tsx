import { useEffect, useState } from "react";
import { useForm, Controller, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus } from "lucide-react";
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import type { TransactionRow } from "@/types/database";
import { useAccounts } from "@/features/accounts/api";
import { INACTIVE_DRIVER_CLASS, isInactiveDriver, useDrivers } from "@/features/drivers/api";
import { useVehicles } from "@/features/vehicles/api";
import { useAppSettings } from "@/features/settings/api";

import { useCreateTransaction, useUpdateTransaction } from "./api";
import { LOAN_CATEGORIES, categoriesFor } from "./categories";

const NONE = "__none__";

const schema = z
  .object({
    tx_date: z.string().min(1, "Date is required"),
    type: z.enum(["Income", "Expense"]),
    category: z.string().min(1, "Category is required"),
    amount: z.coerce.number().positive("Amount must be > 0"),
    account_id: z.string().min(1, "Account is required"),
    vehicle_id: z.string(),
    driver_id: z.string(),
    note: z.string(),
  })
  .refine(
    (data) => !LOAN_CATEGORIES.has(data.category) || data.driver_id !== NONE,
    { message: "Driver is required for loan transactions", path: ["driver_id"] },
  );

type FormValues = z.infer<typeof schema>;

interface Props {
  value?: TransactionRow;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function rowToValues(row: TransactionRow): FormValues {
  return {
    tx_date: row.tx_date,
    type: row.type,
    category: row.category,
    amount: Number(row.amount),
    account_id: row.account_id,
    vehicle_id: row.vehicle_id ?? NONE,
    driver_id: row.driver_id ?? NONE,
    note: row.note ?? "",
  };
}

const BLANK = (): FormValues => ({
  tx_date: new Date().toISOString().slice(0, 10),
  type: "Income",
  category: "Rental Payment",
  amount: 0,
  account_id: "",
  vehicle_id: NONE,
  driver_id: NONE,
  note: "",
});

export function AddTransactionDialog({ value, open: openProp, onOpenChange }: Props) {
  const isEdit = !!value;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const vehicles = useVehicles();
  const drivers = useDrivers();
  const accounts = useAccounts();
  const create = useCreateTransaction();
  const update = useUpdateTransaction();

  const activeAccounts = (accounts.data ?? []).filter((a) => a.is_active);

  const {
    register,
    handleSubmit,
    reset,
    control,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: value ? rowToValues(value) : BLANK(),
  });

  const settings = useAppSettings();
  const typeValue = useWatch({ control, name: "type" });
  const currentCategory = useWatch({ control, name: "category" });
  const baseCategories = categoriesFor(typeValue);
  const customCategories =
    typeValue === "Income"
      ? settings.data?.custom_income_categories ?? []
      : settings.data?.custom_expense_categories ?? [];
  const mergedBase = [...baseCategories, ...customCategories.filter((c) => !baseCategories.includes(c))];
  const categoryOptions =
    currentCategory && !mergedBase.includes(currentCategory)
      ? [currentCategory, ...mergedBase]
      : mergedBase;

  useEffect(() => {
    if (open) reset(value ? rowToValues(value) : BLANK());
  }, [open, value, reset]);

  const currentAccount = useWatch({ control, name: "account_id" });
  useEffect(() => {
    if (!open || isEdit) return;
    if (currentAccount) return;
    const first = activeAccounts[0] ?? accounts.data?.[0];
    if (first) setValue("account_id", first.id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, accounts.data, currentAccount]);

  // Auto-link vehicle ↔ driver based on the current assignment, but never
  // overwrite a value the user has already set.
  const currentVehicle = useWatch({ control, name: "vehicle_id" });
  const currentDriver = useWatch({ control, name: "driver_id" });
  useEffect(() => {
    if (!currentVehicle || currentVehicle === NONE) return;
    if (currentDriver && currentDriver !== NONE) return;
    const v = (vehicles.data ?? []).find((x) => x.id === currentVehicle);
    if (v?.assigned_driver_id) {
      setValue("driver_id", v.assigned_driver_id, { shouldValidate: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentVehicle, vehicles.data]);

  useEffect(() => {
    if (!currentDriver || currentDriver === NONE) return;
    if (currentVehicle && currentVehicle !== NONE) return;
    const assigned = (vehicles.data ?? []).filter((v) => v.assigned_driver_id === currentDriver);
    const only = assigned.length === 1 ? assigned[0] : undefined;
    if (only) {
      setValue("vehicle_id", only.id, { shouldValidate: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentDriver, vehicles.data]);

  const onSubmit = handleSubmit(async (values) => {
    const payload = {
      tx_date: values.tx_date,
      type: values.type,
      category: values.category,
      amount: values.amount,
      account_id: values.account_id,
      vehicle_id: values.vehicle_id === NONE ? null : values.vehicle_id,
      driver_id: values.driver_id === NONE ? null : values.driver_id,
      note: values.note || null,
    };
    try {
      if (isEdit && value) {
        await update.mutateAsync({ id: value.id, input: payload });
        toast.success("Transaction updated");
      } else {
        await create.mutateAsync(payload);
        toast.success("Transaction saved");
      }
      reset(BLANK());
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save transaction");
    }
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? null : (
        <DialogTrigger asChild>
          <Button className="gap-2">
            <Plus className="h-4 w-4" /> Add transaction
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit transaction" : "Add income or expense"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <Field label="Date" error={errors.tx_date?.message}>
            <Input type="date" {...register("tx_date")} />
          </Field>

          <Field label="Type">
            <Controller
              control={control}
              name="type"
              render={({ field }) => (
                <Select
                  value={field.value}
                  onValueChange={(next) => {
                    field.onChange(next);
                    const list = categoriesFor(next as "Income" | "Expense");
                    setValue("category", list[0] ?? "", { shouldValidate: true });
                  }}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Income">Income</SelectItem>
                    <SelectItem value="Expense">Expense</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          <Field
            label="Category"
            error={errors.category?.message}
            hint={
              currentCategory === "Loan Repayment"
                ? "Will apply against the driver's open loans (oldest first)."
                : currentCategory === "Loan"
                  ? "Will create a new loan record for the selected driver."
                  : undefined
            }
          >
            <Controller
              control={control}
              name="category"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue placeholder="Select a category" /></SelectTrigger>
                  <SelectContent>
                    {categoryOptions.map((c) => (
                      <SelectItem key={c} value={c}>{c}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          <Field label="Amount (ZAR)" error={errors.amount?.message}>
            <Input type="number" step="0.01" {...register("amount")} />
          </Field>

          <Field label="Account" error={errors.account_id?.message}>
            <Controller
              control={control}
              name="account_id"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue placeholder="Select an account" /></SelectTrigger>
                  <SelectContent>
                    {activeAccounts.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.name} · {a.kind}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          <Field label="Vehicle (optional)">
            <Controller
              control={control}
              name="vehicle_id"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>No vehicle</SelectItem>
                    {(vehicles.data ?? []).map((v) => (
                      <SelectItem key={v.id} value={v.id}>
                        {v.code} · {v.make} {v.model}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          <Field
            label={LOAN_CATEGORIES.has(currentCategory) ? "Driver (required)" : "Driver (optional)"}
            error={errors.driver_id?.message}
          >
            <Controller
              control={control}
              name="driver_id"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={NONE}>No driver</SelectItem>
                    {(drivers.data ?? []).map((d) => (
                      <SelectItem
                        key={d.id}
                        value={d.id}
                        className={isInactiveDriver(d) ? INACTIVE_DRIVER_CLASS : undefined}
                      >
                        {d.full_name}
                        {isInactiveDriver(d) ? " (inactive)" : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </Field>

          <div className="md:col-span-2">
            <Field label="Notes">
              <Textarea placeholder="Optional notes" {...register("note")} />
            </Field>
          </div>

          <div className="flex justify-end md:col-span-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : isEdit ? "Save changes" : "Save transaction"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  label,
  error,
  hint,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}
