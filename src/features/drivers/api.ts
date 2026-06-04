import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { DriverRating, DriverRow, DriverStatus, DriverType } from "@/types/database";

export const driverKeys = {
  all: ["drivers"] as const,
  list: () => [...driverKeys.all, "list"] as const,
};

/** True when a driver row is marked Inactive. Used by every consumer that
 *  renders drivers (lists, pickers, tables) to grey them out. */
export function isInactiveDriver(d: { status: DriverStatus } | null | undefined): boolean {
  return d?.status === "Inactive";
}

/** Tailwind class applied to any element rendering an inactive driver. Kept
 *  as a constant so the visual treatment stays consistent across the app. */
export const INACTIVE_DRIVER_CLASS = "opacity-50 grayscale";

async function fetchDrivers(): Promise<DriverRow[]> {
  const { data, error } = await supabase
    .from("drivers")
    .select("*")
    .order("code", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export function useDrivers() {
  return useQuery({ queryKey: driverKeys.list(), queryFn: fetchDrivers });
}

export interface CreateDriverInput {
  full_name: string;
  phone: string | null;
  email: string | null;
  id_number: string | null;
  status: DriverStatus;
  rating: DriverRating;
  type: DriverType;
  /** Must be set when `type === 'Salaried'`; must be null when `'Rental'`. */
  employee_id: string | null;
  deposit_balance: number;
  loan_balance: number;
  join_date: string;
  /** Rental-only payment schedule. All null when no schedule is configured. */
  payment_frequency: "Monthly" | "Fortnightly" | "Weekly" | null;
  payment_day: number | null;
  payment_amount: number | null;
  grace_hours: number;
  notes: string | null;
}

// Compute the next available code by reading the highest existing one and
// incrementing. Counting rows is unsafe because deletions leave gaps that
// would collide with surviving rows on the next insert (postgres returns
// 23505 / HTTP 409 on the unique `code` constraint).
async function nextCode(table: "drivers" | "loans", prefix: "D" | "L"): Promise<string> {
  const { data, error } = await supabase
    .from(table)
    .select("code")
    .like("code", `${prefix}%`)
    .order("code", { ascending: false })
    .limit(1);
  if (error) throw error;
  const last = (data?.[0] as { code?: string } | undefined)?.code;
  const n = last ? Number.parseInt(last.slice(1), 10) : 0;
  const next = Number.isFinite(n) ? n + 1 : 1;
  return `${prefix}${String(next).padStart(3, "0")}`;
}

// Insert with auto-retry on unique-violation (race between two concurrent
// creators picking the same code). We retry by re-reading `max(code)`.
async function insertWithCodeRetry<T extends { code: string }>(
  table: "drivers" | "loans",
  prefix: "D" | "L",
  build: (code: string) => Omit<T, "code"> & { code: string },
  select = "id",
): Promise<{ id: string }> {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = await nextCode(table, prefix);
    const { data, error } = await supabase
      .from(table)
      .insert(build(code))
      .select(select)
      .single();
    if (!error) return data as unknown as { id: string };
    // 23505 = unique_violation. Retry; anything else bubbles up.
    if ((error as { code?: string }).code !== "23505") throw error;
  }
  throw new Error(`Could not allocate a unique ${prefix} code after 5 attempts`);
}

export function useCreateDriver() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateDriverInput) => {
      const driver = await insertWithCodeRetry("drivers", "D", (code) => ({ code, ...input }));
      if (input.loan_balance > 0) {
        await insertWithCodeRetry("loans", "L", (code) => ({
          code,
          driver_id: driver.id,
          issue_date: input.join_date,
          amount: input.loan_balance,
          repaid: 0,
          status: "Open" as const,
          reason: "Initial balance",
        }));
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: driverKeys.all });
      qc.invalidateQueries({ queryKey: ["loans"] });
    },
  });
}

export function useUpdateDriver() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: CreateDriverInput }) => {
      const { error } = await supabase.from("drivers").update(input).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: driverKeys.all });
    },
  });
}

export function useDeleteDriver() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("drivers").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: driverKeys.all });
      // Loans cascade; vehicles.assigned_driver_id / transactions.driver_id get nulled.
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["vehicles"] });
      qc.invalidateQueries({ queryKey: ["transactions"] });
    },
  });
}
