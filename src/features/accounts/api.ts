import { useMemo } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { AccountKind, AccountRow } from "@/types/database";
import { transactionKeys, useTransactions } from "@/features/transactions/api";
import { TRANSFER_CATEGORY } from "@/features/transactions/categories";

export const accountKeys = {
  all: ["accounts"] as const,
  list: () => [...accountKeys.all, "list"] as const,
};

async function fetchAccounts(): Promise<AccountRow[]> {
  const { data, error } = await supabase
    .from("accounts")
    .select("*")
    .order("kind", { ascending: true })
    .order("name", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export function useAccounts() {
  return useQuery({ queryKey: accountKeys.list(), queryFn: fetchAccounts });
}

export interface CreateAccountInput {
  name: string;
  kind: AccountKind;
  opening_balance: number;
  opening_date: string;
  currency: string;
  is_active: boolean;
  notes: string | null;
}

async function nextAccountCode(): Promise<string> {
  const { count, error } = await supabase
    .from("accounts")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return `A${String((count ?? 0) + 1).padStart(3, "0")}`;
}

export function useCreateAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateAccountInput) => {
      const code = await nextAccountCode();
      const { error } = await supabase.from("accounts").insert({ code, ...input });
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: accountKeys.all });
    },
  });
}

export function useUpdateAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: CreateAccountInput }) => {
      const { error } = await supabase.from("accounts").update(input).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: accountKeys.all });
    },
  });
}

export function useDeleteAccount() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("accounts").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: accountKeys.all });
    },
  });
}

export interface AccountBalance {
  account: AccountRow;
  /** Σ Income − Σ Expenses on transactions dated on/after opening_date. */
  netSinceOpening: number;
  /** opening_balance + netSinceOpening. */
  expectedBalance: number;
  txCount: number;
}

/**
 * Computes expected balance per account from the current transactions cache.
 * Source of truth: `accounts.opening_balance` + signed sum of `transactions`
 * with `tx_date >= opening_date`. Returns one entry per account (including
 * inactive ones) so the dashboard + Accounts page share the same numbers.
 */
export function useAccountBalances(): {
  data: AccountBalance[];
  isLoading: boolean;
  isError: boolean;
} {
  const accounts = useAccounts();
  const transactions = useTransactions();

  const data = useMemo<AccountBalance[]>(() => {
    const accts = accounts.data ?? [];
    if (accts.length === 0) return [];
    const byAccount = new Map<string, { net: number; count: number }>();
    for (const a of accts) byAccount.set(a.id, { net: 0, count: 0 });
    for (const t of transactions.data ?? []) {
      const bucket = byAccount.get(t.account_id);
      if (!bucket) continue;
      const acct = accts.find((a) => a.id === t.account_id);
      if (acct && t.tx_date < acct.opening_date) continue;
      const signed = t.type === "Income" ? Number(t.amount) : -Number(t.amount);
      bucket.net += signed;
      bucket.count += 1;
    }
    return accts.map((a) => {
      const { net, count } = byAccount.get(a.id) ?? { net: 0, count: 0 };
      return {
        account: a,
        netSinceOpening: net,
        expectedBalance: Number(a.opening_balance) + net,
        txCount: count,
      };
    });
  }, [accounts.data, transactions.data]);

  return {
    data,
    isLoading: accounts.isLoading || transactions.isLoading,
    isError: accounts.isError || transactions.isError,
  };
}

export interface DepositCashInput {
  from_account_id: string;
  to_account_id: string;
  amount: number;
  tx_date: string;
  note: string | null;
}

/**
 * Record a movement of cash into a bank account. Two paired rows are written:
 *   • Expense on the source (Cash) account
 *   • Income on the destination (Bank) account
 * Both carry category = `Transfer`, which `isOperationalTransaction` excludes
 * from P&L / cashflow aggregations so the movement doesn't inflate Money In /
 * Money Out. Only the per-account expected balance is affected.
 */
export function useDepositCashToBank() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: DepositCashInput) => {
      if (input.from_account_id === input.to_account_id) {
        throw new Error("Source and destination must be different accounts.");
      }
      const amount = Number(input.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        throw new Error("Amount must be greater than zero.");
      }

      // Allocate two sequential transaction codes in one round-trip.
      const { count, error: countErr } = await supabase
        .from("transactions")
        .select("*", { count: "exact", head: true });
      if (countErr) throw countErr;
      const base = (count ?? 0) + 1;
      const outCode = `T${String(base).padStart(3, "0")}`;
      const inCode = `T${String(base + 1).padStart(3, "0")}`;

      const suffix = input.note ? ` — ${input.note}` : "";
      const { error } = await supabase.from("transactions").insert([
        {
          code: outCode,
          tx_date: input.tx_date,
          type: "Expense" as const,
          category: TRANSFER_CATEGORY,
          amount,
          account_id: input.from_account_id,
          vehicle_id: null,
          driver_id: null,
          note: `Cash deposit to bank${suffix}`,
        },
        {
          code: inCode,
          tx_date: input.tx_date,
          type: "Income" as const,
          category: TRANSFER_CATEGORY,
          amount,
          account_id: input.to_account_id,
          vehicle_id: null,
          driver_id: null,
          note: `Cash deposit from cash${suffix}`,
        },
      ]);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: accountKeys.all });
      qc.invalidateQueries({ queryKey: transactionKeys.all });
    },
  });
}
