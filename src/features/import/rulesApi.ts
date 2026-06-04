import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { CategorizationRuleRow, TxType } from "@/types/database";

export const categorizationRuleKeys = {
  all: ["categorization_rules"] as const,
  list: () => [...categorizationRuleKeys.all, "list"] as const,
};

async function fetchRules(): Promise<CategorizationRuleRow[]> {
  const { data, error } = await supabase
    .from("categorization_rules")
    .select("*")
    .order("match_count", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export function useCategorizationRules() {
  return useQuery({ queryKey: categorizationRuleKeys.list(), queryFn: fetchRules });
}

export interface CreateRuleInput {
  pattern: string;
  category: string;
  tx_type: TxType | null;
}

export function useCreateRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateRuleInput) => {
      const trimmed = input.pattern.trim();
      if (!trimmed) throw new Error("Pattern cannot be empty");
      const { error } = await supabase
        .from("categorization_rules")
        .upsert(
          { pattern: trimmed, category: input.category, tx_type: input.tx_type },
          { onConflict: "pattern,tx_type" },
        );
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: categorizationRuleKeys.all });
    },
  });
}

export function useDeleteRule() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("categorization_rules").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: categorizationRuleKeys.all });
    },
  });
}

/**
 * Increment match_count for a rule. Fire-and-forget — not awaited by the UI, a
 * failure here is harmless (stats, not data).
 */
export async function bumpRuleMatchCount(id: string, current: number): Promise<void> {
  await supabase
    .from("categorization_rules")
    .update({ match_count: current + 1 })
    .eq("id", id);
}
