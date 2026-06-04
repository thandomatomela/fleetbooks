import { useState } from "react";
import { AlertTriangle, CheckCircle2, FileUp } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate, money } from "@/lib/format";
import { categoriesFor } from "@/features/transactions/categories";
import type { CategorizationRuleRow } from "@/types/database";

import { suggestCategory } from "./categorize";
import type { MatchResult } from "./matcher";
import type { ParseResult, StatementLine } from "./parser";

interface Props {
  parseRes: ParseResult;
  match: MatchResult;
  createdLineKeys: Set<string>;
  onCreate: (line: StatementLine, key: string, chosenCategory: string, remember: boolean) => void;
  createBusy: boolean;
  userRules: CategorizationRuleRow[];
}

export function ResultPanels({
  parseRes,
  match,
  createdLineKeys,
  onCreate,
  createBusy,
  userRules,
}: Props) {
  const lineKey = (l: StatementLine, idx: number) =>
    `${l.date}|${l.signedAmount}|${l.description}|${idx}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Badge variant="secondary">{parseRes.format}</Badge>
        <span className="text-muted-foreground">
          {parseRes.lines.length} rows · {match.matched.length} matched ·{" "}
          {match.missingInApp.length} missing in app · {match.missingAtBank.length} missing at bank
        </span>
      </div>

      <Card>
        <CardHeader className="flex-row items-center gap-2 pb-3">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          <CardTitle className="text-base">Matched ({match.matched.length})</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {match.matched.length === 0 ? (
            <EmptyRow text="No statement rows could be paired with captured transactions." />
          ) : (
            <ul className="divide-y">
              {match.matched.map((p, i) => (
                <li key={`m-${i}`} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                  <span className="w-24 shrink-0 text-muted-foreground">{formatDate(p.statement.date)}</span>
                  <span className="min-w-0 flex-1 truncate">{p.statement.description || "—"}</span>
                  <span className="shrink-0 font-medium">{money(p.statement.amount)}</span>
                  <Badge variant="secondary" className="shrink-0">
                    {p.transaction.code} · {p.transaction.category}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center gap-2 pb-3">
          <FileUp className="h-4 w-4 text-amber-600" />
          <CardTitle className="text-base">
            Missing in app ({match.missingInApp.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {match.missingInApp.length === 0 ? (
            <EmptyRow text="Every statement row has a matching transaction. Clean books." />
          ) : (
            <ul className="divide-y">
              {match.missingInApp.map((l, i) => {
                const key = lineKey(l, i);
                const type: "Income" | "Expense" = l.signedAmount >= 0 ? "Income" : "Expense";
                const suggestion = suggestCategory(l.description, type, userRules);
                const done = createdLineKeys.has(key);
                return (
                  <MissingRow
                    key={key}
                    line={l}
                    rowKey={key}
                    type={type}
                    suggestedCategory={suggestion.category}
                    suggestionSource={suggestion.userRuleId ? "learned" : suggestion.rule === "Fallback" ? "fallback" : "regex"}
                    done={done}
                    createBusy={createBusy}
                    onCreate={onCreate}
                  />
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex-row items-center gap-2 pb-3">
          <AlertTriangle className="h-4 w-4 text-destructive" />
          <CardTitle className="text-base">
            Missing at bank ({match.missingAtBank.length})
          </CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {match.missingAtBank.length === 0 ? (
            <EmptyRow text="Every captured transaction was found on the statement." />
          ) : (
            <ul className="divide-y">
              {match.missingAtBank.map((t) => (
                <li
                  key={t.id}
                  className="flex items-center justify-between gap-3 px-4 py-2 text-sm"
                >
                  <span className="w-24 shrink-0 text-muted-foreground">{formatDate(t.tx_date)}</span>
                  <span className="min-w-0 flex-1 truncate">
                    {t.category} · {t.note ?? "—"}
                  </span>
                  <Badge variant={t.type === "Income" ? "success" : "secondary"} className="shrink-0">
                    {t.type}
                  </Badge>
                  <span className="shrink-0 font-medium">{money(Number(t.amount))}</span>
                  <Badge variant="outline" className="shrink-0">
                    {t.code}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function EmptyRow({ text }: { text: string }) {
  return <p className="px-4 py-6 text-center text-sm text-muted-foreground">{text}</p>;
}

interface MissingRowProps {
  line: StatementLine;
  rowKey: string;
  type: "Income" | "Expense";
  suggestedCategory: string;
  suggestionSource: "learned" | "regex" | "fallback";
  done: boolean;
  createBusy: boolean;
  onCreate: (line: StatementLine, key: string, chosenCategory: string, remember: boolean) => void;
}

function MissingRow({
  line,
  rowKey,
  type,
  suggestedCategory,
  suggestionSource,
  done,
  createBusy,
  onCreate,
}: MissingRowProps) {
  const [chosen, setChosen] = useState<string>(suggestedCategory);
  const overridden = chosen !== suggestedCategory;
  const categories = categoriesFor(type);

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-2 text-sm">
      <span className="w-24 shrink-0 text-muted-foreground">{formatDate(line.date)}</span>
      <span className="min-w-0 flex-1 truncate" title={line.rawText}>
        {line.description || "—"}
      </span>
      <Badge variant={type === "Income" ? "success" : "secondary"} className="shrink-0">
        {type}
      </Badge>
      <span className="shrink-0 font-medium">{money(line.amount)}</span>
      <Select value={chosen} onValueChange={setChosen} disabled={done}>
        <SelectTrigger className="h-8 w-40 shrink-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {categories.map((c) => (
            <SelectItem key={c} value={c}>
              {c}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Badge
        variant={suggestionSource === "learned" ? "success" : suggestionSource === "fallback" ? "warning" : "outline"}
        className="shrink-0"
        title={
          suggestionSource === "learned"
            ? "A learned rule matched this row"
            : suggestionSource === "fallback"
              ? "No rule matched — defaulted to Other"
              : "Matched a built-in rule"
        }
      >
        {suggestionSource === "learned" ? "learned" : suggestionSource === "fallback" ? "guess" : "rule"}
      </Badge>
      <Button
        size="sm"
        variant={done ? "outline" : "default"}
        disabled={done || createBusy}
        onClick={() => onCreate(line, rowKey, chosen, overridden)}
        title={overridden ? "Create and remember this pattern → category for future imports" : "Create transaction"}
      >
        {done ? "Created" : overridden ? "Create & remember" : "Create"}
      </Button>
    </li>
  );
}

