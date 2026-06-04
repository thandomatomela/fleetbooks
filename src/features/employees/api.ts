import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type {
  EmployeeRole,
  EmployeeRow,
  EmploymentStatus,
  PayFrequency,
} from "@/types/database";

export const employeeKeys = {
  all: ["employees"] as const,
  list: () => [...employeeKeys.all, "list"] as const,
};

async function fetchEmployees(): Promise<EmployeeRow[]> {
  const { data, error } = await supabase
    .from("employees")
    .select("*")
    .order("code", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export function useEmployees() {
  return useQuery({ queryKey: employeeKeys.list(), queryFn: fetchEmployees });
}

export interface CreateEmployeeInput {
  full_name: string;
  phone: string | null;
  email: string | null;
  id_number: string | null;
  role: EmployeeRole;
  pay_frequency: PayFrequency;
  pay_day: number | null;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_branch_code: string | null;
  employment_start_date: string;
  status: EmploymentStatus;
  notes: string | null;
}

async function nextEmployeeCode(): Promise<string> {
  const { count, error } = await supabase
    .from("employees")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return `E${String((count ?? 0) + 1).padStart(3, "0")}`;
}

async function nextDriverCode(): Promise<string> {
  const { count, error } = await supabase
    .from("drivers")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return `D${String((count ?? 0) + 1).padStart(3, "0")}`;
}

// When an employee has role='Driver', we keep a mirrored salaried driver row
// so the person is assignable to Pool vehicles and flows through the same
// ops tables as rental drivers. The drivers row is hidden from the Drivers
// tab — it's fully managed from the Employees tab.
async function createSalariedDriverFor(employee: { id: string } & CreateEmployeeInput): Promise<void> {
  const code = await nextDriverCode();
  const { error } = await supabase.from("drivers").insert({
    code,
    full_name: employee.full_name,
    phone: employee.phone,
    email: employee.email,
    id_number: employee.id_number,
    status: "Active",
    rating: "Good",
    type: "Salaried",
    employee_id: employee.id,
    deposit_balance: 0,
    loan_balance: 0,
    join_date: employee.employment_start_date,
    // Salaried drivers never use the rental payment schedule.
    payment_frequency: null,
    payment_day: null,
    payment_amount: null,
    grace_hours: 12,
    notes: null,
  });
  if (error) throw error;
}

export function useCreateEmployee() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateEmployeeInput) => {
      const code = await nextEmployeeCode();
      const { data, error } = await supabase
        .from("employees")
        .insert({ code, ...input })
        .select("id")
        .single();
      if (error) throw error;
      if (input.role === "Driver" && data) {
        try {
          await createSalariedDriverFor({ id: data.id, ...input });
        } catch (err) {
          // Roll back the orphaned employee so the user can retry cleanly.
          await supabase.from("employees").delete().eq("id", data.id);
          throw err;
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: employeeKeys.all });
      qc.invalidateQueries({ queryKey: ["drivers"] });
    },
  });
}

export function useUpdateEmployee() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: CreateEmployeeInput }) => {
      const { error } = await supabase.from("employees").update(input).eq("id", id);
      if (error) throw error;

      // Keep the linked salaried driver in sync on three transitions:
      //   1. role flipped TO 'Driver' and no linked driver exists → create one.
      //   2. role is still 'Driver' → mirror name/phone/email to the driver row.
      //   3. role flipped AWAY from 'Driver' → leave the driver row intact
      //      (it may be assigned to vehicles / have loans / tx history).
      const { data: existing } = await supabase
        .from("drivers")
        .select("id")
        .eq("employee_id", id)
        .maybeSingle();

      if (input.role === "Driver") {
        if (!existing) {
          await createSalariedDriverFor({ id, ...input });
        } else {
          await supabase.from("drivers").update({
            full_name: input.full_name,
            phone: input.phone,
            email: input.email,
            id_number: input.id_number,
          }).eq("id", existing.id);
        }
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: employeeKeys.all });
      qc.invalidateQueries({ queryKey: ["drivers"] });
    },
  });
}

export function useDeleteEmployee() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // `drivers.employee_id` is ON DELETE SET NULL, but the check constraint
      // `(type='Salaried' ⇒ employee_id NOT NULL)` would then fail the whole
      // cascade. Delete the linked driver first.
      const { error: delDriverErr } = await supabase
        .from("drivers")
        .delete()
        .eq("employee_id", id);
      if (delDriverErr) throw delDriverErr;

      const { error } = await supabase.from("employees").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: employeeKeys.all });
      qc.invalidateQueries({ queryKey: ["drivers"] });
      qc.invalidateQueries({ queryKey: ["payslips"] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["vehicles"] });
      qc.invalidateQueries({ queryKey: ["transactions"] });
    },
  });
}
