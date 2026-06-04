import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { ReconciliationRow } from "@/types/database";
import { accountKeys } from "@/features/accounts/api";
import { transactionKeys } from "@/features/transactions/api";

export const reconciliationKeys = {
  all: ["reconciliations"] as const,
  list: () => [...reconciliationKeys.all, "list"] as const,
  byAccount: (accountId: string) =>
    [...reconciliationKeys.all, "account", accountId] as const,
};

async function fetchReconciliations(): Promise<ReconciliationRow[]> {
  const { data, error } = await supabase
    .from("reconciliations")
    .select("*")
    .order("statement_date", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export function useReconciliations() {
  return useQuery({
    queryKey: reconciliationKeys.list(),
    queryFn: fetchReconciliations,
  });
}

async function nextTxCode(): Promise<string> {
  const { count, error } = await supabase
    .from("transactions")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return `T${String((count ?? 0) + 1).padStart(3, "0")}`;
}

export interface SaveReconciliationInput {
  account_id: string;
  statement_date: string;
  actual_balance: number;
  expected_balance: number;
  notes: string | null;
  /** When true, also post a signed "Reconciliation" transaction to close the delta. */
  post_adjustment: boolean;
}

export function useSaveReconciliation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: SaveReconciliationInput) => {
      const delta = Number((input.actual_balance - input.expected_balance).toFixed(2));

      let adjustment_tx_id: string | null = null;

      if (input.post_adjustment && delta !== 0) {
        const amount = Math.abs(delta);
        const type: "Income" | "Expense" = delta > 0 ? "Income" : "Expense";
        const code = await nextTxCode();
        const { data: txRow, error: txErr } = await supabase
          .from("transactions")
          .insert({
            code,
            tx_date: input.statement_date,
            type,
            category: "Reconciliation",
            amount,
            account_id: input.account_id,
            vehicle_id: null,
            driver_id: null,
            note: `Reconciliation adjustment for ${input.statement_date}`,
          })
          .select("id")
          .single();
        if (txErr) throw txErr;
        adjustment_tx_id = txRow?.id ?? null;
      }

      const { error } = await supabase.from("reconciliations").insert({
        account_id: input.account_id,
        statement_date: input.statement_date,
        actual_balance: input.actual_balance,
        expected_balance: input.expected_balance,
        adjustment_tx_id,
        notes: input.notes,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: reconciliationKeys.all });
      qc.invalidateQueries({ queryKey: transactionKeys.all });
      qc.invalidateQueries({ queryKey: accountKeys.all });
    },
  });
}

export function useDeleteReconciliation() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // Look up the linked adjustment transaction first so we can reverse its
      // effect on the account balance when the reconciliation is undone.
      const { data: rec, error: fetchErr } = await supabase
        .from("reconciliations")
        .select("adjustment_tx_id")
        .eq("id", id)
        .single();
      if (fetchErr) throw fetchErr;

      const { error: delErr } = await supabase.from("reconciliations").delete().eq("id", id);
      if (delErr) throw delErr;

      if (rec?.adjustment_tx_id) {
        const { error: txErr } = await supabase
          .from("transactions")
          .delete()
          .eq("id", rec.adjustment_tx_id);
        if (txErr) throw txErr;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: reconciliationKeys.all });
      qc.invalidateQueries({ queryKey: transactionKeys.all });
      qc.invalidateQueries({ queryKey: accountKeys.all });
    },
  });
}
