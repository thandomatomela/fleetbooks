import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Undo2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField } from "@/components/shared/FormField";
import { MonthNavigator } from "@/components/shared/MonthNavigator";
import { QueryState } from "@/components/shared/QueryState";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { currentMonth, dateInMonth, formatMonthLabel, isSameMonth, type MonthCursor } from "@/lib/date";
import { formatDate, money } from "@/lib/format";
import type { AccountRow } from "@/types/database";
import { useAccountBalances } from "@/features/accounts/api";

import { useDeleteReconciliation, useReconciliations, useSaveReconciliation } from "./api";

export function ReconcilePage() {
  const [cursor, setCursor] = useState<MonthCursor>(() => currentMonth());
  const balances = useAccountBalances();
  const reconciliations = useReconciliations();

  const active = balances.data.filter((b) => b.account.is_active);
  const isCurrent = isSameMonth(cursor, currentMonth());

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Reconcile"
        description="Compare what the app expects against what your banking app (or cash count) actually shows. Any gap gets logged; optionally post a Reconciliation adjustment to snap them back to agreement."
      />

      <MonthNavigator value={cursor} onChange={setCursor} showClock={false} />

      <QueryState
        isLoading={balances.isLoading || reconciliations.isLoading}
        isError={balances.isError || reconciliations.isError}
        isEmpty={!balances.isLoading && active.length === 0}
        emptyMessage="No active accounts. Add one on the Accounts page first."
      >
        <div className="grid gap-4 xl:grid-cols-2">
          {active.map((b) => (
            <ReconcileCard
              key={b.account.id}
              account={b.account}
              expected={b.expectedBalance}
              cursor={cursor}
              allowReconcile={isCurrent}
              history={(reconciliations.data ?? []).filter(
                (r) => r.account_id === b.account.id && dateInMonth(r.statement_date, cursor),
              )}
            />
          ))}
        </div>
      </QueryState>
    </div>
  );
}

interface ReconcileCardProps {
  account: AccountRow;
  expected: number;
  cursor: MonthCursor;
  allowReconcile: boolean;
  history: ReturnType<typeof useReconciliations>["data"] extends (infer R)[] | undefined
    ? R[]
    : never;
}

function ReconcileCard({ account, expected, cursor, allowReconcile, history }: ReconcileCardProps) {
  const save = useSaveReconciliation();
  const del = useDeleteReconciliation();
  const [statementDate, setStatementDate] = useState(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [actualText, setActualText] = useState("");
  const [notes, setNotes] = useState("");

  async function undo(id: string, hasAdjustment: boolean) {
    const msg = hasAdjustment
      ? "Undo this reconciliation? The linked adjustment transaction will also be deleted and the account balance will revert."
      : "Delete this reconciliation record?";
    if (!window.confirm(msg)) return;
    try {
      await del.mutateAsync(id);
      toast.success(hasAdjustment ? "Reconciliation and adjustment reversed" : "Reconciliation deleted");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to undo");
    }
  }

  const actual = Number(actualText);
  const hasActual = actualText.trim() !== "" && Number.isFinite(actual);
  const delta = hasActual ? Number((actual - expected).toFixed(2)) : 0;

  const monthHistory = useMemo(() => history ?? [], [history]);

  async function submit(postAdjustment: boolean) {
    if (!hasActual) {
      toast.error("Enter the actual balance first");
      return;
    }
    try {
      await save.mutateAsync({
        account_id: account.id,
        statement_date: statementDate,
        actual_balance: actual,
        expected_balance: expected,
        notes: notes || null,
        post_adjustment: postAdjustment,
      });
      toast.success(
        postAdjustment && delta !== 0
          ? `Reconciled — ${money(Math.abs(delta))} ${delta > 0 ? "income" : "expense"} adjustment posted`
          : "Reconciliation saved",
      );
      setActualText("");
      setNotes("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save");
    }
  }

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-baseline justify-between">
          <CardTitle className="text-base">
            {account.name}
            <span className="ml-2 text-xs font-normal text-muted-foreground">
              {account.kind}
            </span>
          </CardTitle>
          <div className="text-right">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">App expects</p>
            <p className="text-lg font-semibold">{money(expected)}</p>
          </div>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {allowReconcile ? (
          <>
            <div className="grid grid-cols-2 gap-3">
              <FormField label="Statement date">
                <Input
                  type="date"
                  value={statementDate}
                  onChange={(e) => setStatementDate(e.target.value)}
                />
              </FormField>
              <FormField label="Actual balance (from your bank / cash count)">
                <Input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  value={actualText}
                  onChange={(e) => setActualText(e.target.value)}
                />
              </FormField>
            </div>
            <FormField label="Notes (optional)">
              <Textarea
                rows={2}
                placeholder="Anything worth remembering about this reconciliation"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </FormField>

            {hasActual ? (
              <div className="rounded-md border bg-muted/40 p-3 text-sm">
                <div className="flex items-baseline justify-between">
                  <span className="text-muted-foreground">Difference (actual − expected)</span>
                  <span
                    className={
                      delta === 0
                        ? "font-semibold"
                        : delta > 0
                          ? "font-semibold text-emerald-600"
                          : "font-semibold text-destructive"
                    }
                  >
                    {money(delta)}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  {delta === 0
                    ? "Balances match — posting an adjustment won't change anything."
                    : delta > 0
                      ? "The bank has more than the app expects. Posting will add a Reconciliation income entry."
                      : "The bank has less than the app expects. Posting will add a Reconciliation expense entry."}
                </p>
              </div>
            ) : null}

            <div className="flex flex-wrap justify-end gap-2">
              <Button
                variant="outline"
                disabled={!hasActual || save.isPending}
                onClick={() => submit(false)}
              >
                Save reconciliation only
              </Button>
              <Button
                disabled={!hasActual || save.isPending}
                onClick={() => submit(true)}
              >
                {delta === 0 || !hasActual ? "Save" : "Save & post adjustment"}
              </Button>
            </div>
          </>
        ) : (
          <div className="rounded-md border bg-muted/40 p-3 text-xs text-muted-foreground">
            Viewing history for {formatMonthLabel(cursor)}. Jump to the current month to record a new reconciliation.
          </div>
        )}

        <div className="pt-2">
          <p className="mb-1 text-xs font-medium uppercase tracking-wide text-muted-foreground">
            Reconciliations in {formatMonthLabel(cursor, "short")}
          </p>
          {monthHistory.length === 0 ? (
            <p className="rounded-md border border-dashed px-3 py-4 text-center text-xs text-muted-foreground">
              None recorded in this month.
            </p>
          ) : (
            <ul className="divide-y rounded-md border">
              {monthHistory.map((r) => (
                <li
                  key={r.id}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                >
                  <span className="w-24 shrink-0 text-muted-foreground">
                    {formatDate(r.statement_date)}
                  </span>
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{money(r.actual_balance)}</span>
                    <span className="text-muted-foreground"> vs {money(r.expected_balance)}</span>
                  </span>
                  <Badge
                    variant={
                      Number(r.delta) === 0
                        ? "secondary"
                        : r.adjustment_tx_id
                          ? "secondary"
                          : "warning"
                    }
                  >
                    {Number(r.delta) === 0
                      ? "Matched"
                      : r.adjustment_tx_id
                        ? `Adjusted ${money(r.delta)}`
                        : `Delta ${money(r.delta)}`}
                  </Badge>
                  {allowReconcile ? (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      disabled={del.isPending}
                      onClick={() => undo(r.id, !!r.adjustment_tx_id)}
                      title={r.adjustment_tx_id ? "Undo (also removes adjustment tx)" : "Delete reconciliation"}
                      aria-label="Undo reconciliation"
                    >
                      <Undo2 className="h-3.5 w-3.5 text-muted-foreground" />
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
