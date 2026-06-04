import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { z } from "zod";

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
import { cn } from "@/lib/utils";
import type { VehicleIssueRow } from "@/types/database";
import { INACTIVE_DRIVER_CLASS, isInactiveDriver, useDrivers } from "@/features/drivers/api";
import { useMaintenance } from "@/features/maintenance/api";
import { useTransactions } from "@/features/transactions/api";
import { useVehicles } from "@/features/vehicles/api";

import { useDeleteIssue, useUpdateIssue } from "./api";
import { ISSUE_CATEGORIES, ISSUE_PRIORITIES, ISSUE_STATUSES, SUBCATEGORY_OPTIONS } from "./helpers";

const NONE = "__none__";
const SUBCATEGORY_DATALIST_ID = "issue-edit-subcategory-options";

const schema = z.object({
  title: z.string().min(1, "Title is required"),
  description: z.string().optional().default(""),
  vehicle_id: z.string().min(1, "Vehicle is required"),
  category: z.enum(["Mechanical", "Compliance", "Safety", "Admin", "Other"]),
  subcategory: z.string().optional().default(""),
  priority: z.enum(["Low", "Medium", "High", "Critical"]),
  status: z.enum(["Open", "In Progress", "Resolved", "Cancelled"]),
  reported_date: z.string().min(1),
  due_date: z.string().optional().default(""),
  resolved_date: z.string().optional().default(""),
  resolution_note: z.string().optional().default(""),
  linked_maintenance_id: z.string().optional().default(""),
  linked_transaction_id: z.string().optional().default(""),
  cost_estimate: z
    .string()
    .optional()
    .default("")
    .refine((v) => v === "" || (!isNaN(Number(v)) && Number(v) >= 0), "Must be a positive amount"),
});
type Values = z.infer<typeof schema>;

interface Props {
  issue: VehicleIssueRow;
  onDone: () => void;
}

export function EditIssueForm({ issue, onDone }: Props) {
  const vehicles = useVehicles();
  const drivers = useDrivers();
  const maintenance = useMaintenance();
  const transactions = useTransactions();
  const update = useUpdateIssue();
  const del = useDeleteIssue();

  const seed = (): Values => ({
    title: issue.title,
    description: issue.description ?? "",
    vehicle_id: issue.vehicle_id,
    category: issue.category,
    subcategory: issue.subcategory ?? "",
    priority: issue.priority,
    status: issue.status,
    reported_date: issue.reported_date,
    due_date: issue.due_date ?? "",
    resolved_date: issue.resolved_date ?? "",
    resolution_note: issue.resolution_note ?? "",
    linked_maintenance_id: issue.linked_maintenance_id ?? "",
    linked_transaction_id: issue.linked_transaction_id ?? "",
    cost_estimate: issue.cost_estimate !== null ? String(issue.cost_estimate) : "",
  });

  const { control, register, handleSubmit, watch, reset, formState: { errors, isSubmitting } } =
    useForm<Values>({ resolver: zodResolver(schema), defaultValues: seed() });

  useEffect(() => { reset(seed()); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [issue.id]);
  const status = watch("status");

  const onSubmit = handleSubmit(async (v) => {
    try {
      await update.mutateAsync({
        id: issue.id,
        input: {
          title: v.title.trim(),
          description: v.description?.trim() || null,
          vehicle_id: v.vehicle_id,
          category: v.category,
          subcategory: v.subcategory?.trim() || null,
          priority: v.priority,
          status: v.status,
          reported_date: v.reported_date,
          due_date: v.due_date || null,
          resolved_date: v.status === "Resolved" ? (v.resolved_date || new Date().toISOString().slice(0, 10)) : null,
          resolution_note: v.status === "Resolved" ? (v.resolution_note?.trim() || null) : null,
          linked_maintenance_id: v.linked_maintenance_id || null,
          linked_transaction_id: v.linked_transaction_id || null,
          // Preserve the original snapshot — edits must not rewrite history.
          reported_by_driver_id: issue.reported_by_driver_id,
          cost_estimate: v.cost_estimate ? Number(v.cost_estimate) : null,
        },
      });
      toast.success("Issue updated");
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update issue");
    }
  });

  async function onDelete() {
    if (!window.confirm(`Delete issue ${issue.code}? This also removes its comments and attachments.`)) return;
    try {
      await del.mutateAsync(issue.id);
      toast.success("Issue deleted");
      onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete issue");
    }
  }

  const vehicleOpts = [{ value: "", label: "Select a vehicle…" },
    ...((vehicles.data ?? []).map((v) => ({ value: v.id, label: `${v.code} · ${v.registration}` })))];
  const currentVehicleId = watch("vehicle_id");
  const currentVehicle = (vehicles.data ?? []).find((v) => v.id === currentVehicleId);
  const pegged = currentVehicle?.assigned_driver_id
    ? (drivers.data ?? []).find((d) => d.id === currentVehicle.assigned_driver_id)
    : null;
  const maintOpts = [{ value: "", label: "— None —" },
    ...((maintenance.data ?? [])
      .filter((m) => !watch("vehicle_id") || m.vehicle_id === watch("vehicle_id"))
      .map((m) => ({ value: m.id, label: `${m.code} · ${m.type} · ${m.service_date}` })))];
  const txOpts = [{ value: "", label: "— None —" },
    ...((transactions.data ?? [])
      .filter((t) => !watch("vehicle_id") || t.vehicle_id === watch("vehicle_id"))
      .slice(0, 200)
      .map((t) => ({ value: t.id, label: `${t.code} · ${t.tx_date} · ${t.category}` })))];

  return (
    <form onSubmit={onSubmit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div className="md:col-span-2">
        <FormField label="Title" error={errors.title?.message}>
          <Input {...register("title")} />
        </FormField>
      </div>
      <div className="md:col-span-2">
        <FormField label="Description">
          <Textarea rows={3} {...register("description")} />
        </FormField>
      </div>

      <IssueSelect control={control} name="vehicle_id" label="Vehicle" options={vehicleOpts} error={errors.vehicle_id?.message} />
      <FormField label="Driver" hint="Pegged to the selected vehicle.">
        <Input
          readOnly
          value={pegged ? `${pegged.code} · ${pegged.full_name}${isInactiveDriver(pegged) ? " (inactive)" : ""}` : currentVehicleId ? "No driver assigned to this vehicle" : "—"}
          className={cn("bg-muted/40", isInactiveDriver(pegged) && INACTIVE_DRIVER_CLASS)}
        />
      </FormField>
      <IssueSelect control={control} name="category" label="Category"
        options={ISSUE_CATEGORIES.map((c) => ({ value: c, label: c }))} />
      <FormField label="Subcategory" hint="Pick a suggestion or type your own.">
        <Input list={SUBCATEGORY_DATALIST_ID} placeholder="e.g. Engine, Suspension…" {...register("subcategory")} />
        <datalist id={SUBCATEGORY_DATALIST_ID}>
          {(SUBCATEGORY_OPTIONS[watch("category")] ?? []).map((s) => <option key={s} value={s} />)}
        </datalist>
      </FormField>
      <IssueSelect control={control} name="priority" label="Priority"
        options={ISSUE_PRIORITIES.map((p) => ({ value: p, label: p }))} />
      <IssueSelect control={control} name="status" label="Status"
        options={ISSUE_STATUSES.map((s) => ({ value: s, label: s }))} />

      <FormField label="Reported date" error={errors.reported_date?.message}>
        <Input type="date" {...register("reported_date")} />
      </FormField>
      <FormField label="Due date">
        <Input type="date" {...register("due_date")} />
      </FormField>

      <FormField
        label="Cost estimate (R)"
        hint="Optional. Planning figure — actual cost comes from linked maintenance."
        error={errors.cost_estimate?.message}
      >
        <Input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00" {...register("cost_estimate")} />
      </FormField>

      {status === "Resolved" ? (
        <>
          <FormField label="Resolved date" hint="Defaults to today if left blank.">
            <Input type="date" {...register("resolved_date")} />
          </FormField>
          <div />
          <div className="md:col-span-2">
            <FormField label="Resolution note" hint="What was done, by whom. Optional but recommended.">
              <Textarea rows={2} {...register("resolution_note")} />
            </FormField>
          </div>
          <IssueSelect control={control} name="linked_maintenance_id" label="Linked maintenance job" options={maintOpts} />
          <IssueSelect control={control} name="linked_transaction_id" label="Linked transaction" options={txOpts} />
        </>
      ) : null}

      <div className="flex items-center justify-between md:col-span-2">
        <Button type="button" variant="destructive" size="sm" onClick={onDelete} disabled={del.isPending}>
          {del.isPending ? "Deleting…" : "Delete issue"}
        </Button>
        <Button type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

interface IssueSelectProps {
  control: ReturnType<typeof useForm<Values>>["control"];
  name: keyof Values;
  label: string;
  options: { value: string; label: string }[];
  error?: string;
}

function IssueSelect({ control, name, label, options, error }: IssueSelectProps) {
  return (
    <FormField label={label} error={error}>
      <Controller
        control={control}
        name={name}
        render={({ field }) => {
          const raw = String(field.value ?? "");
          const value = raw === "" ? NONE : raw;
          return (
            <Select value={value} onValueChange={(v) => field.onChange(v === NONE ? "" : v)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                {options.map((o) => {
                  const v = o.value === "" ? NONE : o.value;
                  return (<SelectItem key={v} value={v}>{o.label}</SelectItem>);
                })}
              </SelectContent>
            </Select>
          );
        }}
      />
    </FormField>
  );
}
