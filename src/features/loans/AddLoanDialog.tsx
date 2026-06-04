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
import type { LoanRow } from "@/types/database";
import { INACTIVE_DRIVER_CLASS, isInactiveDriver, useDrivers } from "@/features/drivers/api";

import { useCreateLoan, useUpdateLoan } from "./api";

const schema = z
  .object({
    driver_id: z.string().min(1, "Driver is required"),
    issue_date: z.string().min(1, "Issue date is required"),
    amount: z.coerce.number().positive("Amount must be > 0"),
    repaid: z.coerce.number().min(0),
    status: z.enum(["Open", "Closed", "Written Off"]),
    reason: z.string(),
  })
  .refine((v) => v.repaid <= v.amount, {
    path: ["repaid"],
    message: "Repaid cannot exceed amount",
  });

type FormValues = z.infer<typeof schema>;

interface Props {
  value?: LoanRow;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function rowToValues(row: LoanRow): FormValues {
  return {
    driver_id: row.driver_id,
    issue_date: row.issue_date,
    amount: Number(row.amount),
    repaid: Number(row.repaid),
    status: row.status,
    reason: row.reason ?? "",
  };
}

const BLANK = (): FormValues => ({
  driver_id: "",
  issue_date: new Date().toISOString().slice(0, 10),
  amount: 0,
  repaid: 0,
  status: "Open",
  reason: "",
});

export function AddLoanDialog({ value, open: openProp, onOpenChange }: Props) {
  const isEdit = !!value;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const drivers = useDrivers();
  const create = useCreateLoan();
  const update = useUpdateLoan();

  const {
    register,
    handleSubmit,
    control,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: value ? rowToValues(value) : BLANK(),
  });

  useEffect(() => {
    if (open) reset(value ? rowToValues(value) : BLANK());
  }, [open, value, reset]);

  const onSubmit = handleSubmit(async (values) => {
    const payload = {
      driver_id: values.driver_id,
      issue_date: values.issue_date,
      amount: values.amount,
      repaid: values.repaid,
      status: values.status,
      reason: values.reason || null,
    };
    try {
      if (isEdit && value) {
        await update.mutateAsync({ id: value.id, input: payload });
        toast.success("Loan updated");
      } else {
        await create.mutateAsync(payload);
        toast.success("Loan recorded");
      }
      reset(BLANK());
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save loan");
    }
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? null : (
        <DialogTrigger asChild>
          <Button className="gap-2">
            <Plus className="h-4 w-4" /> Add loan
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit driver loan" : "Record a driver loan"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <FormField label="Driver" error={errors.driver_id?.message}>
              <Controller
                control={control}
                name="driver_id"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger><SelectValue placeholder="Select a driver" /></SelectTrigger>
                    <SelectContent>
                      {(drivers.data ?? []).map((d) => (
                        <SelectItem
                          key={d.id}
                          value={d.id}
                          className={isInactiveDriver(d) ? INACTIVE_DRIVER_CLASS : undefined}
                        >
                          {d.code} · {d.full_name}
                          {isInactiveDriver(d) ? " (inactive)" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
          </div>
          <FormField label="Issue date" error={errors.issue_date?.message}>
            <Input type="date" {...register("issue_date")} />
          </FormField>
          <FormField label="Status">
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Open">Open</SelectItem>
                    <SelectItem value="Closed">Closed</SelectItem>
                    <SelectItem value="Written Off">Written Off</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField label="Amount (ZAR)" error={errors.amount?.message}>
            <Input type="number" step="0.01" {...register("amount")} />
          </FormField>
          <FormField label="Repaid (ZAR)" error={errors.repaid?.message}>
            <Input type="number" step="0.01" {...register("repaid")} />
          </FormField>
          <div className="md:col-span-2">
            <FormField label="Reason">
              <Textarea placeholder="What is the loan for?" {...register("reason")} />
            </FormField>
          </div>
          <div className="flex justify-end md:col-span-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : isEdit ? "Save changes" : "Save loan"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
