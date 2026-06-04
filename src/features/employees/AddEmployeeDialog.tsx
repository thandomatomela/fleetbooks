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
import type { EmployeeRow } from "@/types/database";

import { useCreateEmployee, useUpdateEmployee } from "./api";

const schema = z.object({
  full_name: z.string().min(1, "Name is required"),
  phone: z.string(),
  email: z.string().email("Invalid email").or(z.literal("")),
  id_number: z.string(),
  role: z.enum(["Owner", "Driver", "Receptionist", "Accountant", "Manager", "Admin", "Other"]),
  pay_frequency: z.enum(["Monthly", "Fortnightly", "Weekly"]),
  pay_day: z.string(),
  bank_name: z.string(),
  bank_account_number: z.string(),
  bank_branch_code: z.string(),
  employment_start_date: z.string().min(1, "Start date is required"),
  status: z.enum(["Active", "On Leave", "Terminated"]),
  notes: z.string(),
});

type FormValues = z.infer<typeof schema>;

interface Props {
  value?: EmployeeRow;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

function rowToValues(row: EmployeeRow): FormValues {
  return {
    full_name: row.full_name,
    phone: row.phone ?? "",
    email: row.email ?? "",
    id_number: row.id_number ?? "",
    role: row.role,
    pay_frequency: row.pay_frequency,
    pay_day: row.pay_day != null ? String(row.pay_day) : "",
    bank_name: row.bank_name ?? "",
    bank_account_number: row.bank_account_number ?? "",
    bank_branch_code: row.bank_branch_code ?? "",
    employment_start_date: row.employment_start_date,
    status: row.status,
    notes: row.notes ?? "",
  };
}

const BLANK = (): FormValues => ({
  full_name: "",
  phone: "",
  email: "",
  id_number: "",
  role: "Other",
  pay_frequency: "Monthly",
  pay_day: "",
  bank_name: "",
  bank_account_number: "",
  bank_branch_code: "",
  employment_start_date: new Date().toISOString().slice(0, 10),
  status: "Active",
  notes: "",
});

export function AddEmployeeDialog({ value, open: openProp, onOpenChange }: Props) {
  const isEdit = !!value;
  const [internalOpen, setInternalOpen] = useState(false);
  const open = openProp ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;

  const create = useCreateEmployee();
  const update = useUpdateEmployee();

  const {
    register,
    handleSubmit,
    control,
    reset,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: value ? rowToValues(value) : BLANK(),
  });

  useEffect(() => {
    if (open) reset(value ? rowToValues(value) : BLANK());
  }, [open, value, reset]);

  const onSubmit = handleSubmit(async (values) => {
    const parsedPayDay = values.pay_day.trim() ? Number(values.pay_day) : null;
    if (parsedPayDay != null && (Number.isNaN(parsedPayDay) || parsedPayDay < 1 || parsedPayDay > 31)) {
      toast.error("Pay day must be between 1 and 31");
      return;
    }
    const payload = {
      full_name: values.full_name,
      phone: values.phone || null,
      email: values.email || null,
      id_number: values.id_number || null,
      role: values.role,
      pay_frequency: values.pay_frequency,
      pay_day: parsedPayDay,
      bank_name: values.bank_name || null,
      bank_account_number: values.bank_account_number || null,
      bank_branch_code: values.bank_branch_code || null,
      employment_start_date: values.employment_start_date,
      status: values.status,
      notes: values.notes || null,
    };
    try {
      if (isEdit && value) {
        await update.mutateAsync({ id: value.id, input: payload });
        toast.success("Employee updated");
      } else {
        await create.mutateAsync(payload);
        toast.success("Employee added");
      }
      reset(BLANK());
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save employee");
    }
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {isEdit ? null : (
        <DialogTrigger asChild>
          <Button className="gap-2">
            <Plus className="h-4 w-4" /> Add employee
          </Button>
        </DialogTrigger>
      )}
      <DialogContent className="sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit employee" : "Add employee"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="md:col-span-2">
            <FormField label="Full name" error={errors.full_name?.message}>
              <Input placeholder="Jane Doe" {...register("full_name")} />
            </FormField>
          </div>
          <FormField label="Phone">
            <Input placeholder="+27 82 000 0000" {...register("phone")} />
          </FormField>
          <FormField label="Email" error={errors.email?.message}>
            <Input type="email" placeholder="jane@example.com" {...register("email")} />
          </FormField>
          <FormField label="ID number" hint="Optional. Printed on payslips when provided.">
            <Input placeholder="8001015009087" {...register("id_number")} />
          </FormField>
          <FormField
            label="Role"
            hint={
              watch("role") === "Driver"
                ? "A matching Salaried driver record will be created and kept in sync."
                : undefined
            }
          >
            <Controller
              control={control}
              name="role"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Owner">Owner</SelectItem>
                    <SelectItem value="Driver">Driver</SelectItem>
                    <SelectItem value="Receptionist">Receptionist</SelectItem>
                    <SelectItem value="Accountant">Accountant</SelectItem>
                    <SelectItem value="Manager">Manager</SelectItem>
                    <SelectItem value="Admin">Admin</SelectItem>
                    <SelectItem value="Other">Other</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField label="Pay frequency">
            <Controller
              control={control}
              name="pay_frequency"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Monthly">Monthly</SelectItem>
                    <SelectItem value="Fortnightly">Fortnightly</SelectItem>
                    <SelectItem value="Weekly">Weekly</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField label="Pay day" hint="Day of month (1–31). Optional reminder.">
            <Input type="number" min={1} max={31} placeholder="25" {...register("pay_day")} />
          </FormField>
          <FormField label="Status">
            <Controller
              control={control}
              name="status"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Active">Active</SelectItem>
                    <SelectItem value="On Leave">On Leave</SelectItem>
                    <SelectItem value="Terminated">Terminated</SelectItem>
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          <FormField label="Employment start date" error={errors.employment_start_date?.message}>
            <Input type="date" {...register("employment_start_date")} />
          </FormField>
          <div className="md:col-span-2 grid grid-cols-1 gap-3 md:grid-cols-3 border-t pt-3">
            <FormField label="Bank name">
              <Input placeholder="Standard Bank" {...register("bank_name")} />
            </FormField>
            <FormField label="Account number">
              <Input placeholder="000 000 000" {...register("bank_account_number")} />
            </FormField>
            <FormField label="Branch code">
              <Input placeholder="051001" {...register("bank_branch_code")} />
            </FormField>
          </div>
          <div className="md:col-span-2">
            <FormField label="Notes">
              <Textarea placeholder="Optional notes" {...register("notes")} />
            </FormField>
          </div>
          <div className="flex justify-end md:col-span-2">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Saving…" : isEdit ? "Save changes" : "Save employee"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
