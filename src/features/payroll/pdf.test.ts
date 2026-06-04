import { describe, expect, it } from "vitest";

import type { EmployeeRow, PayslipRow } from "@/types/database";

import { payslipFilename } from "./pdf";

function employee(over: Partial<EmployeeRow> = {}): EmployeeRow {
  return {
    id: "e1",
    code: "E001",
    full_name: "Jane Doe",
    phone: null,
    email: null,
    id_number: null,
    role: "Driver",
    pay_frequency: "Monthly",
    pay_day: null,
    bank_name: null,
    bank_account_number: null,
    bank_branch_code: null,
    employment_start_date: "2025-01-01",
    status: "Active",
    notes: null,
    created_at: "",
    updated_at: "",
    ...over,
  };
}

function payslip(over: Partial<PayslipRow> = {}): PayslipRow {
  return {
    id: "p1",
    code: "PS0001",
    employee_id: "e1",
    period_start: "2026-04-01",
    period_end: "2026-04-30",
    pay_date: "2026-04-25",
    earnings: [],
    deductions: [],
    gross: 0,
    total_deductions: 0,
    net: 0,
    apply_paye: false,
    apply_uif: false,
    status: "Draft",
    account_id: null,
    transaction_id: null,
    notes: null,
    created_at: "",
    updated_at: "",
    ...over,
  };
}

describe("payslipFilename", () => {
  it("builds a slug from the employee name + dates + payslip code", () => {
    expect(payslipFilename(payslip(), employee())).toBe("payslip-jane-doe-2026-04-25-ps0001.pdf");
  });

  it("falls back to the employee code when the name has no ascii letters", () => {
    expect(payslipFilename(payslip(), employee({ full_name: "—" }))).toBe(
      "payslip-e001-2026-04-25-ps0001.pdf",
    );
  });

  it("collapses punctuation and accents into single dashes", () => {
    expect(
      payslipFilename(
        payslip({ code: "PS0042", pay_date: "2026-05-10" }),
        employee({ full_name: "Siya   O'Brien-Smith!" }),
      ),
    ).toBe("payslip-siya-o-brien-smith-2026-05-10-ps0042.pdf");
  });
});
