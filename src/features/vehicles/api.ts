import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import { withTimeout } from "@/lib/with-timeout";
import type { VehicleRow, VehicleStatus, VehicleType, VehicleUseType } from "@/types/database";

export const vehicleKeys = {
  all: ["vehicles"] as const,
  list: () => [...vehicleKeys.all, "list"] as const,
  detail: (id: string) => [...vehicleKeys.all, "detail", id] as const,
};

async function fetchVehicles(): Promise<VehicleRow[]> {
  const { data, error } = await supabase
    .from("vehicles")
    .select("*")
    .order("code", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export function useVehicles() {
  return useQuery({ queryKey: vehicleKeys.list(), queryFn: fetchVehicles });
}

export function useVehicle(id: string | undefined) {
  return useQuery({
    queryKey: id ? vehicleKeys.detail(id) : vehicleKeys.detail("_"),
    enabled: !!id,
    queryFn: async (): Promise<VehicleRow | null> => {
      const { data, error } = await supabase
        .from("vehicles")
        .select("*")
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return (data as VehicleRow | null) ?? null;
    },
  });
}

export interface CreateVehicleInput {
  type: VehicleType;
  use_type: VehicleUseType;
  make: string;
  model: string;
  registration: string;
  odometer_km: number;
  next_service_km: number;
  status: VehicleStatus;
  weekly_target: number;
  license_due: string | null;
  notes: string | null;
}

// Highest-code-plus-one (count(*) is unsafe — deletions create gaps that
// collide with surviving rows on the next insert, surfacing as HTTP 409 on
// the unique `code` constraint).
async function nextVehicleCode(): Promise<string> {
  const { data, error } = await withTimeout(
    (async () =>
      await supabase
        .from("vehicles")
        .select("code")
        .like("code", "V%")
        .order("code", { ascending: false })
        .limit(1))(),
    8000,
    "next vehicle code lookup",
  );
  if (error) throw error;
  const last = (data?.[0] as { code?: string } | undefined)?.code;
  const n = last ? Number.parseInt(last.slice(1), 10) : 0;
  const next = Number.isFinite(n) ? n + 1 : 1;
  return `V${String(next).padStart(3, "0")}`;
}

export function useCreateVehicle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateVehicleInput) => {
      for (let attempt = 0; attempt < 5; attempt += 1) {
        const code = await nextVehicleCode();
        const { error } = await withTimeout(
          (async () => await supabase.from("vehicles").insert({ code, ...input }))(),
          8000,
          "vehicle insert",
        );
        if (!error) return;
        if ((error as { code?: string }).code !== "23505") throw error;
      }
      throw new Error("Could not allocate a unique vehicle code after 5 attempts");
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: vehicleKeys.all });
    },
  });
}

interface AssignDriverInput {
  vehicleId: string;
  driverId: string | null;
}

export function useAssignDriver() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ vehicleId, driverId }: AssignDriverInput) => {
      const { error } = await supabase
        .from("vehicles")
        .update({
          assigned_driver_id: driverId,
          status: driverId ? "Assigned" : "Available",
        })
        .eq("id", vehicleId);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: vehicleKeys.all });
      qc.invalidateQueries({ queryKey: ["drivers"] });
    },
  });
}

export function useUpdateVehicle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: CreateVehicleInput }) => {
      const { error } = await supabase.from("vehicles").update(input).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: vehicleKeys.all });
    },
  });
}

export function useDeleteVehicle() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("vehicles").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: vehicleKeys.all });
      // Maintenance cascades in the DB; parts / transactions get nulled.
      qc.invalidateQueries({ queryKey: ["maintenance"] });
      qc.invalidateQueries({ queryKey: ["parts"] });
      qc.invalidateQueries({ queryKey: ["transactions"] });
    },
  });
}
