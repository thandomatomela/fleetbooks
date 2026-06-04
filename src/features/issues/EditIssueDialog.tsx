import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { VehicleIssueRow } from "@/types/database";

import { EditIssueForm } from "./EditIssueForm";
import { IssueAttachmentsPanel } from "./IssueAttachmentsPanel";
import { IssueCommentsPanel } from "./IssueCommentsPanel";
import { priorityBadgeVariant, statusBadgeVariant } from "./helpers";

interface Props {
  issue: VehicleIssueRow | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EditIssueDialog({ issue, open, onOpenChange }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        {issue ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">{issue.code}</span>
                <span>{issue.title}</span>
                <Badge variant={priorityBadgeVariant(issue.priority)}>{issue.priority}</Badge>
                <Badge variant={statusBadgeVariant(issue.status)}>{issue.status}</Badge>
              </DialogTitle>
            </DialogHeader>

            <section className="space-y-2">
              <h3 className="text-sm font-semibold">Details</h3>
              <EditIssueForm issue={issue} onDone={() => onOpenChange(false)} />
            </section>

            <section className="space-y-2 border-t pt-4">
              <h3 className="text-sm font-semibold">Comments</h3>
              <IssueCommentsPanel issueId={issue.id} />
            </section>

            <section className="space-y-2 border-t pt-4">
              <h3 className="text-sm font-semibold">Attachments</h3>
              <IssueAttachmentsPanel issueId={issue.id} />
            </section>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
