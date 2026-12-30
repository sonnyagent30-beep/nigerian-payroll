# nigerian-payroll

Nigerian payroll arithmetic in one dependency-free module: gross pay, pension, taxable income, PAYE, and net.

```js
import { computePayslip, sumPayroll, naira } from "nigerian-payroll";

const slip = computePayslip({ name: "Adaobi Nwosu", role: "Supervisor", monthlyGross: 480_000 });

naira(slip.net);            // "₦405,177"
naira(slip.paye);           // "₦31,923"
naira(slip.employerCost);   // "₦532,800"
```

28 tests, covering the order of deductions, each tax band in isolation, and the invariants that matter (net never negative, totals reconcile, every figure a whole naira).

## Install

```bash
npm install nigerian-payroll
```

Requires Node 18+. No runtime dependencies. Works in ESM; ships `.d.ts`.

## The honest bit

**The arithmetic order is right. The pension rates are statutory. The PAYE schedule is the commonly applied federal table — and the relief rules that sit underneath it are not uniform.**

Real PAYE depends on things this library deliberately does not model:

| Not modelled | Why |
| --- | --- |
| State relief rules | They differ by state and are the part that actually changes your answer |
| First-employment relief | Applies until a staff member carries a tax credit certificate |
| Annual relief tables | Change with policy and have to be maintained per year |
| ITF and other levies | Apply to larger employers annually, not per run |

If you are paying real people, validate the output against your state board's tables. **This library publishes the structure, not a compliance claim** — and it says so in the code, in the README, and in the JSDoc.

What it does pin down, with tests, is the part that is easy to get wrong:

- **Pension is deducted before tax.** Taxing on gross over-charges the employee, and the error is invisible until someone checks.
- **PAYE uses the slice, not the whole.** Crossing a band boundary must not re-tax the lower slice at the higher rate.
- **Money is whole naira.** Float drift across bands produces `31923.000000000004`; that must never reach a payslip.
- **Employer cost is reported separately.** Employer pension and NSITF never leave the business as pay, so a tool that reports only net understates what the month costs.

## API

### `computePayslip(employee): Payslip`

```ts
interface Employee {
  name: string;
  role: string;
  monthlyGross: number;
}
```

Returns `gross`, `pensionEmployee`, `pensionEmployer`, `relief`, `taxableIncome`, `paye`, `nhis`, `net`, `employerCost`, and `lines` (a labelled breakdown suitable for rendering a payslip).

### `computePaye(monthlyTaxable): number`

Progressive bands, rounded to whole naira. Negative income returns `0`, not a refund.

### `computeRelief(gross): number`

`1% of gross + ₦37,500`.

### `sumPayroll(employees): PayrollTotals`

Totals across a pay run. Empty array returns zeroes, not `NaN`.

### `naira(amount): string`

Formats with thousands separators and rounds. `naira(1_234_567)` → `"₦1,234,567"`.

### Exported constants

`PENSION_EMPLOYEE_RATE`, `PENSION_EMPLOYER_RATE`, `NHIS_FLAT`, `NSITF_RATE`, `TAX_BANDS`, `RELIEF_FLAT`, `RELIEF_RATE`.

## Worked example

Gross `₦480,000`:

```
gross                 480,000
pension employee       38,400    8%
relief                 42,300    1% + 37,500
taxable income        399,300
PAYE                   31,923    300,000 × 7% + 99,300 × 11%
NHIS                    4,500
net                   405,177
```

Employer cost: `480,000 + 48,000` (pension) `+ 4,800` (NSITF) `= 532,800`.

## Development

```bash
npm install
npm test     # builds with tsc, then runs node --test
```

The tests import the compiled output, so they exercise the code that ships rather than a re-implementation.

## License

MIT.
