import { useEffect, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Plus } from "lucide-react";
import { z } from "zod";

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
import { cn } from "@/lib/utils";
import type { IssueCategory, IssuePriority, IssueStatus } from "@/types/database";
import { INACTIVE_DRIVER_CLASS, isInactiveDriver, useDrivers } from "@/features/drivers/api";
import { useVehicles } from "@/features/vehicles/api";

import { useCreateIssue } from "./api";
import { ISSUE_CATEGORIES, ISSUE_PRIORITIES, ISSUE_STATUSES, SUBCATEGORY_OPTIONS, todayIso } from "./helpers";

const NONE = "__none__";
const SUBCATEGORY_DATALIST_ID = "issue-subcategory-options";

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
  cost_estimate: z
    .string()
    .optional()
    .default("")
    .refine((v) => v === "" || (!isNaN(Number(v)) && Number(v) >= 0), "Must be a positive amount"),
});

type Values = z.infer<typeof schema>;

interface Props {
  /** Pre-select a vehicle when launching from a vehicle-scoped surface. */
  defaultVehicleId?: string;
  defaultTitle?: string;
  defaultCategory?: IssueCategory;
  defaultPriority?: IssuePriority;
  defaultDueDate?: string;
  /** Render the trigger the caller supplies instead of the default button. */
  trigger?: React.ReactNode;
}

export function AddIssueDialog({
  defaultVehicleId,
  defaultTitle,
  defaultCategory,
  defaultPriority,
  defaultDueDate,
  trigger,
}: Props = {}) {
  const [open, setOpen] = useState(false);
  const vehicles = useVehicles();
  const drivers = useDrivers();
  const create = useCreateIssue();

  const blank = (): Values => ({
    title: defaultTitle ?? "",
    description: "",
    vehicle_id: defaultVehicleId ?? "",
    category: (defaultCategory ?? "Mechanical") as IssueCategory,
    subcategory: "",
    priority: (defaultPriority ?? "Medium") as IssuePriority,
    status: "Open" as IssueStatus,
    reported_date: todayIso(),
    due_date: defaultDueDate ?? "",
    cost_estimate: "",
  });

  const { control, register, handleSubmit, reset, formState: { errors, isSubmitting } } =
    useForm<Values>({ resolver: zodResolver(schema), defaultValues: blank() });

  useEffect(() => {
    if (open) reset(blank());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultVehicleId, defaultTitle, defaultCategory, defaultPriority, defaultDueDate]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      // Snapshot the currently-assigned driver so reassignments don't
      // retroactively change who "reported" this issue in analytics.
      const reportedBy =
        (vehicles.data ?? []).find((v) => v.id === values.vehicle_id)?.assigned_driver_id ?? null;
      await create.mutateAsync({
        title: values.title.trim(),
        description: values.description?.trim() || null,
        vehicle_id: values.vehicle_id,
        category: values.category,
        subcategory: values.subcategory?.trim() || null,
        priority: values.priority,
        status: values.status,
        reported_date: values.reported_date,
        due_date: values.due_date || null,
        reported_by_driver_id: reportedBy,
        cost_estimate: values.cost_estimate ? Number(values.cost_estimate) : null,
      });
      toast.success("Issue logged");
      reset(blank());
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to log issue");
    }
  });

  const selectedVehicleId = useWatch({ control, name: "vehicle_id" });
  const selectedCategory = useWatch({ control, name: "category" });
  const selectedVehicle = (vehicles.data ?? []).find((v) => v.id === selectedVehicleId);
  const pegged = selectedVehicle?.assigned_driver_id
    ? (drivers.data ?? []).find((d) => d.id === selectedVehicle.assigned_driver_id)
    : null;
  const subcatSuggestions = SUBCATEGORY_OPTIONS[selectedCategory] ?? [];

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button>
            <Plus className="mr-2 h-4 w-4" /> Log issue
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader><DialogTitle>Log an issue</DialogTitle></DialogHeader>
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="md:col-span-2">
            <FormField label="Title" error={errors.title?.message}>
              <Input placeholder="e.g. Brake squeal, license disc expiring" {...register("title")} />
            </FormField>
          </div>
          <div className="md:col-span-2">
            <FormField label="Description">
              <Textarea placeholder="Optional detail for whoever will work on this" {...register("description")} />
            </FormField>
          </div>

          <FormFieldSelect control={control} name="vehicle_id" label="Vehicle" error={errors.vehicle_id?.message}
            options={[{ value: "", label: "Select a vehicle…" },
              ...((vehicles.data ?? []).map((v) => ({ value: v.id, label: `${v.code} · ${v.registration}` })))]} />

          <FormField label="Driver" hint="Pegged to the selected vehicle.">
            <Input
              readOnly
              value={pegged ? `${pegged.code} · ${pegged.full_name}${isInactiveDriver(pegged) ? " (inactive)" : ""}` : selectedVehicleId ? "No driver assigned to this vehicle" : "—"}
              className={cn("bg-muted/40", isInactiveDriver(pegged) && INACTIVE_DRIVER_CLASS)}
            />
          </FormField>

          <FormFieldSelect control={control} name="category" label="Category"
            options={ISSUE_CATEGORIES.map((c) => ({ value: c, label: c }))} />

          <FormField label="Subcategory" hint="Pick a suggestion or type your own.">
            <Input list={SUBCATEGORY_DATALIST_ID} placeholder="e.g. Engine, Suspension…" {...register("subcategory")} />
            <datalist id={SUBCATEGORY_DATALIST_ID}>
              {subcatSuggestions.map((s) => <option key={s} value={s} />)}
            </datalist>
          </FormField>

          <FormFieldSelect control={control} name="priority" label="Priority"
            options={ISSUE_PRIORITIES.map((p) => ({ value: p, label: p }))} />

          <FormFieldSelect control={control} name="status" label="Status"
            options={ISSUE_STATUSES.map((s) => ({ value: s, label: s }))} />

          <FormField label="Reported date" error={errors.reported_date?.message}>
            <Input type="date" {...register("reported_date")} />
          </FormField>

          <FormField label="Due date" hint="Optional. Overdue issues are flagged on the Dashboard.">
            <Input type="date" {...register("due_date")} />
          </FormField>

          <FormField
            label="Cost estimate (R)"
            hint="Optional. Planning figure — actual cost comes from linked maintenance later."
            error={errors.cost_estimate?.message}
          >
            <Input type="number" inputMode="decimal" min="0" step="0.01" placeholder="0.00" {...register("cost_estimate")} />
          </FormField>

          <div className="flex justify-end md:col-span-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : "Log issue"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface FormFieldSelectProps {
  control: ReturnType<typeof useForm<Values>>["control"];
  name: keyof Values;
  label: string;
  options: { value: string; label: string }[];
  error?: string;
}

function FormFieldSelect({ control, name, label, options, error }: FormFieldSelectProps) {
  // Radix Select rejects empty-string values, so we swap "" ⇄ NONE at the boundary.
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
                  return (
                    <SelectItem key={v} value={v}>
                      {o.label}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          );
        }}
      />
    </FormField>
  );
}
