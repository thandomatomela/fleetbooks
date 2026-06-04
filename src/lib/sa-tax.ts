// South African PAYE + UIF calculations.
//
// Figures reflect the **2025/2026 tax year** (1 March 2025 – 28 February 2026).
// When SARS publishes new brackets/rebates, bump `TAX_YEAR`, update the
// `PAYE_BRACKETS`, `REBATES`, and `UIF_MONTHLY_CAP_EARNINGS` constants, and
// run the tests — that's it. No schema change is needed.
//
// The calculations are intentionally simple and match the PAYE Guide to
// Employers (GEN-PAYE-G01) well enough for typical payroll:
//
//   1. Annualise the period's gross.
//   2. Apply the matching PAYE bracket (threshold + base + marginal rate).
//   3. Subtract the age-based rebate(s).
//   4. Divide back down by the number of periods per year.
//
// UIF is a flat 1% of gross capped at R17,712 of earnings per month
// (max R177.12 per month). Weekly/fortnightly periods cap proportionally.
// SDL is an employer-side levy and is **deliberately not calculated here**
// because it never appears on an employee's payslip.

export const TAX_YEAR = "2025/2026" as const;

export type SaPayFrequency = "Monthly" | "Fortnightly" | "Weekly";

export const PERIODS_PER_YEAR: Record<SaPayFrequency, number> = {
  Monthly: 12,
  Fortnightly: 26,
  Weekly: 52,
};

export interface PayeBracket {
  /** Lower bound of this bracket (annual taxable income, inclusive). */
  threshold: number;
  /** Tax payable at exactly `threshold`. */
  base: number;
  /** Marginal rate applied to income above `threshold`. */
  rate: number;
}

/** SARS 2025/26 PAYE brackets (annual taxable income → annual tax). */
export const PAYE_BRACKETS: readonly PayeBracket[] = [
  { threshold:         0, base:       0, rate: 0.18 },
  { threshold:   237_100, base:  42_678, rate: 0.26 },
  { threshold:   370_500, base:  77_362, rate: 0.31 },
  { threshold:   512_800, base: 121_475, rate: 0.36 },
  { threshold:   673_000, base: 179_147, rate: 0.39 },
  { threshold:   857_900, base: 251_258, rate: 0.41 },
  { threshold: 1_817_000, base: 644_489, rate: 0.45 },
] as const;

/** SARS 2025/26 annual rebates. Primary applies to everyone, secondary stacks
 *  at age 65+, tertiary stacks on top at age 75+. */
export const REBATES = {
  primary:   17_235,
  secondary:  9_444,
  tertiary:   3_145,
} as const;

/** Monthly earnings cap for UIF contributions (R17,712 = R177.12 / month). */
export const UIF_MONTHLY_CAP_EARNINGS = 17_712;
export const UIF_RATE = 0.01;

/** Multiplier for period → annual (e.g. 12 for Monthly). */
export function annualise(amount: number, frequency: SaPayFrequency): number {
  return amount * PERIODS_PER_YEAR[frequency];
}

/** Picks the matching bracket for an annual taxable income. */
function bracketFor(annual: number): PayeBracket {
  for (let i = PAYE_BRACKETS.length - 1; i >= 0; i--) {
    const b = PAYE_BRACKETS[i]!;
    if (annual >= b.threshold) return b;
  }
  return PAYE_BRACKETS[0]!;
}

/** Age-dependent total rebate (R). Undefined age treated as < 65. */
export function rebateFor(age?: number): number {
  const a = age ?? 0;
  let total = REBATES.primary;
  if (a >= 65) total += REBATES.secondary;
  if (a >= 75) total += REBATES.tertiary;
  return total;
}

/** Annual PAYE on `annualGross`, net of age-based rebates. Never negative. */
export function calcAnnualPaye(annualGross: number, age?: number): number {
  if (annualGross <= 0) return 0;
  const b = bracketFor(annualGross);
  const gross = b.base + (annualGross - b.threshold) * b.rate;
  return Math.max(0, gross - rebateFor(age));
}

/** PAYE for a single pay period given the period's gross earnings. */
export function calcPeriodPaye(
  periodGross: number,
  frequency: SaPayFrequency,
  age?: number,
): number {
  const annual = annualise(periodGross, frequency);
  const annualPaye = calcAnnualPaye(annual, age);
  return annualPaye / PERIODS_PER_YEAR[frequency];
}

/** UIF for a single pay period. Gross is capped at the period-equivalent of
 *  R17,712 / month before the 1% is applied. */
export function calcPeriodUif(periodGross: number, frequency: SaPayFrequency): number {
  if (periodGross <= 0) return 0;
  const periodCap = (UIF_MONTHLY_CAP_EARNINGS * 12) / PERIODS_PER_YEAR[frequency];
  const capped = Math.min(periodGross, periodCap);
  return capped * UIF_RATE;
}

export interface StatutoryOptions {
  age?: number;
  applyPaye: boolean;
  applyUif: boolean;
}

export interface StatutoryResult {
  paye: number;
  uif: number;
  total: number;
}

/** Combined statutory deductions. Either flag off ⇒ that component is 0. */
export function calcStatutory(
  periodGross: number,
  frequency: SaPayFrequency,
  opts: StatutoryOptions,
): StatutoryResult {
  const paye = opts.applyPaye ? calcPeriodPaye(periodGross, frequency, opts.age) : 0;
  const uif  = opts.applyUif  ? calcPeriodUif(periodGross, frequency) : 0;
  return { paye, uif, total: paye + uif };
}
