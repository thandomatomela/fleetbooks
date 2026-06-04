import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { PartRow } from "@/types/database";

export const partKeys = {
  all: ["parts"] as const,
  list: () => [...partKeys.all, "list"] as const,
  byVehicle: (vehicleId: string) => [...partKeys.all, "vehicle", vehicleId] as const,
};

async function fetchParts(): Promise<PartRow[]> {
  const { data, error } = await supabase
    .from("parts")
    .select("*")
    .order("purchase_date", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export function useParts() {
  return useQuery({ queryKey: partKeys.list(), queryFn: fetchParts });
}

export function useVehicleParts(vehicleId: string | undefined) {
  return useQuery({
    queryKey: vehicleId ? partKeys.byVehicle(vehicleId) : partKeys.byVehicle("_"),
    enabled: !!vehicleId,
    queryFn: async (): Promise<PartRow[]> => {
      const { data, error } = await supabase
        .from("parts")
        .select("*")
        .eq("vehicle_id", vehicleId!)
        .order("purchase_date", { ascending: false });
      if (error) throw error;
      return (data as PartRow[] | null) ?? [];
    },
  });
}

export interface CreatePartInput {
  purchase_date: string;
  vehicle_id: string | null;
  maintenance_id: string | null;
  part_name: string;
  supplier: string | null;
  qty: number;
  unit_cost: number;
}

async function nextPartCode(): Promise<string> {
  const { count, error } = await supabase
    .from("parts")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return `P${String((count ?? 0) + 1).padStart(3, "0")}`;
}

export function useCreatePart() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreatePartInput) => {
      const code = await nextPartCode();
      const { error } = await supabase.from("parts").insert({ code, ...input });
      if (error) throw error;
    },
    onSuccess: (_data, input) => {
      qc.invalidateQueries({ queryKey: partKeys.all });
      if (input.vehicle_id) {
        qc.invalidateQueries({ queryKey: partKeys.byVehicle(input.vehicle_id) });
      }
    },
  });
}

export function useUpdatePart() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: CreatePartInput }) => {
      const { error } = await supabase.from("parts").update(input).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_data, { input }) => {
      qc.invalidateQueries({ queryKey: partKeys.all });
      if (input.vehicle_id) {
        qc.invalidateQueries({ queryKey: partKeys.byVehicle(input.vehicle_id) });
      }
    },
  });
}

export function useDeletePart() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("parts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: partKeys.all });
    },
  });
}
