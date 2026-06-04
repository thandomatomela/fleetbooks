import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { IssueCommentRow } from "@/types/database";

import { issueKeys } from "./api";

export function useIssueComments(issueId: string | undefined) {
  return useQuery({
    queryKey: issueId ? issueKeys.comments(issueId) : issueKeys.comments("_"),
    enabled: !!issueId,
    queryFn: async (): Promise<IssueCommentRow[]> => {
      const { data, error } = await supabase
        .from("issue_comments")
        .select("*")
        .eq("issue_id", issueId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data as IssueCommentRow[] | null) ?? [];
    },
  });
}

export interface CreateCommentInput {
  issue_id: string;
  body: string;
  author: string | null;
}

export function useCreateComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateCommentInput) => {
      const { error } = await supabase.from("issue_comments").insert(input);
      if (error) throw error;
    },
    onSuccess: (_d, input) => {
      qc.invalidateQueries({ queryKey: issueKeys.comments(input.issue_id) });
    },
  });
}

export function useDeleteComment() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, issueId }: { id: string; issueId: string }) => {
      const { error } = await supabase.from("issue_comments").delete().eq("id", id);
      if (error) throw error;
      return issueId;
    },
    onSuccess: (issueId) => {
      qc.invalidateQueries({ queryKey: issueKeys.comments(issueId) });
    },
  });
}
