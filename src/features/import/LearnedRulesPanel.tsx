import { useState } from "react";
import { toast } from "sonner";
import { ChevronDown, Trash2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

import { useCategorizationRules, useDeleteRule } from "./rulesApi";

export function LearnedRulesPanel() {
  const rules = useCategorizationRules();
  const del = useDeleteRule();
  const [open, setOpen] = useState(false);

  const list = rules.data ?? [];

  async function remove(id: string, pattern: string) {
    if (!window.confirm(`Forget the rule "${pattern}"? Future imports will fall back to the built-in engine.`)) return;
    try {
      await del.mutateAsync(id);
      toast.success("Rule removed");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to remove rule");
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="flex w-full items-center justify-between gap-3 text-left"
        >
          <CardTitle className="text-base">
            Learned rules <span className="text-muted-foreground">({list.length})</span>
          </CardTitle>
          <ChevronDown
            className={`h-4 w-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
          />
        </button>
      </CardHeader>
      {open ? (
        <CardContent className="p-0">
          {list.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-muted-foreground">
              No saved rules yet. When you override a suggested category on the Missing-in-app list
              and tick "Remember", the pattern is saved here.
            </p>
          ) : (
            <ul className="divide-y">
              {list.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-3 px-4 py-2 text-sm"
                >
                  <code className="rounded bg-muted px-2 py-0.5 text-xs">{r.pattern}</code>
                  <span className="min-w-0 flex-1 truncate text-muted-foreground">
                    → {r.category}
                  </span>
                  <Badge variant="outline" className="shrink-0">
                    {r.tx_type ?? "Any"}
                  </Badge>
                  <Badge variant="secondary" className="shrink-0">
                    {r.match_count} hit{r.match_count === 1 ? "" : "s"}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7"
                    disabled={del.isPending}
                    onClick={() => remove(r.id, r.pattern)}
                    aria-label="Delete rule"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      ) : null}
    </Card>
  );
}
