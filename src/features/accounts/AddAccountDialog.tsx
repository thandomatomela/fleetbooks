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
import type { AccountRow } from "@/types/database";

import { useCreateAccount, useUpdateAccount } from "./api";

const schema = z.object({
  name: z.string().min(1, "Name is required"),
  kind: z.enum(["Bank", "Cash", "Card"]),
  opening_balance: z.coerce.number(),
  opening_date: z.string().min(1, "Opening date is required"),
  currency: z.string().min(1, "Currency is required"),
  is_active: z.boolean(),
  notes: z.string(),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  value?: AccountRow;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function rowToValues(row: AccountRow): FormValues {
  return {
    name: row.name,
    kind: row.kind,
    opening_balance: Number(row.opening_balance),
    opening_date: row.opening_date,
    currency: row.currency,
    is_active: row.is_active,
    notes: row.notes ?? "",
  };
}

const BLANK = (): FormValues => ({
  name: "",
  kind: "Bank",
  opening_balance: 0,
  opening_date: new Date().toISOString().slice(0, 10),
  currency: "ZAR",
  is_active: true,
  notes: "",
});

export function AddAccountDialog({ value, open: openProp, onOpenChange }: Props) {
  const isEdit = !!value;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const create = useCreateAccount();
  const update = useUpdateAccount();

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, value]);

  const onSubmit = handleSubmit(async (values) => {
    const payload = {
      name: values.name,
      kind: values.kind,
      opening_balance: values.opening_balance,
      opening_date: values.opening_date,
      currency: values.currency,
      is_active: values.is_active,
      notes: values.notes || null,
    };
    try {
      if (isEdit && value) {
        await update.mutateAsync({ id: value.id, input: payload });
        toast.success("Account updated");
      } else {
        await create.mutateAsync(payload);
        toast.success("Account saved");
      }
      reset(BLANK());
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save account");
    }
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? null : (
        <DialogTrigger asChild>
          <Button className="gap-2">
            <Plus className="h-4 w-4" /> Add account
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit account" : "Add account"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <FormField label="Name" error={errors.name?.message}>
              <Input placeholder="Standard Bank Gold Business" {...register("name")} />
            </FormField>
          </div>
          <FormField label="Kind">
            <Controller
              control={control}
              name="kind"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Bank">Bank</SelectItem>
                    <SelectItem value="Cash">Cash</SelectItem>
                    <SelectItem value="Card">Card</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField label="Currency">
            <Input {...register("currency")} />
          </FormField>
          <FormField
            label="Opening balance"
            error={errors.opening_balance?.message}
            hint="The real balance on the opening date — everything after this is computed from transactions."
          >
            <Input type="number" step="0.01" {...register("opening_balance")} />
          </FormField>
          <FormField label="Opening date" error={errors.opening_date?.message}>
            <Input type="date" {...register("opening_date")} />
          </FormField>
          <FormField label="Active">
            <Controller
              control={control}
              name="is_active"
              render={({ field }) => (
                <Select
                  value={field.value ? "yes" : "no"}
                  onValueChange={(v) => field.onChange(v === "yes")}
                >
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="yes">Active</SelectItem>
                    <SelectItem value="no">Archived</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <div />
          <div className="md:col-span-2">
            <FormField label="Notes">
              <Textarea placeholder="Optional" {...register("notes")} />
            </FormField>
          </div>
          <div className="flex justify-end md:col-span-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : isEdit ? "Save changes" : "Save account"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
