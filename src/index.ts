/**
 * nigerian-payroll
 *
 * A small reference implementation of Nigerian payroll arithmetic: gross pay,
 * pension, taxable income, PAYE, and net.
 *
 * ## What this is
 *
 * The arithmetic *order* is correct and the pension rates are statutory. The PAYE
 * schedule uses the commonly applied six-band federal table with a standard
 * relief allowance.
 *
 * ## What this is NOT
 *
 * It is not a compliant payroll engine, and this library does not claim to be
 * one. Real PAYE depends on:
 *
 *   - the state's own relief rules (they differ, and Lagos is not Kano)
 *   - first-employment relief, which applies until a staff member carries a tax
 *     credit certificate
 *   - relief tables that change with policy and must be maintained per year
 *   - ITF and other levies that apply to larger employers annually, not monthly
 *
 * If you are paying real people, validate against your state board's tables. The
 * point of publishing this is the *structure*: getting the order wrong — taxing
 * before pension, or netting without the relief step — is how a payroll tool
 * short-pays people, and the tests pin the order down.
 *
 * @license MIT
 */

/** An employee as the arithmetic needs them: a monthly gross, nothing else. */
export interface Employee {
  name: string;
  role: string;
  monthlyGross: number;
}

export type LineKind = "earning" | "deduction" | "employer" | "info";

export interface PayLine {
  label: string;
  amount: number;
  kind: LineKind;
  note?: string;
}

export interface Payslip {
  gross: number;
  pensionEmployee: number;
  pensionEmployer: number;
  taxableIncome: number;
  relief: number;
  paye: number;
  nhis: number;
  net: number;
  /** Gross plus employer-side costs. Not deducted from the employee. */
  employerCost: number;
  lines: PayLine[];
}

export interface PayrollTotals {
  gross: number;
  pensionEmployee: number;
  pensionEmployer: number;
  paye: number;
  nhis: number;
  net: number;
  employerCost: number;
}

/* ── Statutory rates ───────────────────────────────────── */

/** Pension Reform Act 2023: 8% employee, 10% employer, both on gross. */
export const PENSION_EMPLOYEE_RATE = 0.08;
export const PENSION_EMPLOYER_RATE = 0.1;

/** Modelled NHIS employee contribution, per month. */
export const NHIS_FLAT = 4_500;

/** NSITF employer contribution: 1% of gross. */
export const NSITF_RATE = 0.01;

/**
 * PAYE bands. Progressive, applied to taxable income after the relief.
 * This is the commonly applied federal schedule.
 */
export const TAX_BANDS: readonly { upTo: number; rate: number }[] = [
  { upTo: 300_000, rate: 0.07 },
  { upTo: 600_000, rate: 0.11 },
  { upTo: 1_100_000, rate: 0.15 },
  { upTo: 1_600_000, rate: 0.19 },
  { upTo: 3_200_000, rate: 0.21 },
  { upTo: Infinity, rate: 0.24 },
];

/** Relief allowance: 1% of gross plus a flat amount. */
export const RELIEF_FLAT = 37_500;
export const RELIEF_RATE = 0.01;

/* ── Core arithmetic ───────────────────────────────────── */

/** Format naira with thousands separators and whole-naira rounding. */
export function naira(amount: number): string {
  return `₦${Math.round(amount).toLocaleString("en-NG")}`;
}

/**
 * PAYE on a monthly taxable income, using progressive bands.
 *
 * Returns whole naira. Money is never computed in fractions here: float drift
 * across bands yields values like 31923.000000000004, which must not reach a
 * payslip.
 */
export function computePaye(monthlyTaxable: number): number {
  let remaining = Math.max(0, monthlyTaxable);
  let tax = 0;
  let bandStart = 0;

  for (const band of TAX_BANDS) {
    if (remaining <= 0) break;
    const span =
      band.upTo === Infinity ? remaining : Math.min(remaining, band.upTo - bandStart);
    tax += span * band.rate;
    remaining -= span;
    bandStart = band.upTo;
  }

  return Math.round(tax);
}

/** The relief allowance on a gross pay. */
export function computeRelief(gross: number): number {
  return gross * RELIEF_RATE + RELIEF_FLAT;
}

/** Compute a full monthly payslip for one employee. */
export function computePayslip(employee: Employee): Payslip {
  const gross = Math.round(employee.monthlyGross);
  const pensionEmployee = Math.round(gross * PENSION_EMPLOYEE_RATE);
  const pensionEmployer = Math.round(gross * PENSION_EMPLOYER_RATE);

  // Pension is deducted before tax. Getting this order wrong is the classic
  // error: taxing on gross over-charges the employee.
  const afterPension = gross - pensionEmployee;
  const relief = computeRelief(gross);
  const taxableIncome = Math.max(0, Math.round(afterPension - relief));
  const paye = computePaye(taxableIncome);
  const nhis = NHIS_FLAT;

  const net = gross - pensionEmployee - paye - nhis;
  const employerCost = Math.round(gross + pensionEmployer + gross * NSITF_RATE);

  return {
    gross,
    pensionEmployee,
    pensionEmployer,
    taxableIncome,
    relief: Math.round(relief),
    paye,
    nhis,
    net,
    employerCost,
    lines: [
      { label: "Gross pay", amount: gross, kind: "earning", note: "Monthly" },
      {
        label: "Pension — employee",
        amount: -pensionEmployee,
        kind: "deduction",
        note: "8% under the Pension Reform Act 2023",
      },
      {
        label: "Less relief",
        amount: -Math.round(relief),
        kind: "deduction",
        note: "1% of gross plus a flat allowance",
      },
      { label: "Taxable income", amount: taxableIncome, kind: "info" },
      { label: "PAYE", amount: -paye, kind: "deduction", note: "Progressive bands" },
      { label: "NHIS", amount: -nhis, kind: "deduction", note: "Health insurance" },
      { label: "Net pay", amount: net, kind: "info" },
      {
        label: "Pension — employer",
        amount: pensionEmployer,
        kind: "employer",
        note: "Not deducted from the employee",
      },
    ],
  };
}

/** Sum a month's payslips. */
export function sumPayroll(employees: Employee[]): PayrollTotals {
  return employees.reduce<PayrollTotals>(
    (acc, employee) => {
      const p = computePayslip(employee);
      acc.gross += p.gross;
      acc.pensionEmployee += p.pensionEmployee;
      acc.pensionEmployer += p.pensionEmployer;
      acc.paye += p.paye;
      acc.nhis += p.nhis;
      acc.net += p.net;
      acc.employerCost += p.employerCost;
      return acc;
    },
    {
      gross: 0,
      pensionEmployee: 0,
      pensionEmployer: 0,
      paye: 0,
      nhis: 0,
      net: 0,
      employerCost: 0,
    },
  );
}
