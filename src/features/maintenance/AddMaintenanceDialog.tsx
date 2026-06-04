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
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/FormField";
import type { MaintType, MaintenanceRow } from "@/types/database";
import {
  useCreatePart,
  useDeletePart,
  useParts,
  useUpdatePart,
} from "@/features/parts/api";
import { useVehicles } from "@/features/vehicles/api";

import { useCreateMaintenance, useMaintenance, useUpdateMaintenance } from "./api";
import { MaintenancePartsField, type PartLineInput } from "./MaintenancePartsField";

const schema = z.object({
  vehicle_id: z.string().min(1, "Vehicle is required"),
  service_date: z.string().min(1, "Date is required"),
  type: z.enum(["Service", "Repair", "Inspection"]),
  cost: z.coerce.number().min(0),
  provider: z.string(),
  odometer_km: z.coerce.number().int().min(0),
  next_service_km: z.coerce.number().int().min(0),
  status: z.enum(["Pending", "In Progress", "Completed", "Cancelled"]),
  notes: z.string(),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  /** When set, the vehicle field is hidden and the entry is fixed to this vehicle. */
  vehicleId?: string;
  /** Pre-fill odometer/next service from the vehicle's current values. */
  defaultOdometerKm?: number;
  defaultNextServiceKm?: number;
  /** When set, the dialog runs in edit mode. */
  value?: MaintenanceRow;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function rowToValues(row: MaintenanceRow): FormValues {
  return {
    vehicle_id: row.vehicle_id,
    service_date: row.service_date,
    type: row.type,
    cost: Number(row.cost),
    provider: row.provider ?? "",
    odometer_km: row.odometer_km,
    next_service_km: row.next_service_km,
    status: row.status,
    notes: row.notes ?? "",
  };
}

export function AddMaintenanceDialog({
  vehicleId,
  defaultOdometerKm,
  defaultNextServiceKm,
  value,
  open: openProp,
  onOpenChange,
}: Props) {
  const isEdit = !!value;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const vehicles = useVehicles();
  const maintenanceAll = useMaintenance();
  const partsAll = useParts();
  const create = useCreateMaintenance();
  const update = useUpdateMaintenance();
  const createPart = useCreatePart();
  const updatePart = useUpdatePart();
  const deletePart = useDeletePart();

  const [partLines, setPartLines] = useState<PartLineInput[]>([]);

  const jobTypeByMaintenance = useMemo(() => {
    const m = new Map<string, MaintType>();
    for (const job of maintenanceAll.data ?? []) m.set(job.id, job.type);
    return m;
  }, [maintenanceAll.data]);

  // Seed part lines from existing parts on this job when the dialog opens in edit mode.
  const seedPartLines = (): PartLineInput[] => {
    if (!value) return [];
    return (partsAll.data ?? [])
      .filter((p) => p.maintenance_id === value.id)
      .map((p) => ({
        tempId: `row-${p.id}`,
        existingId: p.id,
        part_name: p.part_name,
        supplier: p.supplier ?? "",
        qty: Number(p.qty),
        unit_cost: Number(p.unit_cost),
      }));
  };

  const blank = (): FormValues => ({
    vehicle_id: vehicleId ?? "",
    service_date: new Date().toISOString().slice(0, 10),
    type: "Service",
    cost: 0,
    provider: "",
    odometer_km: defaultOdometerKm ?? 0,
    next_service_km: defaultNextServiceKm ?? 0,
    status: "Completed",
    notes: "",
  });

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: value ? rowToValues(value) : blank(),
  });

  useEffect(() => {
    if (open) {
      reset(value ? rowToValues(value) : blank());
      setPartLines(seedPartLines());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value, partsAll.data]);

  const selectedVehicleId = useWatch({ control, name: "vehicle_id" });
  const selectedType = useWatch({ control, name: "type" });
  const recentJobs = useMemo(() => {
    if (!selectedVehicleId) return [] as MaintenanceRow[];
    const excludeId = value?.id;
    return (maintenanceAll.data ?? [])
      .filter((m) => m.vehicle_id === selectedVehicleId && m.id !== excludeId)
      .slice(0, 5);
  }, [maintenanceAll.data, selectedVehicleId, value?.id]);

  const onSubmit = handleSubmit(async (values) => {
    const payload = {
      vehicle_id: values.vehicle_id,
      service_date: values.service_date,
      type: values.type,
      cost: values.cost,
      provider: values.provider || null,
      odometer_km: values.odometer_km,
      next_service_km: values.next_service_km,
      status: values.status,
      notes: values.notes || null,
    };

    const validLines = partLines.filter((l) => l.part_name.trim().length > 0);

    try {
      let maintenanceId: string;
      if (isEdit && value) {
        await update.mutateAsync({ id: value.id, input: payload });
        maintenanceId = value.id;
      } else {
        const created = await create.mutateAsync(payload);
        maintenanceId = created.id;
      }

      // Reconcile parts: creates for new rows, updates for changed existing rows,
      // deletes for existing rows that were removed from the list.
      const keptExistingIds = new Set(
        validLines.map((l) => l.existingId).filter((id): id is string => !!id),
      );
      const originalExistingIds = isEdit
        ? new Set(
            (partsAll.data ?? [])
              .filter((p) => p.maintenance_id === value!.id)
              .map((p) => p.id),
          )
        : new Set<string>();
      const toDelete = [...originalExistingIds].filter((id) => !keptExistingIds.has(id));

      await Promise.all([
        ...toDelete.map((id) => deletePart.mutateAsync(id)),
        ...validLines.map((l) => {
          const partPayload = {
            purchase_date: values.service_date,
            vehicle_id: values.vehicle_id,
            maintenance_id: maintenanceId,
            part_name: l.part_name.trim(),
            supplier: l.supplier.trim() || null,
            qty: Number(l.qty) || 0,
            unit_cost: Number(l.unit_cost) || 0,
          };
          return l.existingId
            ? updatePart.mutateAsync({ id: l.existingId, input: partPayload })
            : createPart.mutateAsync(partPayload);
        }),
      ]);

      toast.success(
        isEdit
          ? `Entry updated${validLines.length ? ` · ${validLines.length} part${validLines.length === 1 ? "" : "s"}` : ""}`
          : `Maintenance entry saved${validLines.length ? ` with ${validLines.length} part${validLines.length === 1 ? "" : "s"}` : ""}`,
      );
      reset(blank());
      setPartLines([]);
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save entry");
    }
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? null : (
        <DialogTrigger asChild>
          <Button className="gap-2">
            <Plus className="h-4 w-4" /> Add maintenance
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit maintenance entry" : "Add maintenance entry"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {vehicleId ? null : (
            <div className="md:col-span-2">
              <FormField label="Vehicle" error={errors.vehicle_id?.message}>
                <Controller
                  control={control}
                  name="vehicle_id"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger><SelectValue placeholder="Select a vehicle" /></SelectTrigger>
                      <SelectContent>
                        {(vehicles.data ?? []).map((v) => (
                          <SelectItem key={v.id} value={v.id}>
                            {v.code} · {v.make} {v.model} ({v.registration})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
              </FormField>
            </div>
          )}
          {recentJobs.length > 0 ? (
            <div className="md:col-span-2 rounded-md border bg-muted/40 p-2">
              <p className="mb-1 px-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Recent jobs on this vehicle · compare against today's quote
              </p>
              <ul className="divide-y">
                {recentJobs.map((m) => {
                  const sameType = m.type === selectedType;
                  return (
                    <li key={m.id} className="flex items-start gap-3 px-1 py-1.5 text-sm">
                      <span className="w-24 shrink-0 text-muted-foreground">
                        {formatDate(m.service_date)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={sameType ? "font-medium" : ""}>{m.type}</span>
                        <span className="text-muted-foreground">
                          {" · "}
                          {m.provider ?? "no provider"}
                          {m.odometer_km ? ` · ${m.odometer_km.toLocaleString()} km` : ""}
                        </span>
                        {m.notes ? (
                          <span className="block truncate text-xs text-muted-foreground">
                            {m.notes}
                          </span>
                        ) : null}
                      </span>
                      <span className="w-24 shrink-0 text-right font-medium">{money(m.cost)}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
          <FormField label="Date" error={errors.service_date?.message}>
            <Input type="date" {...register("service_date")} />
          </FormField>
          <FormField label="Type">
            <Controller
              control={control}
              name="type"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Service">Service</SelectItem>
                    <SelectItem value="Repair">Repair</SelectItem>
                    <SelectItem value="Inspection">Inspection</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField label="Labour cost (ZAR)" error={errors.cost?.message} hint="Parts are entered below and add to the job total automatically.">
            <Input type="number" step="0.01" {...register("cost")} />
          </FormField>
          <FormField label="Provider">
            <Input placeholder="Workshop name" {...register("provider")} />
          </FormField>
          <FormField label="Odometer (km)" error={errors.odometer_km?.message}>
            <Input type="number" {...register("odometer_km")} />
          </FormField>
          <FormField label="Next service (km)" error={errors.next_service_km?.message}>
            <Input type="number" {...register("next_service_km")} />
          </FormField>
          <FormField label="Status">
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Pending">Pending</SelectItem>
                    <SelectItem value="In Progress">In Progress</SelectItem>
                    <SelectItem value="Completed">Completed</SelectItem>
                    <SelectItem value="Cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <div className="md:col-span-2">
            <MaintenancePartsField
              value={partLines}
              onChange={setPartLines}
              jobType={selectedType}
              vehicleId={selectedVehicleId || ""}
              excludeMaintenanceId={value?.id}
              allParts={partsAll.data ?? []}
              jobTypeByMaintenance={jobTypeByMaintenance}
            />
          </div>
          <div className="md:col-span-2">
            <FormField label="Notes">
              <Textarea placeholder="Work done, parts replaced…" {...register("notes")} />
            </FormField>
          </div>
          <div className="flex justify-end md:col-span-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : isEdit ? "Save changes" : "Save entry"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
