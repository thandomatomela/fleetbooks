import type { FormEventHandler } from "react";
import { Controller } from "react-hook-form";
import type {
  Control,
  FieldErrors,
  UseFieldArrayReturn,
  UseFormRegister,
} from "react-hook-form";
import { Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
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
import type { AccountRow, EmployeeRow, PayFrequency } from "@/types/database";

import type { ComputedPayslip } from "./aggregation";

// The form's value type is local to AddPayslipDialog, so this component takes
// the already-bound hooks and renders UI only.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type AnyFormValues = any;

interface FormBodyProps {
  register: UseFormRegister<AnyFormValues>;
  control: Control<AnyFormValues>;
  errors: FieldErrors<AnyFormValues>;
  earnings: UseFieldArrayReturn<AnyFormValues, "earnings">;
  deductions: UseFieldArrayReturn<AnyFormValues, "manual_deductions">;
  activeEmployees: EmployeeRow[];
  activeAccounts: AccountRow[];
  frequency: PayFrequency;
  preview: ComputedPayslip;
  isSubmitting: boolean;
  onSubmit: FormEventHandler<HTMLFormElement>;
  /** Fires when the user clicks "Copy from previous". Undefined when no prior
   *  payslip exists for the selected employee. */
  onCopyPrevious?: () => void;
  /** Code of the payslip that would be copied, shown in the button label. */
  previousCode?: string | null;
}

const NONE_ACCOUNT = "__none__";

export function FormBody(props: FormBodyProps) {
  const {
    register, control, errors, earnings, deductions,
    activeEmployees, activeAccounts, frequency, preview, isSubmitting, onSubmit,
    onCopyPrevious, previousCode,
  } = props;

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <FormField label="Employee" error={errors.employee_id?.message as string | undefined}>
          <Controller
            control={control}
            name="employee_id"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger><SelectValue placeholder="Select employee" /></SelectTrigger>
                <SelectContent>
                  {activeEmployees.length === 0 ? (
                    <div className="p-2 text-xs text-muted-foreground">No active employees.</div>
                  ) : (
                    activeEmployees.map((e) => (
                      <SelectItem key={e.id} value={e.id}>
                        {e.code} · {e.full_name} · {e.pay_frequency}
                      </SelectItem>
                    ))
                  )}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
        <FormField label="Pay date" error={errors.pay_date?.message as string | undefined}>
          <Input type="date" {...register("pay_date")} />
        </FormField>
        <FormField label="Period start" error={errors.period_start?.message as string | undefined}>
          <Input type="date" {...register("period_start")} />
        </FormField>
        <FormField label="Period end" error={errors.period_end?.message as string | undefined}>
          <Input type="date" {...register("period_end")} />
        </FormField>
      </div>

      {onCopyPrevious ? (
        <div className="flex items-center justify-between rounded-md border border-dashed bg-muted/20 px-3 py-2 text-xs">
          <span className="text-muted-foreground">
            This employee has a previous payslip{previousCode ? ` (${previousCode})` : ""}. Prefill
            earnings, deductions, and PAYE/UIF flags from it?
          </span>
          <Button type="button" variant="outline" size="sm" onClick={onCopyPrevious}>
            Copy from previous
          </Button>
        </div>
      ) : null}

      <LinesEditor
        title="Earnings"
        hint={`Enter the ${frequency.toLowerCase()} earnings lines. Gross = sum.`}
        rows={earnings.fields}
        onAdd={() => earnings.append({ label: "", amount: 0 })}
        onRemove={(i) => earnings.remove(i)}
        fieldName="earnings"
        register={register}
        errors={errors}
      />

      <LinesEditor
        title="Manual deductions"
        hint="Optional: advances, staff purchases, garnishee orders, etc."
        rows={deductions.fields}
        onAdd={() => deductions.append({ label: "", amount: 0 })}
        onRemove={(i) => deductions.remove(i)}
        fieldName="manual_deductions"
        register={register}
        errors={errors}
        allowEmpty
      />

      <div className="grid grid-cols-1 gap-3 rounded-lg border bg-muted/30 p-3 md:grid-cols-3">
        <ToggleField control={control} name="apply_paye" label="Apply PAYE" hint={`SARS 2025/26 brackets, annualised ${frequency.toLowerCase()}.`} />
        <ToggleField control={control} name="apply_uif" label="Apply UIF" hint="1% of gross, capped at R177.12/month." />
        <FormField label="Age (optional)" hint="Needed for 65+/75+ tax rebates.">
          <Input type="number" min={0} max={120} placeholder="e.g. 42" {...register("age")} />
        </FormField>
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <FormField label="Pay from account" hint="Leave unset to save a Draft without posting a Salary expense yet.">
          <Controller
            control={control}
            name="account_id"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value={NONE_ACCOUNT}>— Don't post yet —</SelectItem>
                  {activeAccounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.code} · {a.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
        <FormField label="Status">
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Draft">Draft</SelectItem>
                  <SelectItem value="Issued">Issued</SelectItem>
                  <SelectItem value="Paid">Paid</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
        </FormField>
      </div>

      <FormField label="Notes">
        <Textarea rows={2} placeholder="Optional — shown on the PDF." {...register("notes")} />
      </FormField>

      <div className="rounded-lg border bg-card p-3">
        <div className="mb-2 text-sm font-medium">Summary</div>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm md:grid-cols-4">
          <SummaryRow label="Gross" value={money(preview.gross)} />
          <SummaryRow label="PAYE" value={money(preview.paye)} />
          <SummaryRow label="UIF" value={money(preview.uif)} />
          <SummaryRow label="Manual ded." value={money(preview.manualDeductionsTotal)} />
          <SummaryRow label="Total deductions" value={money(preview.totalDeductions)} />
          <SummaryRow label="Net pay" value={money(preview.net)} bold />
        </div>
      </div>

      <div className="flex justify-end">
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : "Save payslip"}
        </Button>
      </div>
    </form>
  );
}

interface LinesEditorProps {
  title: string;
  hint?: string;
  rows: { id: string }[];
  onAdd: () => void;
  onRemove: (index: number) => void;
  fieldName: "earnings" | "manual_deductions";
  register: UseFormRegister<AnyFormValues>;
  errors: FieldErrors<AnyFormValues>;
  allowEmpty?: boolean;
}

function LinesEditor(props: LinesEditorProps) {
  const { title, hint, rows, onAdd, onRemove, fieldName, register, errors, allowEmpty } = props;
  const arrErr = (errors as Record<string, { message?: string }>)[fieldName];
  return (
    <div className="rounded-lg border p-3">
      <div className="mb-2 flex items-center justify-between">
        <div>
          <div className="text-sm font-medium">{title}</div>
          {hint ? <div className="text-xs text-muted-foreground">{hint}</div> : null}
        </div>
        <Button type="button" variant="outline" size="sm" className="gap-1" onClick={onAdd}>
          <Plus className="h-3.5 w-3.5" /> Add line
        </Button>
      </div>
      {rows.length === 0 ? (
        <div className="text-xs text-muted-foreground">
          {allowEmpty ? "No lines added." : "Add at least one line."}
        </div>
      ) : (
        <div className="space-y-2">
          {rows.map((row, i) => (
            <div key={row.id} className="grid grid-cols-[1fr_140px_auto] gap-2">
              <Input placeholder="Label (e.g. Basic, Commission)" {...register(`${fieldName}.${i}.label` as const)} />
              <Input type="number" step="0.01" placeholder="0.00" {...register(`${fieldName}.${i}.amount` as const)} />
              <Button type="button" variant="ghost" size="icon" onClick={() => onRemove(i)} aria-label="Remove line">
                <Trash2 className="h-4 w-4" />
              </Button>
            </div>
          ))}
        </div>
      )}
      {arrErr?.message ? <div className="mt-2 text-xs text-destructive">{arrErr.message}</div> : null}
    </div>
  );
}

interface ToggleFieldProps {
  control: Control<AnyFormValues>;
  name: "apply_paye" | "apply_uif";
  label: string;
  hint: string;
}

function ToggleField({ control, name, label, hint }: ToggleFieldProps) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field }) => (
        <label className="flex items-start gap-3 cursor-pointer select-none">
          <input
            type="checkbox"
            className="mt-1 h-4 w-4 rounded border-input accent-primary"
            checked={!!field.value}
            onChange={(e) => field.onChange(e.target.checked)}
          />
          <div>
            <div className="text-sm font-medium">{label}</div>
            <div className="text-xs text-muted-foreground">{hint}</div>
          </div>
        </label>
      )}
    />
  );
}

function SummaryRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className={bold ? "font-semibold" : ""}>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div>{value}</div>
    </div>
  );
}
