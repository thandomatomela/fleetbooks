import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/FormField";
import type { VehicleRow } from "@/types/database";

import { useCreateVehicle, useUpdateVehicle } from "./api";

const schema = z.object({
  type: z.enum(["Car", "Bike"]),
  use_type: z.enum(["Rental", "Pool"]),
  make: z.string().min(1, "Make is required"),
  model: z.string().min(1, "Model is required"),
  registration: z.string().min(1, "Registration is required"),
  odometer_km: z.coerce.number().int().min(0),
  next_service_km: z.coerce.number().int().min(0),
  status: z.enum(["Available", "Assigned", "Workshop", "Retired"]),
  weekly_target: z.coerce.number().min(0),
  license_due: z.string(),
  notes: z.string(),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  /** When set, the dialog runs in edit mode instead of create. */
  value?: VehicleRow;
  /** Controlled open state (required when `value` is set). */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function rowToValues(row: VehicleRow): FormValues {
  return {
    type: row.type,
    use_type: row.use_type,
    make: row.make,
    model: row.model,
    registration: row.registration,
    odometer_km: row.odometer_km,
    next_service_km: row.next_service_km,
    status: row.status,
    weekly_target: Number(row.weekly_target ?? 0),
    license_due: row.license_due ?? "",
    notes: row.notes ?? "",
  };
}

const BLANK: FormValues = {
  type: "Car",
  use_type: "Rental",
  make: "",
  model: "",
  registration: "",
  odometer_km: 0,
  next_service_km: 10000,
  status: "Available",
  weekly_target: 0,
  license_due: "",
  notes: "",
};

export function AddVehicleDialog({ value, open: openProp, onOpenChange }: Props) {
  const isEdit = !!value;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const create = useCreateVehicle();
  const update = useUpdateVehicle();

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: value ? rowToValues(value) : BLANK,
  });

  useEffect(() => {
    if (open) reset(value ? rowToValues(value) : BLANK);
  }, [open, value, reset]);

  const onSubmit = handleSubmit(
    async (values) => {
      const payload = {
        type: values.type,
        use_type: values.use_type,
        make: values.make,
        model: values.model,
        registration: values.registration,
        odometer_km: values.odometer_km,
        next_service_km: values.next_service_km,
        status: values.status,
        weekly_target: values.weekly_target,
        license_due: values.license_due || null,
        notes: values.notes || null,
      };
      try {
        if (isEdit && value) {
          await update.mutateAsync({ id: value.id, input: payload });
          toast.success("Vehicle updated");
        } else {
          await create.mutateAsync(payload);
          toast.success("Vehicle added");
        }
        reset(BLANK);
        setOpen(false);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Failed to save vehicle");
      }
    },
    (formErrors) => {
      // Surface validation failures that have no visible error slot
      // (type/use_type/status/license_due/notes) so the form never silently
      // refuses to submit.
      const first = Object.entries(formErrors)[0];
      if (first) {
        const [field, err] = first;
        const message = (err as { message?: string } | undefined)?.message ?? "Invalid value";
        toast.error(`${field}: ${message}`);
      } else {
        toast.error("Form is invalid");
      }
    },
  );

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? null : (
        <DialogTrigger asChild>
          <Button className="gap-2">
            <Plus className="h-4 w-4" /> Add vehicle
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit vehicle" : "Add vehicle"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <FormField label="Type">
            <Controller
              control={control}
              name="type"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Car">Car</SelectItem>
                    <SelectItem value="Bike">Bike</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField label="Use" hint="Rental = customer-driven. Pool = company-operated (courier).">
            <Controller
              control={control}
              name="use_type"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Rental">Rental</SelectItem>
                    <SelectItem value="Pool">Pool</SelectItem>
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
                    <SelectItem value="Available">Available</SelectItem>
                    <SelectItem value="Assigned">Assigned</SelectItem>
                    <SelectItem value="Workshop">Workshop</SelectItem>
                    <SelectItem value="Retired">Retired</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField label="Make" error={errors.make?.message}>
            <Input placeholder="Toyota" {...register("make")} />
          </FormField>
          <FormField label="Model" error={errors.model?.message}>
            <Input placeholder="Corolla" {...register("model")} />
          </FormField>
          <FormField label="Registration" error={errors.registration?.message}>
            <Input placeholder="CA 123 456" {...register("registration")} />
          </FormField>
          <FormField label="Odometer (km)" error={errors.odometer_km?.message}>
            <Input type="number" {...register("odometer_km")} />
          </FormField>
          <FormField label="Next service (km)" error={errors.next_service_km?.message}>
            <Input type="number" {...register("next_service_km")} />
          </FormField>
          <FormField
            label="Weekly revenue target (R)"
            error={errors.weekly_target?.message}
            hint="Expected gross income per 7-day week. Used to compute money lost while in Workshop. Leave at 0 to disable."
          >
            <Input type="number" step="0.01" min="0" {...register("weekly_target")} />
          </FormField>
          <FormField label="License disc due">
            <Input type="date" {...register("license_due")} />
          </FormField>
          <div className="md:col-span-2">
            <FormField label="Notes">
              <Textarea placeholder="Optional notes" {...register("notes")} />
            </FormField>
          </div>
          <div className="flex justify-end md:col-span-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : isEdit ? "Save changes" : "Save vehicle"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
