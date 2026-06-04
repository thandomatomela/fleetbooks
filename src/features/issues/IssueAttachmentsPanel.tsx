import { useRef } from "react";
import { toast } from "sonner";
import { ExternalLink, Paperclip, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { QueryState } from "@/components/shared/QueryState";

import {
  publicUrlFor,
  useDeleteAttachment,
  useIssueAttachments,
  useUploadAttachment,
} from "./attachmentsApi";

interface Props {
  issueId: string;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export function IssueAttachmentsPanel({ issueId }: Props) {
  const attachments = useIssueAttachments(issueId);
  const upload = useUploadAttachment();
  const del = useDeleteAttachment();
  const inputRef = useRef<HTMLInputElement>(null);

  async function onPick(files: FileList | null) {
    if (!files || files.length === 0) return;
    for (const file of Array.from(files)) {
      try {
        await upload.mutateAsync({ issueId, file });
      } catch (err) {
        toast.error(err instanceof Error ? err.message : `Failed to upload ${file.name}`);
      }
    }
    if (inputRef.current) inputRef.current.value = "";
  }

  async function onRemove(id: string, storagePath: string, name: string) {
    if (!window.confirm(`Remove ${name}?`)) return;
    try {
      await del.mutateAsync({ id, storagePath, issueId });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete attachment");
    }
  }

  const list = attachments.data ?? [];

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          Photos, quotes, licence discs — anything that helps someone resolve the issue.
        </p>
        <div>
          <input
            ref={inputRef}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => onPick(e.target.files)}
          />
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => inputRef.current?.click()}
            disabled={upload.isPending}
          >
            <Paperclip className="mr-2 h-3.5 w-3.5" />
            {upload.isPending ? "Uploading…" : "Attach files"}
          </Button>
        </div>
      </div>

      <QueryState
        isLoading={attachments.isLoading}
        isError={attachments.isError}
        isEmpty={!attachments.isLoading && list.length === 0}
        emptyMessage="No attachments yet."
      >
        <ul className="divide-y rounded-md border">
          {list.map((a) => {
            const url = publicUrlFor(a.storage_path);
            return (
              <li key={a.id} className="flex items-center justify-between gap-2 p-2 text-sm">
                <div className="min-w-0 flex-1">
                  <a
                    href={url}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 truncate font-medium hover:underline"
                  >
                    <span className="truncate">{a.file_name}</span>
                    <ExternalLink className="h-3 w-3 shrink-0 opacity-60" />
                  </a>
                  <p className="text-xs text-muted-foreground">
                    {a.content_type ?? "file"} · {formatBytes(a.size_bytes ?? 0)}
                    <span className="mx-1">·</span>
                    {new Date(a.created_at).toLocaleString()}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => onRemove(a.id, a.storage_path, a.file_name)}
                  aria-label="Delete attachment"
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      </QueryState>
    </div>
  );
}
