import { useMemo } from "react";
import { Link } from "react-router-dom";
import { Siren } from "lucide-react";

import { Button } from "@/components/ui/button";

import { useIssues } from "./api";
import { isOverdue, priorityRank, todayIso } from "./helpers";

/**
 * Dashboard banner. Only renders when at least one issue is currently
 * overdue (past due_date, still open). Links straight through to the
 * Issues page with the default "Open" filter pre-applied.
 */
export function OverdueIssuesBanner() {
  const issues = useIssues();
  const today = todayIso();

  const overdue = useMemo(() => {
    return (issues.data ?? [])
      .filter((i) => isOverdue(i, today))
      .sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority));
  }, [issues.data, today]);

  if (overdue.length === 0) return null;

  const top = overdue.slice(0, 3);

  return (
    <div className="flex flex-col gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 md:flex-row md:items-center md:justify-between">
      <div className="flex items-start gap-2">
        <Siren className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-medium">
            {overdue.length} issue{overdue.length === 1 ? "" : "s"} overdue
          </p>
          <p className="text-xs">
            {top.map((i) => `${i.code} · ${i.title}`).join("  ·  ")}
            {overdue.length > top.length ? `  · +${overdue.length - top.length} more` : ""}
          </p>
        </div>
      </div>
      <Button asChild size="sm" variant="outline" className="border-amber-400 bg-white">
        <Link to="/issues">Review now</Link>
      </Button>
    </div>
  );
}
