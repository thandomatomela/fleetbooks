import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { supabase } from "@/lib/supabase";
import type { PayslipLine, PayslipRow, PayslipStatus } from "@/types/database";

export const payslipKeys = {
  all: ["payslips"] as const,
  list: () => [...payslipKeys.all, "list"] as const,
};

async function fetchPayslips(): Promise<PayslipRow[]> {
  const { data, error } = await supabase
    .from("payslips")
    .select("*")
    .order("pay_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

export function usePayslips() {
  return useQuery({ queryKey: payslipKeys.list(), queryFn: fetchPayslips });
}

async function nextPayslipCode(): Promise<string> {
  const { count, error } = await supabase
    .from("payslips")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return `PS${String((count ?? 0) + 1).padStart(4, "0")}`;
}

async function nextTxCode(): Promise<string> {
  const { count, error } = await supabase
    .from("transactions")
    .select("*", { count: "exact", head: true });
  if (error) throw error;
  return `T${String((count ?? 0) + 1).padStart(3, "0")}`;
}

/** Looks up the salaried driver (if any) linked to this employee, so the
 *  auto-created Salary transaction can be tagged against them for analytics. */
async function salariedDriverIdFor(employeeId: string): Promise<string | null> {
  const { data, error } = await supabase
    .from("drivers")
    .select("id")
    .eq("employee_id", employeeId)
    .eq("type", "Salaried")
    .maybeSingle();
  if (error) throw error;
  return data?.id ?? null;
}

export interface CreatePayslipInput {
  employee_id: string;
  period_start: string;
  period_end: string;
  pay_date: string;
  earnings: PayslipLine[];
  deductions: PayslipLine[];
  gross: number;
  total_deductions: number;
  net: number;
  apply_paye: boolean;
  apply_uif: boolean;
  status: PayslipStatus;
  account_id: string | null;
  notes: string | null;
  /** Employee display name, used to populate the auto-created transaction note. */
  employee_label: string;
}

export function useCreatePayslip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreatePayslipInput) => {
      const code = await nextPayslipCode();

      // Auto-post a Salary expense for the net amount, but only when the user
      // selected which account it comes out of. Keeping the transaction_id on
      // the payslip row lets a later delete roll both back together.
      let transactionId: string | null = null;
      if (input.account_id) {
        const txCode = await nextTxCode();
        const driverId = await salariedDriverIdFor(input.employee_id);
        const note =
          `Payslip ${code} · ${input.employee_label} · ${input.period_start} → ${input.period_end}`;
        const { data: tx, error: txErr } = await supabase
          .from("transactions")
          .insert({
            code: txCode,
            tx_date: input.pay_date,
            type: "Expense",
            category: "Salary",
            amount: input.net,
            account_id: input.account_id,
            vehicle_id: null,
            driver_id: driverId,
            note,
          })
          .select("id")
          .single();
        if (txErr) throw txErr;
        transactionId = tx?.id ?? null;
      }

      const { employee_label: _ignored, ...payslipFields } = input;
      const { error } = await supabase.from("payslips").insert({
        code,
        ...payslipFields,
        transaction_id: transactionId,
      });
      if (error) {
        // Roll the transaction back so the books don't show a Salary expense
        // for a payslip that never saved.
        if (transactionId) await supabase.from("transactions").delete().eq("id", transactionId);
        throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: payslipKeys.all });
      qc.invalidateQueries({ queryKey: ["transactions"] });
      qc.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export interface UpdatePayslipInput extends Omit<CreatePayslipInput, "employee_label"> {
  id: string;
  code: string;
  /** Whatever transaction_id is currently stored on the payslip, so the
   *  mutation can reconcile the linked Salary expense correctly. */
  existing_transaction_id: string | null;
  employee_label: string;
}

export function useUpdatePayslip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (input: UpdatePayslipInput) => {
      const {
        id, code, existing_transaction_id: existingTxId, employee_label,
        ...fields
      } = input;

      // Reconcile the linked Salary transaction FIRST so a tx failure rolls
      // the payslip update back cleanly. There are four cases — see comments.
      let nextTxId: string | null = existingTxId;
      const note = `Payslip ${code} · ${employee_label} · ${fields.period_start} → ${fields.period_end}`;

      if (existingTxId && !fields.account_id) {
        // Case: account cleared. Remove the linked expense.
        const { error } = await supabase.from("transactions").delete().eq("id", existingTxId);
        if (error) throw error;
        nextTxId = null;
      } else if (existingTxId && fields.account_id) {
        // Case: still linked. Update amount/date/account/note in place.
        const { error } = await supabase
          .from("transactions")
          .update({
            account_id: fields.account_id,
            amount: fields.net,
            tx_date: fields.pay_date,
            note,
          })
          .eq("id", existingTxId);
        if (error) throw error;
      } else if (!existingTxId && fields.account_id) {
        // Case: account added. Post a new Salary expense.
        const txCode = await nextTxCode();
        const driverId = await salariedDriverIdFor(fields.employee_id);
        const { data: tx, error: txErr } = await supabase
          .from("transactions")
          .insert({
            code: txCode,
            tx_date: fields.pay_date,
            type: "Expense",
            category: "Salary",
            amount: fields.net,
            account_id: fields.account_id,
            vehicle_id: null,
            driver_id: driverId,
            note,
          })
          .select("id")
          .single();
        if (txErr) throw txErr;
        nextTxId = tx?.id ?? null;
      }

      const { error } = await supabase
        .from("payslips")
        .update({ ...fields, transaction_id: nextTxId })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: payslipKeys.all });
      qc.invalidateQueries({ queryKey: ["transactions"] });
      qc.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export interface PayNowInput {
  payslip: PayslipRow;
  /** Required when the payslip has no linked transaction yet; ignored otherwise. */
  account_id?: string;
  /** Optional override for when the expense is posted. Defaults to today. */
  pay_date?: string;
  /** Employee label used in the auto-generated transaction note (only needed
   *  when a new transaction has to be created). */
  employee_label?: string;
}

/** Flips a payslip to Paid. If no linked transaction exists, posts the Salary
 *  expense first using `account_id` + `pay_date`. */
export function usePayNow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ payslip, account_id, pay_date, employee_label }: PayNowInput) => {
      let transactionId = payslip.transaction_id;
      const effectivePayDate = pay_date ?? new Date().toISOString().slice(0, 10);

      if (!transactionId) {
        if (!account_id) throw new Error("Pick an account to pay from");
        const txCode = await nextTxCode();
        const driverId = await salariedDriverIdFor(payslip.employee_id);
        const label = employee_label ?? "";
        const note =
          `Payslip ${payslip.code} · ${label} · ${payslip.period_start} → ${payslip.period_end}`.trim();
        const { data: tx, error: txErr } = await supabase
          .from("transactions")
          .insert({
            code: txCode,
            tx_date: effectivePayDate,
            type: "Expense",
            category: "Salary",
            amount: payslip.net,
            account_id,
            vehicle_id: null,
            driver_id: driverId,
            note,
          })
          .select("id")
          .single();
        if (txErr) throw txErr;
        transactionId = tx?.id ?? null;
      }

      const { error } = await supabase
        .from("payslips")
        .update({
          status: "Paid",
          transaction_id: transactionId,
          pay_date: effectivePayDate,
          account_id: account_id ?? payslip.account_id,
        })
        .eq("id", payslip.id);
      if (error) {
        // If we just created a transaction but the payslip update fails, roll
        // the expense back so the books stay in sync.
        if (!payslip.transaction_id && transactionId) {
          await supabase.from("transactions").delete().eq("id", transactionId);
        }
        throw error;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: payslipKeys.all });
      qc.invalidateQueries({ queryKey: ["transactions"] });
      qc.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}

export function useDeletePayslip() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      // Pull the linked transaction id first so we can undo the side-effect.
      const { data, error } = await supabase
        .from("payslips")
        .select("transaction_id")
        .eq("id", id)
        .maybeSingle();
      if (error) throw error;

      const { error: delErr } = await supabase.from("payslips").delete().eq("id", id);
      if (delErr) throw delErr;

      if (data?.transaction_id) {
        await supabase.from("transactions").delete().eq("id", data.transaction_id);
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: payslipKeys.all });
      qc.invalidateQueries({ queryKey: ["transactions"] });
      qc.invalidateQueries({ queryKey: ["analytics"] });
    },
  });
}
