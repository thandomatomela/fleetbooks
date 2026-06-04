import { useState } from "react";
import { Plus, X } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { QueryState } from "@/components/shared/QueryState";
import { useAuth } from "@/features/auth/AuthProvider";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
} from "@/features/transactions/categories";

import { useAppSettings, useUpdateAppSettings } from "./api";

type Kind = "income" | "expense";

const BUILTIN: Record<Kind, readonly string[]> = {
  income: INCOME_CATEGORIES,
  expense: EXPENSE_CATEGORIES,
};

export function ListsTab() {
  const { permissions } = useAuth();
  const settings = useAppSettings();
  const update = useUpdateAppSettings();
  const canEdit = permissions?.canEditSettings ?? false;

  return (
    <QueryState
      isLoading={settings.isLoading}
      isError={settings.isError}
      error={settings.error}
    >
      <div className="space-y-6">
        <div>
          <h2 className="text-base font-semibold">Transaction categories</h2>
          <p className="text-sm text-muted-foreground">
            Built-in categories ship with the app and can't be removed. Custom
            entries appear alongside them in the Money form.
            {!canEdit ? " Read-only — only Admins can change these." : ""}
          </p>
        </div>

        <CategoryList
          kind="income"
          custom={settings.data?.custom_income_categories ?? []}
          canEdit={canEdit}
          saving={update.isPending}
          onSave={async (next) => {
            try {
              await update.mutateAsync({ custom_income_categories: next });
              toast.success("Income categories updated");
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Failed to save");
            }
          }}
        />

        <CategoryList
          kind="expense"
          custom={settings.data?.custom_expense_categories ?? []}
          canEdit={canEdit}
          saving={update.isPending}
          onSave={async (next) => {
            try {
              await update.mutateAsync({ custom_expense_categories: next });
              toast.success("Expense categories updated");
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Failed to save");
            }
          }}
        />
      </div>
    </QueryState>
  );
}

interface CategoryListProps {
  kind: Kind;
  custom: string[];
  canEdit: boolean;
  saving: boolean;
  onSave: (next: string[]) => Promise<void>;
}

function CategoryList({ kind, custom, canEdit, saving, onSave }: CategoryListProps) {
  const builtin = BUILTIN[kind];
  const [draft, setDraft] = useState("");

  function add() {
    const value = draft.trim();
    if (!value) return;
    if (builtin.includes(value)) {
      toast.error(`"${value}" is already a built-in category.`);
      return;
    }
    if (custom.includes(value)) {
      toast.error(`"${value}" is already in the list.`);
      return;
    }
    void onSave([...custom, value]);
    setDraft("");
  }

  function remove(value: string) {
    void onSave(custom.filter((c) => c !== value));
  }

  return (
    <div className="space-y-3 rounded-lg border bg-card p-4">
      <h3 className="text-sm font-semibold capitalize">{kind} categories</h3>
      <div className="flex flex-wrap gap-2">
        {builtin.map((c) => (
          <Badge key={c} variant="secondary" className="font-normal">
            {c}
          </Badge>
        ))}
        {custom.map((c) => (
          <Badge key={c} variant="outline" className="gap-1 font-normal">
            {c}
            {canEdit ? (
              <button
                type="button"
                onClick={() => remove(c)}
                aria-label={`Remove ${c}`}
                className="ml-0.5 rounded-sm p-0.5 hover:bg-muted"
                disabled={saving}
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </Badge>
        ))}
        {!builtin.length && !custom.length ? (
          <span className="text-xs text-muted-foreground">No categories.</span>
        ) : null}
      </div>
      {canEdit ? (
        <div className="flex gap-2">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`New ${kind} category`}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                add();
              }
            }}
          />
          <Button type="button" onClick={add} disabled={saving || !draft.trim()}>
            <Plus className="mr-1 h-4 w-4" /> Add
          </Button>
        </div>
      ) : null}
    </div>
  );
}
