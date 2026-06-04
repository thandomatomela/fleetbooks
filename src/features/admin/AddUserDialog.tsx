import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Eye, EyeOff, Plus, RefreshCw } from "lucide-react";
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
import { FormField } from "@/components/shared/FormField";
import { useDrivers } from "@/features/drivers/api";
import type { AppRole } from "@/types/database";

import { useCreateUser } from "./api";

const ROLES: AppRole[] = ["Admin", "Accountant", "Worker", "Driver"];
const NO_DRIVER = "__none__";

const schema = z.object({
  email: z.string().email("Enter a valid email"),
  full_name: z.string().min(1, "Name is required"),
  password: z.string().min(8, "At least 8 characters"),
  role: z.enum(["Admin", "Accountant", "Worker", "Driver"]),
  driver_id: z.string(),
});

type FormValues = z.infer<typeof schema>;

const BLANK = (): FormValues => ({
  email: "",
  full_name: "",
  password: "",
  role: "Worker",
  driver_id: NO_DRIVER,
});

// Generate a random 12-character password (mixed case, digits, a couple of
// safe symbols). Good enough for a temporary that the user will rotate.
function generatePassword(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#";
  const buf = new Uint32Array(12);
  crypto.getRandomValues(buf);
  let out = "";
  for (let i = 0; i < buf.length; i += 1) {
    const value = buf[i] ?? 0;
    out += chars.charAt(value % chars.length);
  }
  return out;
}

export function AddUserDialog() {
  const [open, setOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const create = useCreateUser();
  const drivers = useDrivers();

  const {
    register,
    handleSubmit,
    control,
    reset,
    setValue,
    watch,
    formState: { errors, isSubmitting },
  } = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: BLANK(),
  });

  const role = watch("role");

  useEffect(() => {
    if (open) {
      reset(BLANK());
      setShowPassword(false);
    }
  }, [open, reset]);

  const onSubmit = handleSubmit(async (values) => {
    try {
      await create.mutateAsync({
        email: values.email.trim().toLowerCase(),
        password: values.password,
        full_name: values.full_name.trim(),
        role: values.role,
        driver_id:
          values.role === "Driver" && values.driver_id !== NO_DRIVER ? values.driver_id : null,
      });
      toast.success("User created");
      setOpen(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create user");
    }
  });

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="gap-2">
          <Plus className="h-4 w-4" /> New user
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Create user</DialogTitle>
        </DialogHeader>
        <form onSubmit={onSubmit} className="space-y-3">
          <FormField label="Full name" error={errors.full_name?.message}>
            <Input placeholder="Jane Khumalo" {...register("full_name")} />
          </FormField>
          <FormField label="Email" error={errors.email?.message}>
            <Input type="email" placeholder="jane@example.com" {...register("email")} />
          </FormField>
          <FormField
            label="Temporary password"
            error={errors.password?.message}
            hint="Share this with the user — they can change it from the sign-in page using ‘Forgot password’."
          >
            <div className="flex gap-2">
              <Input
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                {...register("password")}
              />
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => setShowPassword((v) => !v)}
                title={showPassword ? "Hide" : "Show"}
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={() => {
                  setValue("password", generatePassword(), { shouldValidate: true });
                  setShowPassword(true);
                }}
                title="Generate"
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </div>
          </FormField>
          <FormField label="Role">
            <Controller
              control={control}
              name="role"
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {ROLES.map((r) => (
                      <SelectItem key={r} value={r}>{r}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </FormField>
          {role === "Driver" ? (
            <FormField label="Link to driver record" hint="Optional — link this account to a driver row so the Driver portal can scope to their vehicle.">
              <Controller
                control={control}
                name="driver_id"
                render={({ field }) => (
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger><SelectValue placeholder="— Not linked —" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NO_DRIVER}>— Not linked —</SelectItem>
                      {(drivers.data ?? []).map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {d.code} · {d.full_name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </FormField>
          ) : null}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Creating…" : "Create user"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
