import { useState } from "react";
import { toast } from "sonner";
import { Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { QueryState } from "@/components/shared/QueryState";

import { useCreateComment, useDeleteComment, useIssueComments } from "./commentsApi";

interface Props {
  issueId: string;
}

export function IssueCommentsPanel({ issueId }: Props) {
  const comments = useIssueComments(issueId);
  const create = useCreateComment();
  const del = useDeleteComment();

  const [author, setAuthor] = useState("");
  const [body, setBody] = useState("");

  async function onAdd() {
    const text = body.trim();
    if (!text) return;
    try {
      await create.mutateAsync({
        issue_id: issueId,
        body: text,
        author: author.trim() || null,
      });
      setBody("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to add comment");
    }
  }

  async function onDelete(id: string) {
    if (!window.confirm("Delete this comment?")) return;
    try {
      await del.mutateAsync({ id, issueId });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete comment");
    }
  }

  const list = comments.data ?? [];

  return (
    <div className="space-y-3">
      <QueryState
        isLoading={comments.isLoading}
        isError={comments.isError}
        isEmpty={!comments.isLoading && list.length === 0}
        emptyMessage="No comments yet. Add the first one below."
      >
        <ul className="space-y-2">
          {list.map((c) => (
            <li key={c.id} className="rounded-md border bg-muted/30 p-3 text-sm">
              <div className="mb-1 flex items-center justify-between">
                <div className="text-xs font-medium text-muted-foreground">
                  {c.author ?? "Unknown"}
                  <span className="mx-1">·</span>
                  {new Date(c.created_at).toLocaleString()}
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="h-7 w-7"
                  onClick={() => onDelete(c.id)}
                  aria-label="Delete comment"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              </div>
              <p className="whitespace-pre-wrap">{c.body}</p>
            </li>
          ))}
        </ul>
      </QueryState>

      <div className="rounded-md border p-3">
        <div className="grid grid-cols-1 gap-2 md:grid-cols-[160px_1fr]">
          <Input
            placeholder="Your name (optional)"
            value={author}
            onChange={(e) => setAuthor(e.target.value)}
          />
          <Textarea
            rows={2}
            placeholder="Add a comment…"
            value={body}
            onChange={(e) => setBody(e.target.value)}
          />
        </div>
        <div className="mt-2 flex justify-end">
          <Button type="button" size="sm" onClick={onAdd} disabled={!body.trim() || create.isPending}>
            {create.isPending ? "Adding…" : "Add comment"}
          </Button>
        </div>
      </div>
    </div>
  );
}
