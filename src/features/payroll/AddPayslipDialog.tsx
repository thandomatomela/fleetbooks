import { useMemo, useState } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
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
import type { PayFrequency, PayslipRow } from "@/types/database";

import { useAccounts } from "@/features/accounts/api";
import { useEmployees } from "@/features/employees/api";

import { FormBody } from "./AddPayslipForm";
import { useCreatePayslip, usePayslips, useUpdatePayslip } from "./api";
import { computePayslip } from "./aggregation";

const lineSchema = z.object({
  label: z.string().min(1, "Label required"),
  amount: z.coerce.number().nonnegative("Must be ≥ 0"),
});

const schema = z
  .object({
    employee_id: z.string().min(1, "Employee is required"),
    period_start: z.string().min(1, "Required"),
    period_end: z.string().min(1, "Required"),
    pay_date: z.string().min(1, "Required"),
    earnings: z.array(lineSchema).min(1, "Add at least one earnings line"),
    manual_deductions: z.array(lineSchema),
    apply_paye: z.boolean(),
    apply_uif: z.boolean(),
    age: z.string(),
    status: z.enum(["Draft", "Issued", "Paid"]),
    account_id: z.string(),
    notes: z.string(),
  })
  .refine((v) => v.period_end >= v.period_start, {
    message: "Period end must be on or after start",
    path: ["period_end"],
  });

type FormValues = z.infer<typeof schema>;

const NONE_ACCOUNT = "__none__";

function isoToday(): string {
  return new Date().toISOString().slice(0, 10);
}

function firstOfThisMonth(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
}

function lastOfThisMonth(): string {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() + 1, 0).toISOString().slice(0, 10);
}

const BLANK = (): FormValues => ({
  employee_id: "",
  period_start: firstOfThisMonth(),
  period_end: lastOfThisMonth(),
  pay_date: isoToday(),
  earnings: [{ label: "Basic", amount: 0 }],
  manual_deductions: [],
  apply_paye: false,
  apply_uif: true,
  age: "",
  status: "Draft",
  account_id: NONE_ACCOUNT,
  notes: "",
});

function rowToValues(row: PayslipRow): FormValues {
  const manual = (row.deductions ?? []).filter((l) => !l.auto);
  return {
    employee_id: row.employee_id,
    period_start: row.period_start,
    period_end: row.period_end,
    pay_date: row.pay_date,
    earnings: row.earnings.length > 0 ? row.earnings : [{ label: "Basic", amount: 0 }],
    manual_deductions: manual,
    apply_paye: row.apply_paye,
    apply_uif: row.apply_uif,
    age: "",
    status: row.status,
    account_id: row.account_id ?? NONE_ACCOUNT,
    notes: row.notes ?? "",
  };
}

export function AddPayslipDialog() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2">
          <Plus className="h-4 w-4" /> Add payslip
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Add payslip</DialogTitle>
        </DialogHeader>
        {open ? <PayslipForm mode="create" onDone={() => setOpen(false)} /> : null}
      </DialogContent>
    </Dialog>
  );
}

export interface EditPayslipDialogProps {
  payslip: PayslipRow | null;
  onOpenChange: (open: boolean) => void;
}

export function EditPayslipDialog({ payslip, onOpenChange }: EditPayslipDialogProps) {
  return (
    <Dialog open={!!payslip} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit payslip {payslip?.code ?? ""}</DialogTitle>
        </DialogHeader>
        {payslip ? (
          <PayslipForm mode="edit" payslip={payslip} onDone={() => onOpenChange(false)} />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

type PayslipFormProps =
  | { mode: "create"; onDone: () => void }
  | { mode: "edit"; payslip: PayslipRow; onDone: () => void };

function PayslipForm(props: PayslipFormProps) {
  const employees = useEmployees();
  const accounts = useAccounts();
  const create = useCreatePayslip();
  const update = useUpdatePayslip();

  const activeEmployees = useMemo(
    () => (employees.data ?? []).filter((e) => e.status === "Active"),
    [employees.data],
  );
  const activeAccounts = useMemo(
    () => (accounts.data ?? []).filter((a) => a.is_active),
    [accounts.data],
  );

  // In edit mode the selected employee may now be Inactive; we still want to
  // show them in the picker so the form displays correctly.
  const employeeOptions = useMemo(() => {
    if (props.mode !== "edit") return activeEmployees;
    const current = (employees.data ?? []).find((e) => e.id === props.payslip.employee_id);
    if (!current || current.status === "Active") return activeEmployees;
    return [current, ...activeEmployees];
  }, [activeEmployees, employees.data, props]);

  const initial = props.mode === "edit" ? rowToValues(props.payslip) : BLANK();

  const {
    register,
    handleSubmit,
    control,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: initial,
  });

  const payslips = usePayslips();
  const currentId = props.mode === "edit" ? props.payslip.id : null;

  const earnings = useFieldArray({ control, name: "earnings" });
  const deductions = useFieldArray({ control, name: "manual_deductions" });

  const watched = useWatch({ control });
  const selectedEmployee = useMemo(
    () => employeeOptions.find((e) => e.id === watched.employee_id),
    [employeeOptions, watched.employee_id],
  );
  const frequency: PayFrequency = selectedEmployee?.pay_frequency ?? "Monthly";

  // Latest payslip for this employee, excluding the one currently being edited,
  // so "Copy last payslip" prefills from the true previous pay run.
  const previousForEmployee = useMemo(() => {
    if (!watched.employee_id) return null;
    const candidates = (payslips.data ?? [])
      .filter((p) => p.employee_id === watched.employee_id && p.id !== currentId)
      .sort((a, b) => (a.pay_date < b.pay_date ? 1 : -1));
    return candidates[0] ?? null;
  }, [payslips.data, watched.employee_id, currentId]);

  const onCopyPrevious = previousForEmployee
    ? () => {
        const prev = previousForEmployee;
        setValue("earnings", prev.earnings.length > 0 ? prev.earnings : [{ label: "Basic", amount: 0 }]);
        setValue("manual_deductions", (prev.deductions ?? []).filter((l) => !l.auto));
        setValue("apply_paye", prev.apply_paye);
        setValue("apply_uif", prev.apply_uif);
        toast.success(`Copied from ${prev.code}`);
      }
    : undefined;

  const preview = useMemo(
    () =>
      computePayslip({
        earnings: (watched.earnings ?? []).map((l) => ({
          label: l?.label ?? "",
          amount: Number(l?.amount) || 0,
        })),
        manualDeductions: (watched.manual_deductions ?? []).map((l) => ({
          label: l?.label ?? "",
          amount: Number(l?.amount) || 0,
        })),
        frequency,
        age: watched.age ? Number(watched.age) : undefined,
        applyPaye: !!watched.apply_paye,
        applyUif: !!watched.apply_uif,
      }),
    [watched.earnings, watched.manual_deductions, watched.apply_paye, watched.apply_uif, watched.age, frequency],
  );

  const onSubmit = handleSubmit(async (values) => {
    if (!selectedEmployee) {
      toast.error("Pick an employee");
      return;
    }
    const accountId = values.account_id === NONE_ACCOUNT ? null : values.account_id;
    const sharedFields = {
      employee_id: values.employee_id,
      period_start: values.period_start,
      period_end: values.period_end,
      pay_date: values.pay_date,
      earnings: values.earnings,
      deductions: preview.deductions,
      gross: preview.gross,
      total_deductions: preview.totalDeductions,
      net: preview.net,
      apply_paye: values.apply_paye,
      apply_uif: values.apply_uif,
      status: values.status,
      account_id: accountId,
      notes: values.notes || null,
      employee_label: `${selectedEmployee.code} · ${selectedEmployee.full_name}`,
    };
    try {
      if (props.mode === "create") {
        await create.mutateAsync(sharedFields);
        toast.success(accountId ? "Payslip saved and Salary expense posted" : "Payslip saved");
      } else {
        await update.mutateAsync({
          ...sharedFields,
          id: props.payslip.id,
          code: props.payslip.code,
          existing_transaction_id: props.payslip.transaction_id,
        });
        toast.success("Payslip updated");
      }
      props.onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save payslip");
    }
  });

  return (
    <FormBody
      // FormBody uses an `any`-typed form shape so it can stay in a
      // separate file without dragging FormValues along; the runtime
      // contract is identical.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      register={register as any}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      control={control as any}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      errors={errors as any}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      earnings={earnings as any}
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      deductions={deductions as any}
      activeEmployees={employeeOptions}
      activeAccounts={activeAccounts}
      frequency={frequency}
      preview={preview}
      isSubmitting={isSubmitting}
      onSubmit={onSubmit}
      onCopyPrevious={onCopyPrevious}
      previousCode={previousForEmployee?.code ?? null}
    />
  );
}
