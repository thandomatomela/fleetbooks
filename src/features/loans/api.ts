import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { LoanRow, LoanStatus } from "@/types/database";
import { driverKeys } from "@/features/drivers/api";

export const loanKeys = {
  all: ["loans"] as const,
  list: () => [...loanKeys.all, "list"] as const,
};

async function fetchLoans(): Promise<LoanRow[]> {
  const { data, error } = await supabase
    .from("loans")
    .select("*")
    .order("issue_date", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export function useLoans() {
  return useQuery({ queryKey: loanKeys.list(), queryFn: fetchLoans });
}

export interface CreateLoanInput {
  driver_id: string;
  issue_date: string;
  amount: number;
  repaid: number;
  status: LoanStatus;
  reason: string | null;
}

async function nextLoanCode(): Promise<string> {
  const { count, error } = await supabase
    .from("loans")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return `L${String((count ?? 0) + 1).padStart(3, "0")}`;
}

export function useCreateLoan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateLoanInput) => {
      const code = await nextLoanCode();
      const { error } = await supabase.from("loans").insert({ code, ...input });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: loanKeys.all });
      qc.invalidateQueries({ queryKey: driverKeys.all });
    },
  });
}

export function useUpdateLoan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: CreateLoanInput }) => {
      const { error } = await supabase.from("loans").update(input).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: loanKeys.all });
      qc.invalidateQueries({ queryKey: driverKeys.all });
    },
  });
}

export function useDeleteLoan() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("loans").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: loanKeys.all });
      qc.invalidateQueries({ queryKey: driverKeys.all });
    },
  });
}
