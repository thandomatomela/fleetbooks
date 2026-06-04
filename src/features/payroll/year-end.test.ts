import { describe, expect, it } from "vitest";

import type { EmployeeRow, PayslipRow } from "@/types/database";

import {
  aggregateYearEnd,
  buildYearEndCsv,
  currentSaTaxYearStart,
  recentSaTaxYears,
  saTaxYearRange,
} from "./year-end";

function emp(id: string, code: string, name: string, extra: Partial<EmployeeRow> = {}): EmployeeRow {
  return {
    id,
    code,
    full_name: name,
    phone: null,
    email: null,
    id_number: null,
    role: "Admin",
    pay_frequency: "Monthly",
    pay_day: null,
    bank_name: null,
    bank_account_number: null,
    bank_branch_code: null,
    employment_start_date: "2024-01-01",
    status: "Active",
    notes: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
    ...extra,
  };
}

function slip(
  id: string,
  employee_id: string,
  pay_date: string,
  gross: number,
  paye: number,
  uif: number,
  other: number,
): PayslipRow {
  const deductions = [
    ...(paye ? [{ label: "PAYE", amount: paye, auto: true }] : []),
    ...(uif ? [{ label: "UIF", amount: uif, auto: true }] : []),
    ...(other ? [{ label: "Loan repayment", amount: other }] : []),
  ];
  const total = paye + uif + other;
  return {
    id,
    code: id,
    employee_id,
    period_start: pay_date,
    period_end: pay_date,
    pay_date,
    earnings: [{ label: "Basic", amount: gross }],
    deductions,
    gross,
    total_deductions: total,
    net: gross - total,
    apply_paye: paye > 0,
    apply_uif: uif > 0,
    status: "Paid",
    account_id: null,
    transaction_id: null,
    notes: null,
    created_at: "2024-01-01T00:00:00Z",
    updated_at: "2024-01-01T00:00:00Z",
  };
}

describe("saTaxYearRange", () => {
  it("spans 1 March to 28 February (non-leap)", () => {
    expect(saTaxYearRange(2025)).toEqual({ label: "2025/2026", start: "2025-03-01", end: "2026-02-28" });
  });
  it("ends on 29 Feb in leap years", () => {
    expect(saTaxYearRange(2023).end).toBe("2024-02-29");
  });
});

describe("currentSaTaxYearStart", () => {
  it("returns the previous calendar year when before 1 March", () => {
    expect(currentSaTaxYearStart(new Date("2025-02-15T00:00:00Z"))).toBe(2024);
  });
  it("returns the current calendar year on or after 1 March", () => {
    expect(currentSaTaxYearStart(new Date("2025-03-01T00:00:00Z"))).toBe(2025);
    expect(currentSaTaxYearStart(new Date("2025-12-31T00:00:00Z"))).toBe(2025);
  });
});

describe("recentSaTaxYears", () => {
  it("returns the current year first, then prior years", () => {
    const years = recentSaTaxYears(3, new Date("2025-06-01T00:00:00Z"));
    expect(years.map((y) => y.label)).toEqual(["2025/2026", "2024/2025", "2023/2024"]);
  });
});

describe("aggregateYearEnd", () => {
  const range = saTaxYearRange(2025);
  const e1 = emp("e1", "E001", "Alice");
  const e2 = emp("e2", "E002", "Bob");

  it("sums gross/PAYE/UIF/other per employee within the tax year", () => {
    const rows = aggregateYearEnd(
      [
        slip("p1", "e1", "2025-04-15", 30000, 2700, 177.12, 500),
        slip("p2", "e1", "2025-05-15", 30000, 2700, 177.12, 0),
        slip("p3", "e2", "2025-04-15", 10000, 0, 100, 0),
      ],
      [e1, e2],
      range,
    );
    expect(rows).toHaveLength(2);
    const alice = rows.find((r) => r.employee_id === "e1")!;
    expect(alice.payslip_count).toBe(2);
    expect(alice.gross).toBe(60000);
    expect(alice.paye).toBe(5400);
    expect(alice.uif).toBe(354.24);
    expect(alice.other_deductions).toBe(500);
    expect(alice.total_deductions).toBe(6254.24);
    expect(alice.net).toBe(60000 - 6254.24);
  });

  it("excludes payslips outside the tax-year window", () => {
    const rows = aggregateYearEnd(
      [
        slip("p1", "e1", "2025-02-28", 99999, 0, 0, 0), // previous tax year
        slip("p2", "e1", "2026-03-01", 88888, 0, 0, 0), // next tax year
        slip("p3", "e1", "2025-03-01", 10000, 0, 100, 0),
      ],
      [e1],
      range,
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]!.gross).toBe(10000);
  });

  it("sorts rows by gross descending", () => {
    const rows = aggregateYearEnd(
      [slip("p1", "e1", "2025-04-15", 100, 0, 0, 0), slip("p2", "e2", "2025-04-15", 5000, 0, 0, 0)],
      [e1, e2],
      range,
    );
    expect(rows.map((r) => r.employee_code)).toEqual(["E002", "E001"]);
  });

  it("omits employees with zero payslips in the window", () => {
    const rows = aggregateYearEnd(
      [slip("p1", "e1", "2025-04-15", 1000, 0, 0, 0)],
      [e1, e2],
      range,
    );
    expect(rows.map((r) => r.employee_id)).toEqual(["e1"]);
  });
});

describe("buildYearEndCsv", () => {
  it("emits header-only when there are no rows", () => {
    expect(buildYearEndCsv([])).toBe(
      "Employee Code,Employee Name,ID Number,Role,Payslips,Gross,PAYE,UIF,Other Deductions,Total Deductions,Net\r\n",
    );
  });
});
