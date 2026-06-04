import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { supabase } from "@/lib/supabase";
import type { TransactionRow } from "@/types/database";

export const transactionKeys = {
  all: ["transactions"] as const,
  list: () => [...transactionKeys.all, "list"] as const,
  byVehicle: (vehicleId: string) =>
    [...transactionKeys.all, "vehicle", vehicleId] as const,
};

async function fetchTransactions(): Promise<TransactionRow[]> {
  const { data, error } = await supabase
    .from("transactions")
    .select("*")
    .order("tx_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export function useTransactions() {
  return useQuery({ queryKey: transactionKeys.list(), queryFn: fetchTransactions });
}

export function useVehicleTransactions(vehicleId: string | undefined) {
  return useQuery({
    queryKey: vehicleId
      ? transactionKeys.byVehicle(vehicleId)
      : transactionKeys.byVehicle("_"),
    enabled: !!vehicleId,
    queryFn: async (): Promise<TransactionRow[]> => {
      const { data, error } = await supabase
        .from("transactions")
        .select("*")
        .eq("vehicle_id", vehicleId!)
        .order("tx_date", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data as TransactionRow[] | null) ?? [];
    },
  });
}

export interface CreateTransactionInput {
  tx_date: string;
  type: "Income" | "Expense";
  category: string;
  amount: number;
  account_id: string;
  vehicle_id: string | null;
  driver_id: string | null;
  note: string | null;
}

async function nextTxCode(): Promise<string> {
  const { count, error } = await supabase
    .from("transactions")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  const next = (count ?? 0) + 1;
  return `T${String(next).padStart(3, "0")}`;
}

async function nextLoanCode(): Promise<string> {
  const { count, error } = await supabase
    .from("loans")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return `L${String((count ?? 0) + 1).padStart(3, "0")}`;
}

/** Apply a repayment amount across a driver's open loans, oldest first.
 * Returns how much of the amount could NOT be allocated (no open loans / overpayment). */
async function applyLoanRepayment(driverId: string, amount: number): Promise<number> {
  const { data: loans, error } = await supabase
    .from("loans")
    .select("id, amount, repaid")
    .eq("driver_id", driverId)
    .eq("status", "Open")
    .order("issue_date", { ascending: true });
  if (error) throw error;

  let remaining = amount;
  for (const loan of loans ?? []) {
    if (remaining <= 0) break;
    const outstanding = Number(loan.amount) - Number(loan.repaid);
    if (outstanding <= 0) continue;
    const apply = Math.min(outstanding, remaining);
    const newRepaid = Number(loan.repaid) + apply;
    const newStatus = newRepaid >= Number(loan.amount) ? "Closed" : "Open";
    const { error: upErr } = await supabase
      .from("loans")
      .update({ repaid: newRepaid, status: newStatus })
      .eq("id", loan.id);
    if (upErr) throw upErr;
    remaining -= apply;
  }
  return remaining;
}

async function disburseLoan(
  driverId: string,
  amount: number,
  issueDate: string,
  note: string | null,
): Promise<void> {
  const code = await nextLoanCode();
  const { error } = await supabase.from("loans").insert({
    code,
    driver_id: driverId,
    issue_date: issueDate,
    amount,
    repaid: 0,
    status: "Open" as const,
    reason: note ?? "Loan disbursement",
  });
  if (error) throw error;
}

export function useCreateTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateTransactionInput) => {
      const code = await nextTxCode();
      const { error } = await supabase.from("transactions").insert({ code, ...input });
      if (error) throw error;

      // Side-effects: keep loan records in lockstep with loan-category transactions.
      if (input.type === "Income" && input.category === "Loan Repayment" && input.driver_id) {
        const unallocated = await applyLoanRepayment(input.driver_id, Number(input.amount));
        if (unallocated > 0) {
          toast.warning(
            `No open loan could absorb ${unallocated.toFixed(2)} of this repayment. The transaction was saved as-is.`,
          );
        }
      } else if (input.type === "Expense" && input.category === "Loan" && input.driver_id) {
        await disburseLoan(input.driver_id, Number(input.amount), input.tx_date, input.note);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: transactionKeys.all });
      qc.invalidateQueries({ queryKey: ["analytics"] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["drivers"] });
    },
  });
}

export function useUpdateTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, input }: { id: string; input: CreateTransactionInput }) => {
      const { error } = await supabase.from("transactions").update(input).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: transactionKeys.all });
      qc.invalidateQueries({ queryKey: ["analytics"] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["drivers"] });
    },
  });
}

export function useDeleteTransaction() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("transactions").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: transactionKeys.all });
      qc.invalidateQueries({ queryKey: ["analytics"] });
      qc.invalidateQueries({ queryKey: ["loans"] });
      qc.invalidateQueries({ queryKey: ["drivers"] });
    },
  });
}
