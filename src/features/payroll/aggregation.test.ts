import { describe, expect, it } from "vitest";

import { computePayslip, sumLines } from "./aggregation";

describe("sumLines", () => {
  it("sums amounts, ignoring non-finite entries", () => {
    expect(sumLines([])).toBe(0);
    expect(sumLines([{ label: "Basic", amount: 10_000 }, { label: "Bonus", amount: 2_500 }])).toBe(12_500);
    expect(sumLines([{ label: "Bad", amount: Number.NaN }, { label: "Ok", amount: 5 }])).toBe(5);
  });
});

describe("computePayslip", () => {
  it("returns gross with no deductions when both flags are off", () => {
    const r = computePayslip({
      earnings: [{ label: "Basic", amount: 15_000 }],
      manualDeductions: [],
      frequency: "Monthly",
      applyPaye: false,
      applyUif: false,
    });
    expect(r.gross).toBe(15_000);
    expect(r.totalDeductions).toBe(0);
    expect(r.net).toBe(15_000);
    expect(r.deductions).toEqual([]);
  });

  it("applies UIF when the flag is on (1% up to the monthly cap)", () => {
    const r = computePayslip({
      earnings: [{ label: "Basic", amount: 10_000 }],
      manualDeductions: [],
      frequency: "Monthly",
      applyPaye: false,
      applyUif: true,
    });
    expect(r.uif).toBe(100);
    expect(r.totalDeductions).toBe(100);
    expect(r.net).toBe(9_900);
    expect(r.deductions).toEqual([{ label: "UIF", amount: 100, auto: true }]);
  });

  it("caps UIF at R177.12 on high monthly gross", () => {
    const r = computePayslip({
      earnings: [{ label: "Basic", amount: 30_000 }],
      manualDeductions: [],
      frequency: "Monthly",
      applyPaye: false,
      applyUif: true,
    });
    expect(r.uif).toBe(177.12);
    expect(r.net).toBe(29_822.88);
  });

  it("includes PAYE + UIF + manual deductions in the output lines", () => {
    const r = computePayslip({
      earnings: [{ label: "Basic", amount: 20_000 }, { label: "Bonus", amount: 5_000 }],
      manualDeductions: [{ label: "Advance", amount: 1_000 }],
      frequency: "Monthly",
      applyPaye: true,
      applyUif: true,
    });
    expect(r.gross).toBe(25_000);
    expect(r.manualDeductionsTotal).toBe(1_000);
    expect(r.paye).toBeGreaterThan(0);
    expect(r.uif).toBe(177.12);
    expect(r.totalDeductions).toBeCloseTo(1_000 + r.paye + r.uif, 6);
    expect(r.net).toBeCloseTo(r.gross - r.totalDeductions, 6);

    // Deduction lines: manual first, then PAYE, then UIF (order matters for PDFs).
    expect(r.deductions[0]).toEqual({ label: "Advance", amount: 1_000 });
    expect(r.deductions[1]?.label).toBe("PAYE");
    expect(r.deductions[1]?.auto).toBe(true);
    expect(r.deductions[2]?.label).toBe("UIF");
    expect(r.deductions[2]?.auto).toBe(true);
  });

  it("rounds to 2 decimal places", () => {
    const r = computePayslip({
      earnings: [{ label: "Basic", amount: 9_999.995 }],
      manualDeductions: [],
      frequency: "Monthly",
      applyPaye: false,
      applyUif: true,
    });
    // 9999.995 → 10_000.00 after round2; 1% = 100.
    expect(r.gross).toBe(10_000);
    expect(r.uif).toBe(100);
  });
});
