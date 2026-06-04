import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Upload } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FormField } from "@/components/shared/FormField";
import { QueryState } from "@/components/shared/QueryState";
import { SectionHeader } from "@/components/shared/SectionHeader";
import { useAccounts } from "@/features/accounts/api";
import { useCreateTransaction, useTransactions } from "@/features/transactions/api";

import { suggestCategory } from "./categorize";
import { matchStatement, type MatchResult } from "./matcher";
import { parseStatement, type ParseResult, type StatementLine } from "./parser";
import { ResultPanels } from "./ResultPanels";
import { LearnedRulesPanel } from "./LearnedRulesPanel";
import {
  bumpRuleMatchCount,
  useCategorizationRules,
  useCreateRule,
} from "./rulesApi";

export function ImportPage() {
  const accounts = useAccounts();
  const transactions = useTransactions();
  const rules = useCategorizationRules();
  const create = useCreateTransaction();
  const createRule = useCreateRule();

  const bankAccounts = useMemo(
    () => (accounts.data ?? []).filter((a) => a.is_active && a.kind !== "Cash"),
    [accounts.data],
  );
  const [accountId, setAccountId] = useState<string>("");
  const [file, setFile] = useState<File | null>(null);
  const [parsing, setParsing] = useState(false);
  const [parseRes, setParseRes] = useState<ParseResult | null>(null);
  const [match, setMatch] = useState<MatchResult | null>(null);
  const [createdLineKeys, setCreatedLineKeys] = useState<Set<string>>(new Set());

  async function handleParse() {
    if (!file) {
      toast.error("Pick a CSV or PDF statement first");
      return;
    }
    if (!accountId) {
      toast.error("Pick which account this statement belongs to");
      return;
    }
    setParsing(true);
    setMatch(null);
    setCreatedLineKeys(new Set());
    try {
      const res = await parseStatement(file);
      setParseRes(res);
      const m = matchStatement(res.lines, transactions.data ?? [], accountId);
      setMatch(m);
      for (const w of res.warnings) toast.warning(w);
      toast.success(
        `Parsed ${res.lines.length} row${res.lines.length === 1 ? "" : "s"} · ${m.matched.length} matched`,
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to parse statement");
      setParseRes(null);
    } finally {
      setParsing(false);
    }
  }

  async function createFromLine(
    line: StatementLine,
    key: string,
    chosenCategory: string,
    remember: boolean,
  ) {
    const type: "Income" | "Expense" = line.signedAmount >= 0 ? "Income" : "Expense";
    const suggestion = suggestCategory(line.description, type, rules.data ?? []);
    try {
      await create.mutateAsync({
        tx_date: line.date,
        type,
        category: chosenCategory,
        amount: Math.abs(line.signedAmount),
        account_id: accountId,
        vehicle_id: null,
        driver_id: null,
        note: line.description || null,
      });
      setCreatedLineKeys((prev) => new Set(prev).add(key));

      if (remember) {
        const pattern = derivePatternFromDescription(line.description);
        if (pattern) {
          try {
            await createRule.mutateAsync({ pattern, category: chosenCategory, tx_type: type });
            toast.success(`Created ${type.toLowerCase()} as ${chosenCategory} · rule "${pattern}" remembered`);
          } catch (ruleErr) {
            toast.warning(
              `Transaction saved, but the rule couldn't be stored: ${ruleErr instanceof Error ? ruleErr.message : "unknown error"}`,
            );
          }
        } else {
          toast.success(`Created ${type.toLowerCase()} as ${chosenCategory}`);
        }
      } else {
        toast.success(`Created ${type.toLowerCase()} as ${chosenCategory}`);
        if (suggestion.userRuleId) {
          void bumpRuleMatchCount(suggestion.userRuleId, rules.data?.find((r) => r.id === suggestion.userRuleId)?.match_count ?? 0);
        }
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create transaction");
    }
  }

  return (
    <div className="space-y-4">
      <SectionHeader
        title="Import statement"
        description="Upload a Standard Bank CSV or PDF. The app pairs each row against captured transactions and flags what's missing. Files stay in your browser — only the transactions you choose to create are saved."
      />

      <Card>
        <CardContent className="space-y-3 pt-6">
          <div className="grid gap-3 md:grid-cols-2">
            <FormField label="Account" hint="Only Bank and Card accounts are offered — Cash can't have a statement.">
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger>
                  <SelectValue placeholder={bankAccounts.length ? "Select an account" : "Add a Bank account first"} />
                </SelectTrigger>
                <SelectContent>
                  {bankAccounts.map((a) => (
                    <SelectItem key={a.id} value={a.id}>
                      {a.name} · {a.kind}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FormField>
            <FormField label="Statement file (.csv or .pdf)">
              <Input
                type="file"
                accept=".csv,.pdf,application/pdf,text/csv"
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </FormField>
          </div>
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs text-muted-foreground">
              {file ? (
                <>Ready: <span className="font-medium">{file.name}</span></>
              ) : (
                "Drag a file into the picker above or click to select."
              )}
            </p>
            <Button onClick={handleParse} disabled={parsing || !file || !accountId}>
              <Upload className="mr-2 h-4 w-4" />
              {parsing ? "Parsing…" : "Parse & match"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {match && parseRes ? (
        <ResultPanels
          parseRes={parseRes}
          match={match}
          createdLineKeys={createdLineKeys}
          onCreate={createFromLine}
          createBusy={create.isPending}
          userRules={rules.data ?? []}
        />
      ) : (
        <QueryState isLoading={transactions.isLoading} isError={transactions.isError}>
          <p className="text-sm text-muted-foreground">No file parsed yet.</p>
        </QueryState>
      )}

      <LearnedRulesPanel />
    </div>
  );
}

/**
 * Heuristic: pull the most distinctive token out of a statement description
 * for use as a learned-rule pattern. Strips dates, numbers, and tiny words;
 * prefers the longest remaining token so "ENGEN KYALAMI" becomes "engen
 * kyalami" (or at least "kyalami") rather than the weak "engen" alone.
 */
function derivePatternFromDescription(description: string): string {
  const raw = (description || "").trim();
  if (!raw) return "";
  // Drop leading reference codes and dates (e.g. "POS ", "CR ", "15/04").
  const cleaned = raw
    .replace(/\b\d{1,2}[\/\-]\d{1,2}([\/\-]\d{2,4})?\b/g, " ")
    .replace(/\b\d{4,}\b/g, " ")
    .replace(/[^A-Za-z\s]/g, " ")
    .trim()
    .toLowerCase();
  const tokens = cleaned.split(/\s+/).filter((t) => t.length >= 4);
  const first = tokens[0];
  const second = tokens[1];
  if (!first) return cleaned.slice(0, 40);
  // Prefer first two tokens joined if both are long; gives a more specific match.
  if (second && first.length >= 4 && second.length >= 4) {
    return `${first} ${second}`;
  }
  return first;
}
