import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { MaintStatus, MaintType, MaintenanceRow } from "@/types/database";
import { vehicleKeys } from "@/features/vehicles/api";

export const maintenanceKeys = {
  all: ["maintenance"] as const,
  list: () => [...maintenanceKeys.all, "list"] as const,
  byVehicle: (vehicleId: string) =>
    [...maintenanceKeys.all, "vehicle", vehicleId] as const,
};

async function fetchMaintenance(): Promise<MaintenanceRow[]> {
  const { data, error } = await supabase
    .from("maintenance")
    .select("*")
    .order("service_date", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export function useMaintenance() {
  return useQuery({ queryKey: maintenanceKeys.list(), queryFn: fetchMaintenance });
}

export function useVehicleMaintenance(vehicleId: string | undefined) {
  return useQuery({
    queryKey: vehicleId
      ? maintenanceKeys.byVehicle(vehicleId)
      : maintenanceKeys.byVehicle("_"),
    enabled: !!vehicleId,
    queryFn: async (): Promise<MaintenanceRow[]> => {
      const { data, error } = await supabase
        .from("maintenance")
        .select("*")
        .eq("vehicle_id", vehicleId!)
        .order("service_date", { ascending: false });
      if (error) throw error;
      return (data as MaintenanceRow[] | null) ?? [];
    },
  });
}

export interface CreateMaintenanceInput {
  vehicle_id: string;
  service_date: string;
  type: MaintType;
  cost: number;
  provider: string | null;
  odometer_km: number;
  next_service_km: number;
  status: MaintStatus;
  notes: string | null;
}

async function nextMaintenanceCode(): Promise<string> {
  const { count, error } = await supabase
    .from("maintenance")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return `M${String((count ?? 0) + 1).padStart(3, "0")}`;
}

export function useCreateMaintenance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateMaintenanceInput): Promise<MaintenanceRow> => {
      const code = await nextMaintenanceCode();
      const { data, error: insertErr } = await supabase
        .from("maintenance")
        .insert({ code, ...input })
        .select("*")
        .single();
      if (insertErr) throw insertErr;

      // Keep the vehicle's rolling odometer / next-service fields in sync.
      const { error: updateErr } = await supabase
        .from("vehicles")
        .update({
          odometer_km: input.odometer_km,
          next_service_km: input.next_service_km,
        })
        .eq("id", input.vehicle_id);
      if (updateErr) throw updateErr;

      return data as MaintenanceRow;
    },
    onSuccess: (_data, input) => {
      qc.invalidateQueries({ queryKey: maintenanceKeys.all });
      qc.invalidateQueries({ queryKey: vehicleKeys.all });
      qc.invalidateQueries({ queryKey: vehicleKeys.detail(input.vehicle_id) });
    },
  });
}

export function useUpdateMaintenance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: CreateMaintenanceInput }) => {
      const { error } = await supabase.from("maintenance").update(input).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_data, { input }) => {
      qc.invalidateQueries({ queryKey: maintenanceKeys.all });
      qc.invalidateQueries({ queryKey: maintenanceKeys.byVehicle(input.vehicle_id) });
    },
  });
}

export function useDeleteMaintenance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id }: { id: string; vehicleId: string }) => {
      const { error } = await supabase.from("maintenance").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_data, { vehicleId }) => {
      qc.invalidateQueries({ queryKey: maintenanceKeys.all });
      qc.invalidateQueries({ queryKey: maintenanceKeys.byVehicle(vehicleId) });
      qc.invalidateQueries({ queryKey: ["parts"] });
    },
  });
}
