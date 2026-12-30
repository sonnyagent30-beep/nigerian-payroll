import test from "node:test";
import assert from "node:assert/strict";

import {
  computePaye,
  computePayslip,
  computeRelief,
  sumPayroll,
  naira,
  PENSION_EMPLOYEE_RATE,
  PENSION_EMPLOYER_RATE,
  NHIS_FLAT,
  NSITF_RATE,
} from "../dist/index.js";

/* ── pension ───────────────────────────────────────────── */

test("employee pension is 8% of gross", () => {
  const p = computePayslip({ name: "t", role: "t", monthlyGross: 500_000 });
  assert.equal(p.pensionEmployee, 500_000 * PENSION_EMPLOYEE_RATE);
  assert.equal(p.pensionEmployee, 40_000);
});

test("employer pension is 10% of gross", () => {
  const p = computePayslip({ name: "t", role: "t", monthlyGross: 500_000 });
  assert.equal(p.pensionEmployer, 500_000 * PENSION_EMPLOYER_RATE);
  assert.equal(p.pensionEmployer, 50_000);
});

test("pension is deducted before tax, not after", () => {
  const gross = 480_000;
  const p = computePayslip({ name: "t", role: "t", monthlyGross: gross });
  const taxableIfPensionWereIgnored = Math.max(0, gross - computeRelief(gross));
  assert.ok(
    p.taxableIncome < taxableIfPensionWereIgnored,
    "taxable income must be reduced by the pension contribution"
  );
});

/* ── paye bands ────────────────────────────────────────── */

test("first band: 7% up to 300,000", () => {
  assert.equal(computePaye(300_000), 21_000);
});

test("second band: 11% on the slice between 300k and 600k", () => {
  // 300,000 * 7% + 150,000 * 11% = 21,000 + 16,500
  assert.equal(computePaye(450_000), 37_500);
});

test("three bands", () => {
  // 300k*7% + 300k*11% + 200k*15% = 21,000 + 33,000 + 30,000
  assert.equal(computePaye(800_000), 84_000);
});

test("each band only taxes the slice that falls inside it", () => {
  // Crossing a threshold must not re-tax the lower slice at the higher rate.
  const atBandEdge = computePaye(300_000);
  const justAbove = computePaye(300_001);
  assert.ok(justAbove - atBandEdge < 1, "an extra naira of income must not cost a naira of extra tax");
});

test("zero taxable income pays no tax", () => {
  assert.equal(computePaye(0), 0);
});

test("negative taxable income is treated as zero, not a refund", () => {
  assert.equal(computePaye(-50_000), 0);
});

test("tax is monotonic in income", () => {
  let previous = 0;
  for (const income of [0, 50_000, 300_000, 300_001, 600_000, 1_100_000, 3_200_000, 10_000_000]) {
    const tax = computePaye(income);
    assert.ok(tax >= previous, `tax fell from ${previous} to ${tax} at ${income}`);
    previous = tax;
  }
});

test("tax never exceeds the top band rate of the income", () => {
  for (const income of [1, 10_000, 300_000, 1_000_000, 5_000_000, 50_000_000]) {
    assert.ok(computePaye(income) <= income * 0.24 + 1);
  }
});

test("returns whole naira, never a float", () => {
  for (const income of [123_457, 399_300, 812_345, 2_718_281]) {
    assert.equal(Number.isInteger(computePaye(income)), true);
  }
});

/* ── relief ────────────────────────────────────────────── */

test("relief is 1% of gross plus the flat allowance", () => {
  assert.equal(computeRelief(480_000), 4_800 + 37_500);
});

test("relief never exceeds gross", () => {
  assert.ok(computeRelief(40_000) <= 40_000 + 1);
});

/* ── payslip ───────────────────────────────────────────── */

test("net equals gross less every deduction", () => {
  const p = computePayslip({ name: "t", role: "t", monthlyGross: 480_000 });
  assert.equal(p.net, p.gross - p.pensionEmployee - p.paye - p.nhis);
});

test("known figures reconcile exactly", () => {
  const p = computePayslip({ name: "t", role: "t", monthlyGross: 480_000 });
  // pension 38,400; relief 4,800 + 37,500 = 42,300; taxable 399,300;
  // paye = 300,000*7% + 99,300*11% = 21,000 + 10,923 = 31,923
  assert.equal(p.pensionEmployee, 38_400);
  assert.equal(p.relief, 42_300);
  assert.equal(p.taxableIncome, 399_300);
  assert.equal(p.paye, 31_923);
  assert.equal(p.nhis, NHIS_FLAT);
  assert.equal(p.net, 405_177);
});

test("net is never negative at any plausible salary", () => {
  for (const gross of [50_000, 100_000, 180_000, 500_000, 2_000_000]) {
    const p = computePayslip({ name: "t", role: "t", monthlyGross: gross });
    assert.ok(p.net > 0, `net was ${p.net} at gross ${gross}`);
  }
});

test("deductions never exceed gross", () => {
  for (const gross of [60_000, 200_000, 1_000_000]) {
    const p = computePayslip({ name: "t", role: "t", monthlyGross: gross });
    assert.ok(p.pensionEmployee + p.paye + p.nhis <= p.gross);
  }
});

test("every published figure is a whole naira", () => {
  const p = computePayslip({ name: "t", role: "t", monthlyGross: 487_123 });
  for (const key of ["gross", "pensionEmployee", "pensionEmployer", "taxableIncome", "relief", "paye", "net", "employerCost"]) {
    assert.equal(Number.isInteger(p[key]), true, `${key} was ${p[key]}`);
  }
});

test("employer cost exceeds gross by at least the employer pension", () => {
  const p = computePayslip({ name: "t", role: "t", monthlyGross: 300_000 });
  assert.ok(p.employerCost > p.gross);
  assert.ok(p.employerCost - p.gross >= p.pensionEmployer);
});

test("employer cost includes the NSITF contribution", () => {
  const p = computePayslip({ name: "t", role: "t", monthlyGross: 300_000 });
  const expected = p.gross + p.pensionEmployer + Math.round(p.gross * NSITF_RATE);
  assert.equal(p.employerCost, expected);
});

test("gross is rounded, not truncated", () => {
  const p = computePayslip({ name: "t", role: "t", monthlyGross: 300_000.6 });
  assert.equal(p.gross, 300_001);
});

/* ── aggregation ───────────────────────────────────────── */

test("totals equal the sum of their parts", () => {
  const staff = [
    { name: "a", role: "r", monthlyGross: 200_000 },
    { name: "b", role: "r", monthlyGross: 350_000 },
    { name: "c", role: "r", monthlyGross: 480_000 },
  ];
  const t = sumPayroll(staff);
  const parts = staff.map(computePayslip);
  assert.equal(t.gross, parts.reduce((n, p) => n + p.gross, 0));
  assert.equal(t.paye, parts.reduce((n, p) => n + p.paye, 0));
  assert.equal(t.net, parts.reduce((n, p) => n + p.net, 0));
});

test("totals still satisfy gross less deductions equals net", () => {
  const t = sumPayroll([
    { name: "a", role: "r", monthlyGross: 200_000 },
    { name: "b", role: "r", monthlyGross: 350_000 },
  ]);
  assert.equal(t.net, t.gross - t.pensionEmployee - t.paye - t.nhis);
});

test("empty payroll sums to zero rather than NaN", () => {
  const t = sumPayroll([]);
  assert.deepEqual(t, {
    gross: 0,
    pensionEmployee: 0,
    pensionEmployer: 0,
    paye: 0,
    nhis: 0,
    net: 0,
    employerCost: 0,
  });
});

/* ── formatting ────────────────────────────────────────── */

test("naira formats with thousands separators", () => {
  assert.equal(naira(1_234_567), "₦1,234,567");
});

test("naira rounds rather than truncating", () => {
  assert.equal(naira(1_000.6), "₦1,001");
});

test("naira handles zero and negatives", () => {
  assert.equal(naira(0), "₦0");
  assert.equal(naira(-4_500), "₦-4,500");
});
