import { useEffect, useMemo, useState } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Plus } from "lucide-react";
import { toast } from "sonner";

import { formatDate, money } from "@/lib/format";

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
import { FormField } from "@/components/shared/FormField";
import type { MaintenanceRow, PartRow } from "@/types/database";
import { useMaintenance } from "@/features/maintenance/api";
import { useVehicles } from "@/features/vehicles/api";

import { useCreatePart, useParts, useUpdatePart } from "./api";

const NONE = "__none__";

const schema = z.object({
  purchase_date: z.string().min(1, "Date is required"),
  vehicle_id: z.string(),
  part_name: z.string().min(1, "Part name is required"),
  supplier: z.string(),
  qty: z.coerce.number().int().positive("Qty must be > 0"),
  unit_cost: z.coerce.number().min(0),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  /** When set, the vehicle field is hidden and the entry is fixed to this vehicle. */
  vehicleId?: string;
  /** When set, the part is attached to this maintenance job. */
  maintenanceId?: string;
  /** When set, the dialog runs in edit mode. */
  value?: PartRow;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function rowToValues(row: PartRow): FormValues {
  return {
    purchase_date: row.purchase_date,
    vehicle_id: row.vehicle_id ?? NONE,
    part_name: row.part_name,
    supplier: row.supplier ?? "",
    qty: Number(row.qty),
    unit_cost: Number(row.unit_cost),
  };
}

export function AddPartDialog({
  vehicleId,
  maintenanceId,
  value,
  open: openProp,
  onOpenChange,
}: Props) {
  const isEdit = !!value;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const vehicles = useVehicles();
  const partsAll = useParts();
  const maintenanceAll = useMaintenance();
  const create = useCreatePart();
  const update = useUpdatePart();

  const targetJob: MaintenanceRow | undefined = useMemo(
    () =>
      maintenanceId
        ? (maintenanceAll.data ?? []).find((m) => m.id === maintenanceId)
        : undefined,
    [maintenanceAll.data, maintenanceId],
  );

  const blank = (): FormValues => ({
    purchase_date: targetJob?.service_date ?? new Date().toISOString().slice(0, 10),
    vehicle_id: targetJob?.vehicle_id ?? vehicleId ?? NONE,
    part_name: "",
    supplier: "",
    qty: 1,
    unit_cost: 0,
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: value ? rowToValues(value) : blank(),
  });

  useEffect(() => {
    if (open) reset(value ? rowToValues(value) : blank());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value]);

  const partNameWatch = useWatch({ control, name: "part_name" });
  const priceMatches = useMemo(() => {
    const q = (partNameWatch ?? "").trim().toLowerCase();
    if (q.length < 2) return [] as PartRow[];
    const excludeId = value?.id;
    return (partsAll.data ?? [])
      .filter((p) => p.id !== excludeId && p.part_name.toLowerCase().includes(q))
      .slice(0, 5);
  }, [partsAll.data, partNameWatch, value?.id]);

  // Typical parts: when scoped to a maintenance job, look at past same-type
  // jobs on this vehicle first, then fall back to fleet-wide. Count how many
  // times each part name has been used and pick the top 5 that haven't yet
  // been added to this specific job.
  const typicalParts = useMemo(() => {
    if (!targetJob) return [] as { name: string; supplier: string | null; unit_cost: number; count: number }[];
    const jobs = (maintenanceAll.data ?? []).filter(
      (m) => m.id !== targetJob.id && m.type === targetJob.type,
    );
    const sameVehicleJobIds = new Set(
      jobs.filter((m) => m.vehicle_id === targetJob.vehicle_id).map((m) => m.id),
    );
    const otherJobIds = new Set(jobs.map((m) => m.id));
    const alreadyOnThisJob = new Set(
      (partsAll.data ?? [])
        .filter((p) => p.maintenance_id === targetJob.id)
        .map((p) => p.part_name.trim().toLowerCase()),
    );

    const tally = new Map<string, { name: string; supplier: string | null; unit_cost: number; count: number; sourceSameVehicle: boolean }>();
    for (const p of partsAll.data ?? []) {
      if (!p.maintenance_id) continue;
      const sameVehicle = sameVehicleJobIds.has(p.maintenance_id);
      if (!sameVehicle && !otherJobIds.has(p.maintenance_id)) continue;
      const key = p.part_name.trim().toLowerCase();
      if (alreadyOnThisJob.has(key)) continue;
      const existing = tally.get(key);
      if (existing) {
        existing.count += 1;
        if (sameVehicle && !existing.sourceSameVehicle) {
          existing.sourceSameVehicle = true;
          existing.supplier = p.supplier;
          existing.unit_cost = Number(p.unit_cost);
        }
      } else {
        tally.set(key, {
          name: p.part_name.trim(),
          supplier: p.supplier,
          unit_cost: Number(p.unit_cost),
          count: 1,
          sourceSameVehicle: sameVehicle,
        });
      }
    }
    return Array.from(tally.values())
      .sort((a, b) =>
        Number(b.sourceSameVehicle) - Number(a.sourceSameVehicle) || b.count - a.count,
      )
      .slice(0, 5)
      .map(({ sourceSameVehicle: _s, ...rest }) => rest);
  }, [targetJob, maintenanceAll.data, partsAll.data]);

  const onSubmit = handleSubmit(async (values) => {
    const payload = {
      purchase_date: values.purchase_date,
      vehicle_id: values.vehicle_id === NONE ? null : values.vehicle_id,
      maintenance_id: maintenanceId ?? value?.maintenance_id ?? null,
      part_name: values.part_name,
      supplier: values.supplier || null,
      qty: values.qty,
      unit_cost: values.unit_cost,
    };
    try {
      if (isEdit && value) {
        await update.mutateAsync({ id: value.id, input: payload });
        toast.success("Part updated");
      } else {
        await create.mutateAsync(payload);
        toast.success("Part saved");
      }
      reset(blank());
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save part");
    }
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? null : (
        <DialogTrigger asChild>
          <Button className="gap-2">
            <Plus className="h-4 w-4" /> Add part
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit part purchase" : "Add part purchase"}</DialogTitle>
        </DialogHeader>
        {targetJob ? (
          <div className="rounded-md border bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
            Attaching to <span className="font-medium text-foreground">{targetJob.code}</span> · {targetJob.type} on {formatDate(targetJob.service_date)}
          </div>
        ) : null}
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <FormField label="Date" error={errors.purchase_date?.message}>
            <Input type="date" {...register("purchase_date")} />
          </FormField>
          {vehicleId || targetJob ? null : (
            <FormField label="Vehicle (optional)">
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
            </FormField>
          )}
          <div className="md:col-span-2">
            <FormField label="Part name" error={errors.part_name?.message}>
              <Input placeholder="Brake pads, oil filter…" {...register("part_name")} />
            </FormField>
            {typicalParts.length > 0 ? (
              <div className="mt-2 rounded-md border bg-muted/40 p-2">
                <p className="mb-1 px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Typical parts for a {targetJob?.type.toLowerCase()} · click to add
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {typicalParts.map((t) => (
                    <button
                      key={t.name}
                      type="button"
                      onClick={() => {
                        setValue("part_name", t.name, { shouldDirty: true, shouldValidate: true });
                        setValue("supplier", t.supplier ?? "", { shouldDirty: true });
                        setValue("unit_cost", t.unit_cost, { shouldDirty: true });
                      }}
                      className="rounded-md border bg-background px-2 py-1 text-xs hover:bg-accent hover:text-accent-foreground"
                    >
                      {t.name}
                      <span className="ml-1 text-muted-foreground">· {money(t.unit_cost)}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {priceMatches.length > 0 ? (
              <div className="mt-2 rounded-md border bg-muted/40 p-2">
                <p className="mb-1 px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Recent purchases · click to use supplier &amp; unit cost
                </p>
                <ul className="divide-y">
                  {priceMatches.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setValue("supplier", p.supplier ?? "", { shouldDirty: true });
                          setValue("unit_cost", Number(p.unit_cost), { shouldDirty: true });
                        }}
                        className="flex w-full items-center justify-between gap-3 rounded px-1 py-1.5 text-left text-sm hover:bg-background"
                      >
                        <span className="min-w-0 flex-1 truncate">
                          <span className="font-medium">{p.part_name}</span>
                          <span className="text-muted-foreground"> · {p.supplier ?? "no supplier"}</span>
                        </span>
                        <span className="text-muted-foreground">{formatDate(p.purchase_date)}</span>
                        <span className="w-24 text-right font-medium">{money(p.unit_cost)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </div>
          <FormField label="Supplier">
            <Input placeholder="Supplier name" {...register("supplier")} />
          </FormField>
          <FormField label="Quantity" error={errors.qty?.message}>
            <Input type="number" {...register("qty")} />
          </FormField>
          <FormField label="Unit cost (ZAR)" error={errors.unit_cost?.message}>
            <Input type="number" step="0.01" {...register("unit_cost")} />
          </FormField>
          <div className="flex justify-end md:col-span-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : isEdit ? "Save changes" : "Save part"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
