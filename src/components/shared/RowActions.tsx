import { Loader2, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";

interface RowActionsProps {
  /** Opens the edit dialog for this row. */
  onEdit: () => void;
  /** Async delete handler. */
  onDelete: () => Promise<void>;
  /** Shown in the confirm() prompt before deleting. */
  confirmMessage: string;
  /** True while the delete mutation is in flight. */
  deleting?: boolean;
  /** Hide the actions entirely (e.g. read-only rows). */
  disabled?: boolean;
}

export function RowActions({
  onEdit,
  onDelete,
  confirmMessage,
  deleting = false,
  disabled = false,
}: RowActionsProps) {
  const handleDelete = async (event: React.MouseEvent) => {
    event.stopPropagation();
    if (!window.confirm(confirmMessage)) return;
    try {
      await onDelete();
      toast.success("Deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete");
    }
  };

  if (disabled) return null;

  return (
    <div className="flex items-center justify-end gap-1" onClick={(e) => e.stopPropagation()}>
      <Button
        variant="ghost"
        size="icon"
        onClick={(e) => {
          e.stopPropagation();
          onEdit();
        }}
        aria-label="Edit"
      >
        <Pencil className="h-4 w-4" />
      </Button>
      <Button
        variant="ghost"
        size="icon"
        onClick={handleDelete}
        disabled={deleting}
        aria-label="Delete"
        className="text-destructive hover:text-destructive"
      >
        {deleting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
      </Button>
    </div>
  );
}
