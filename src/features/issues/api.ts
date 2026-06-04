import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type {
  IssueCategory,
  IssuePriority,
  IssueStatus,
  VehicleIssueRow,
} from "@/types/database";

export const issueKeys = {
  all: ["issues"] as const,
  list: () => [...issueKeys.all, "list"] as const,
  byVehicle: (vehicleId: string) => [...issueKeys.all, "vehicle", vehicleId] as const,
  comments: (issueId: string) => [...issueKeys.all, "comments", issueId] as const,
  attachments: (issueId: string) => [...issueKeys.all, "attachments", issueId] as const,
};

async function fetchIssues(): Promise<VehicleIssueRow[]> {
  const { data, error } = await supabase
    .from("vehicle_issues")
    .select("*")
    .order("reported_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export function useIssues() {
  return useQuery({ queryKey: issueKeys.list(), queryFn: fetchIssues });
}

export function useVehicleIssues(vehicleId: string | undefined) {
  return useQuery({
    queryKey: vehicleId ? issueKeys.byVehicle(vehicleId) : issueKeys.byVehicle("_"),
    enabled: !!vehicleId,
    queryFn: async (): Promise<VehicleIssueRow[]> => {
      const { data, error } = await supabase
        .from("vehicle_issues")
        .select("*")
        .eq("vehicle_id", vehicleId!)
        .order("reported_date", { ascending: false });
      if (error) throw error;
      return (data as VehicleIssueRow[] | null) ?? [];
    },
  });
}

export interface CreateIssueInput {
  vehicle_id: string;
  title: string;
  description: string | null;
  category: IssueCategory;
  subcategory: string | null;
  priority: IssuePriority;
  status: IssueStatus;
  reported_date: string;
  due_date: string | null;
  /** Snapshot of whoever was assigned to the vehicle at report time. Kept on
   * the row so "problem driver" analytics stay honest after a reassignment. */
  reported_by_driver_id: string | null;
  /** Optional up-front cost estimate, in ZAR. Null when not provided. */
  cost_estimate: number | null;
}

async function nextIssueCode(): Promise<string> {
  const { count, error } = await supabase
    .from("vehicle_issues")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return `I${String((count ?? 0) + 1).padStart(3, "0")}`;
}

export function useCreateIssue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateIssueInput): Promise<VehicleIssueRow> => {
      const code = await nextIssueCode();
      const { data, error } = await supabase
        .from("vehicle_issues")
        .insert({ code, ...input })
        .select("*")
        .single();
      if (error) throw error;
      return data as VehicleIssueRow;
    },
    onSuccess: (_data, input) => {
      qc.invalidateQueries({ queryKey: issueKeys.all });
      qc.invalidateQueries({ queryKey: issueKeys.byVehicle(input.vehicle_id) });
    },
  });
}

export interface UpdateIssueInput extends CreateIssueInput {
  resolved_date: string | null;
  resolution_note: string | null;
  linked_maintenance_id: string | null;
  linked_transaction_id: string | null;
}

export function useUpdateIssue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: UpdateIssueInput }) => {
      const { error } = await supabase.from("vehicle_issues").update(input).eq("id", id);
      if (error) throw error;
    },
    onSuccess: (_d, { input }) => {
      qc.invalidateQueries({ queryKey: issueKeys.all });
      qc.invalidateQueries({ queryKey: issueKeys.byVehicle(input.vehicle_id) });
    },
  });
}

export function useDeleteIssue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("vehicle_issues").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: issueKeys.all });
    },
  });
}

export interface ResolveIssueInput {
  resolved_date: string;
  resolution_note: string;
  linked_maintenance_id: string | null;
  linked_transaction_id: string | null;
}

export function useResolveIssue() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: ResolveIssueInput }) => {
      const { error } = await supabase
        .from("vehicle_issues")
        .update({ status: "Resolved" as IssueStatus, ...input })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: issueKeys.all });
    },
  });
}
