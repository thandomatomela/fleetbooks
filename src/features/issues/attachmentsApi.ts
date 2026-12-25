import {
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { IssueAttachmentRow } from "@/types/database";

import { issueKeys } from "./api";

const BUCKET = "issue-attachments";

export function useIssueAttachments(
  issueId: string | undefined,
) {
  return useQuery({
    queryKey: issueId
      ? issueKeys.attachments(issueId)
      : issueKeys.attachments("_"),
    enabled: !!issueId,
    queryFn: async (): Promise<IssueAttachmentRow[]> => {
      const { data, error } = await supabase
        .from("issue_attachments")
        .select("*")
        .eq("issue_id", issueId!)
        .order("created_at", { ascending: false });

      if (error) throw error;

      return (data as IssueAttachmentRow[] | null) ?? [];
    },
  });
}

/** Generate a short-lived URL for an authorized attachment. */
export async function signedUrlFor(
  storagePath: string,
): Promise<string> {
  const { data, error } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(storagePath, 60);

  if (error) throw error;

  return data.signedUrl;
}

export function useUploadAttachment() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({
      issueId,
      file,
    }: {
      issueId: string;
      file: File;
    }) => {
      // One folder per issue so deletes can be scoped cleanly.
      const ext = file.name.includes(".")
        ? file.name.slice(file.name.lastIndexOf("."))
        : "";

      const path = `${issueId}/${Date.now()}-${Math.random()
        .toString(16)
        .slice(2, 8)}${ext}`;

      const { error: upErr } = await supabase.storage
        .from(BUCKET)
        .upload(path, file, {
          contentType: file.type || undefined,
          upsert: false,
        });

      if (upErr) throw upErr;

      const { error: insErr } = await supabase
        .from("issue_attachments")
        .insert({
          issue_id: issueId,
          storage_path: path,
          file_name: file.name,
          content_type: file.type || null,
          size_bytes: file.size,
        });

      if (insErr) {
        // Attempt to clean up the orphaned object.
        await supabase.storage.from(BUCKET).remove([path]);
        throw insErr;
      }
    },
    onSuccess: (_d, { issueId }) => {
      qc.invalidateQueries({
        queryKey: issueKeys.attachments(issueId),
      });
    },
  });
}

export function useDeleteAttachment() {
  const qc = useQueryClient();

  return useMutation({
    mutationFn: async ({
      id,
      storagePath,
      issueId,
    }: {
      id: string;
      storagePath: string;
      issueId: string;
    }) => {
      const { error: delErr } = await supabase
        .from("issue_attachments")
        .delete()
        .eq("id", id);

      if (delErr) throw delErr;

      const { error: rmErr } = await supabase.storage
        .from(BUCKET)
        .remove([storagePath]);

      // Don't fail if the object is already gone.
      if (rmErr && !/not\s*found/i.test(rmErr.message)) {
        throw rmErr;
      }

      return issueId;
    },
    onSuccess: (issueId) => {
      qc.invalidateQueries({
        queryKey: issueKeys.attachments(issueId),
      });
    },
  });
}