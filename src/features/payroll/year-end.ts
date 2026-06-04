// Year-end payroll summary. Aggregates payslips by employee across the SA tax
// year (1 March → 28/29 February). Pure helpers here so the dialog + CSV +
// PDF exporters all read the same numbers.

import type { EmployeeRow, PayslipLine, PayslipRow } from "@/types/database";

export interface SaTaxYearRange {
  /** Label, e.g. "2025/2026". */
  label: string;
  /** ISO yyyy-mm-dd, e.g. "2025-03-01". */
  start: string;
  /** ISO yyyy-mm-dd, inclusive, e.g. "2026-02-28" (or 29 in leap years). */
  end: string;
}

/** Builds a SaTaxYearRange from the start-year number (e.g. 2025 → 2025/2026). */
export function saTaxYearRange(startYear: number): SaTaxYearRange {
  const endYear = startYear + 1;
  // Day 0 of March = last day of February (handles leap years).
  const feb = new Date(Date.UTC(endYear, 2, 0));
  return {
    label: `${startYear}/${endYear}`,
    start: `${startYear}-03-01`,
    end: feb.toISOString().slice(0, 10),
  };
}

/** The start year of the tax year that contains `today`. SA tax year starts
 *  on 1 March, so anything in Jan/Feb belongs to the year that started in the
 *  previous calendar year. */
export function currentSaTaxYearStart(today: Date = new Date()): number {
  const y = today.getUTCFullYear();
  // getUTCMonth: Jan=0, Feb=1, Mar=2. Start years count from 1 Mar.
  return today.getUTCMonth() >= 2 ? y : y - 1;
}

/** Generate the last `count` tax-year options (current first). */
export function recentSaTaxYears(count: number = 3, today: Date = new Date()): SaTaxYearRange[] {
  const start = currentSaTaxYearStart(today);
  const out: SaTaxYearRange[] = [];
  for (let i = 0; i < count; i++) out.push(saTaxYearRange(start - i));
  return out;
}

export interface YearEndRow {
  employee_id: string;
  employee_code: string;
  employee_name: string;
  id_number: string | null;
  role: string;
  payslip_count: number;
  gross: number;
  paye: number;
  uif: number;
  other_deductions: number;
  total_deductions: number;
  net: number;
}

function sumAuto(lines: PayslipLine[], label: string): number {
  return lines.filter((l) => l.auto && l.label === label).reduce((s, l) => s + l.amount, 0);
}
function sumNonAuto(lines: PayslipLine[]): number {
  return lines.filter((l) => !l.auto).reduce((s, l) => s + l.amount, 0);
}

function inRange(dateIso: string, range: SaTaxYearRange): boolean {
  return dateIso >= range.start && dateIso <= range.end;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Aggregate payslips into per-employee year-end totals. Employees with no
 *  payslips in the window are omitted (keep the report compact). Rows are
 *  returned sorted by gross descending. */
export function aggregateYearEnd(
  payslips: PayslipRow[],
  employees: EmployeeRow[],
  range: SaTaxYearRange,
): YearEndRow[] {
  const empById = new Map(employees.map((e) => [e.id, e]));
  const byEmp = new Map<string, { gross: number; paye: number; uif: number; other: number; net: number; count: number }>();
  for (const p of payslips) {
    if (!inRange(p.pay_date, range)) continue;
    const agg = byEmp.get(p.employee_id) ?? { gross: 0, paye: 0, uif: 0, other: 0, net: 0, count: 0 };
    agg.gross += Number(p.gross);
    agg.net   += Number(p.net);
    agg.count += 1;
    agg.paye  += sumAuto(p.deductions ?? [], "PAYE");
    agg.uif   += sumAuto(p.deductions ?? [], "UIF");
    agg.other += sumNonAuto(p.deductions ?? []);
    byEmp.set(p.employee_id, agg);
  }
  const rows: YearEndRow[] = [];
  for (const [employeeId, agg] of byEmp) {
    const emp = empById.get(employeeId);
    if (!emp) continue; // employee was removed; skip (surface as a warning elsewhere if needed)
    rows.push({
      employee_id: employeeId,
      employee_code: emp.code,
      employee_name: emp.full_name,
      id_number: emp.id_number,
      role: emp.role,
      payslip_count: agg.count,
      gross: round2(agg.gross),
      paye: round2(agg.paye),
      uif: round2(agg.uif),
      other_deductions: round2(agg.other),
      total_deductions: round2(agg.paye + agg.uif + agg.other),
      net: round2(agg.net),
    });
  }
  rows.sort((a, b) => b.gross - a.gross);
  return rows;
}

function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  const s = String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

const CSV_HEADERS = [
  "Employee Code", "Employee Name", "ID Number", "Role", "Payslips",
  "Gross", "PAYE", "UIF", "Other Deductions", "Total Deductions", "Net",
];

export function buildYearEndCsv(rows: YearEndRow[]): string {
  const lines = [CSV_HEADERS.map(csvCell).join(",")];
  for (const r of rows) {
    lines.push([
      csvCell(r.employee_code), csvCell(r.employee_name), csvCell(r.id_number), csvCell(r.role),
      csvCell(r.payslip_count),
      csvCell(r.gross.toFixed(2)), csvCell(r.paye.toFixed(2)), csvCell(r.uif.toFixed(2)),
      csvCell(r.other_deductions.toFixed(2)), csvCell(r.total_deductions.toFixed(2)),
      csvCell(r.net.toFixed(2)),
    ].join(","));
  }
  return lines.join("\r\n") + "\r\n";
}
