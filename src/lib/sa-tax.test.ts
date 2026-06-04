import { describe, expect, it } from "vitest";

import {
  PAYE_BRACKETS,
  PERIODS_PER_YEAR,
  REBATES,
  UIF_MONTHLY_CAP_EARNINGS,
  annualise,
  calcAnnualPaye,
  calcPeriodPaye,
  calcPeriodUif,
  calcStatutory,
  rebateFor,
} from "./sa-tax";

describe("annualise", () => {
  it("multiplies by periods per year", () => {
    expect(annualise(20_000, "Monthly")).toBe(240_000);
    expect(annualise(10_000, "Fortnightly")).toBe(260_000);
    expect(annualise(5_000, "Weekly")).toBe(260_000);
  });
});

describe("rebateFor", () => {
  it("returns primary only for under-65 (including undefined age)", () => {
    expect(rebateFor()).toBe(REBATES.primary);
    expect(rebateFor(30)).toBe(REBATES.primary);
    expect(rebateFor(64)).toBe(REBATES.primary);
  });

  it("adds secondary at 65 up to 74", () => {
    expect(rebateFor(65)).toBe(REBATES.primary + REBATES.secondary);
    expect(rebateFor(74)).toBe(REBATES.primary + REBATES.secondary);
  });

  it("adds tertiary from 75", () => {
    expect(rebateFor(75)).toBe(REBATES.primary + REBATES.secondary + REBATES.tertiary);
    expect(rebateFor(90)).toBe(REBATES.primary + REBATES.secondary + REBATES.tertiary);
  });
});

describe("calcAnnualPaye", () => {
  it("returns 0 for zero or negative income", () => {
    expect(calcAnnualPaye(0)).toBe(0);
    expect(calcAnnualPaye(-1_000)).toBe(0);
  });

  it("returns 0 at the tax threshold (primary rebate fully absorbs PAYE)", () => {
    // R95,750 * 18% = R17,235 = primary rebate.
    expect(calcAnnualPaye(95_750)).toBeCloseTo(0, 6);
  });

  it("matches the bracket 'base' at each threshold (pre-rebate)", () => {
    // Verify the table is internally consistent: applying the formula at each
    // threshold should return exactly the next bracket's base.
    for (let i = 1; i < PAYE_BRACKETS.length; i++) {
      const prev = PAYE_BRACKETS[i - 1]!;
      const cur = PAYE_BRACKETS[i]!;
      const computed = prev.base + (cur.threshold - prev.threshold) * prev.rate;
      expect(computed).toBeCloseTo(cur.base, 6);
    }
  });

  it("computes a mid-bracket salary correctly", () => {
    // R300,000 falls in the 26% bracket.
    // 42,678 + (300,000 - 237,100) * 0.26 - 17,235 = 41,797
    expect(calcAnnualPaye(300_000)).toBeCloseTo(41_797, 6);
  });

  it("applies the top marginal rate above R1,817,000", () => {
    // 644,489 + (2,000,000 - 1,817,000) * 0.45 - 17,235 = 709,604
    expect(calcAnnualPaye(2_000_000)).toBeCloseTo(709_604, 6);
  });

  it("reduces PAYE for seniors via stacked rebates", () => {
    const base = calcAnnualPaye(400_000);
    const senior = calcAnnualPaye(400_000, 65);
    const superSenior = calcAnnualPaye(400_000, 75);
    expect(base - senior).toBeCloseTo(REBATES.secondary, 6);
    expect(senior - superSenior).toBeCloseTo(REBATES.tertiary, 6);
  });
});

describe("calcPeriodPaye", () => {
  it("is frequency-invariant for the same annual gross", () => {
    const annualPaye = calcAnnualPaye(240_000);
    const monthly = calcPeriodPaye(20_000, "Monthly") * PERIODS_PER_YEAR.Monthly;
    const fortnightly = calcPeriodPaye(240_000 / 26, "Fortnightly") * PERIODS_PER_YEAR.Fortnightly;
    const weekly = calcPeriodPaye(240_000 / 52, "Weekly") * PERIODS_PER_YEAR.Weekly;
    expect(monthly).toBeCloseTo(annualPaye, 6);
    expect(fortnightly).toBeCloseTo(annualPaye, 6);
    expect(weekly).toBeCloseTo(annualPaye, 6);
  });

  it("returns 0 for a period gross that annualises below the tax threshold", () => {
    expect(calcPeriodPaye(7_000, "Monthly")).toBeCloseTo(0, 6);
  });
});

describe("calcPeriodUif", () => {
  it("is 1% of gross below the cap", () => {
    expect(calcPeriodUif(10_000, "Monthly")).toBeCloseTo(100, 6);
  });

  it("caps at R177.12 for monthly gross above R17,712", () => {
    expect(calcPeriodUif(25_000, "Monthly")).toBeCloseTo(177.12, 6);
    expect(calcPeriodUif(UIF_MONTHLY_CAP_EARNINGS, "Monthly")).toBeCloseTo(177.12, 6);
  });

  it("scales the cap proportionally for fortnightly and weekly", () => {
    const fortnightlyCap = (UIF_MONTHLY_CAP_EARNINGS * 12) / 26;
    const weeklyCap = (UIF_MONTHLY_CAP_EARNINGS * 12) / 52;
    expect(calcPeriodUif(fortnightlyCap + 1_000, "Fortnightly")).toBeCloseTo(fortnightlyCap * 0.01, 6);
    expect(calcPeriodUif(weeklyCap + 1_000, "Weekly")).toBeCloseTo(weeklyCap * 0.01, 6);
  });

  it("returns 0 for zero or negative gross", () => {
    expect(calcPeriodUif(0, "Monthly")).toBe(0);
    expect(calcPeriodUif(-100, "Monthly")).toBe(0);
  });
});

describe("calcStatutory", () => {
  it("zeroes out PAYE when applyPaye is false", () => {
    const r = calcStatutory(20_000, "Monthly", { applyPaye: false, applyUif: true });
    expect(r.paye).toBe(0);
    expect(r.uif).toBeCloseTo(177.12, 6);
    expect(r.total).toBeCloseTo(r.uif, 6);
  });

  it("zeroes out UIF when applyUif is false", () => {
    const r = calcStatutory(20_000, "Monthly", { applyPaye: true, applyUif: false });
    expect(r.uif).toBe(0);
    expect(r.paye).toBeGreaterThan(0);
    expect(r.total).toBeCloseTo(r.paye, 6);
  });

  it("returns all zeros when both flags are off", () => {
    expect(calcStatutory(20_000, "Monthly", { applyPaye: false, applyUif: false })).toEqual({
      paye: 0,
      uif: 0,
      total: 0,
    });
  });

  it("sums PAYE and UIF when both flags are on", () => {
    const r = calcStatutory(20_000, "Monthly", { applyPaye: true, applyUif: true });
    expect(r.total).toBeCloseTo(r.paye + r.uif, 6);
  });
});
