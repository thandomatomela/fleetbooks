// Pure helpers for the payroll module. The dialog and PDF generator both
// need consistent totals, and the DB stores `gross` / `total_deductions` /
// `net` redundantly so queries stay cheap. Keeping the maths in one place
// means the app-side and export-side numbers can never drift.

import { calcStatutory, type SaPayFrequency } from "@/lib/sa-tax";
import type { PayslipLine } from "@/types/database";

export interface ComputePayslipInput {
  earnings: PayslipLine[];
  /** Ad-hoc (non-statutory) deductions captured manually by the user. */
  manualDeductions: PayslipLine[];
  frequency: SaPayFrequency;
  /** Age at pay date. Only needed when PAYE is applied. */
  age?: number;
  applyPaye: boolean;
  applyUif: boolean;
}

export interface ComputedPayslip {
  gross: number;
  manualDeductionsTotal: number;
  paye: number;
  uif: number;
  statutoryTotal: number;
  totalDeductions: number;
  net: number;
  /** Full deductions array ready to be saved. Manual lines first, then the
   *  auto-calculated PAYE / UIF lines in that order. */
  deductions: PayslipLine[];
}

export function sumLines(lines: PayslipLine[]): number {
  return lines.reduce((acc, l) => acc + (Number.isFinite(l.amount) ? l.amount : 0), 0);
}

/** Round to 2dp so totals match what's displayed and stored in numeric(12,2). */
function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computePayslip(input: ComputePayslipInput): ComputedPayslip {
  const gross = round2(sumLines(input.earnings));
  const manualDeductionsTotal = round2(sumLines(input.manualDeductions));

  const { paye, uif } = calcStatutory(gross, input.frequency, {
    age: input.age,
    applyPaye: input.applyPaye,
    applyUif: input.applyUif,
  });
  const payeR = round2(paye);
  const uifR = round2(uif);
  const statutoryTotal = round2(payeR + uifR);

  const deductions: PayslipLine[] = [...input.manualDeductions];
  if (input.applyPaye) deductions.push({ label: "PAYE", amount: payeR, auto: true });
  if (input.applyUif)  deductions.push({ label: "UIF",  amount: uifR,  auto: true });

  const totalDeductions = round2(manualDeductionsTotal + statutoryTotal);
  const net = round2(gross - totalDeductions);

  return {
    gross,
    manualDeductionsTotal,
    paye: payeR,
    uif: uifR,
    statutoryTotal,
    totalDeductions,
    net,
    deductions,
  };
}
