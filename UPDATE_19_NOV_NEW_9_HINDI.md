# MLM BILL — 19 November 2026 (New 9 Requirements)

**Based on supplied `MLM_BILL_Complete_16Nov(1).zip` source.** Source ZIP itself contained earlier 18/19 November changes. This is an updated source release, not a verified live deployment.

## Included changes

1. **Point Use stock check:** server validates `Company Software Stock` quantity, including zero/uninitialized products, before each product-point use. Errors show product and available/required quantity. Physical Stock is not used for this validation. Failed commands do not persist changes.
2. **Quotation/Order/Purchase printable invoices:** product-wise Points column using Qty × product point/pc. It remains visible on non-sale A4 prints.
3. **Stock Points totals:** Physical and Company Software Stock views now show product-wise point quantities and a separate total based on each stock type's available quantity.
4. **Order and Purchase invoices:** Cash, Bank and Dues breakdown from original order payment plus company-dues receipts. Separate mode sums; never add multiple payment categories twice.
5. **Advance Return:** each Cash/Bank advance return can be printed as its own `ADVANCE RETURN RECEIPT` with `RETURN` watermark, including on the printable/PDF view. Original advance receipt remains normal.
6. **MRP Sale List:** action menu provides Edit and Refund for active, unconverted MRP bills (role permissions required). Edit is deliberately restricted to **undelivered bills with unused points**; existing payment receipts are preserved. Edit that would reduce total below already collected amount is blocked. Full Refund reverses receipts and restores only delivered physical stock and cannot run twice. Converted bills cannot enter this refund flow: use their linked DP sale refund procedure.
7. **Expense receipt:** sale-invoice-style A4 receipt with franchise header and reason, name, value, Cash/Bank data.
8. **Expense returns:** All Amount or Manual Amount (partial). Every event records Cash/Bank and date, correctly affects each account, rejects zero/negative/over-return. Outstanding total is remaining amount, and only fully returned entries leave pending list.
9. **Add Expense:** field label is now `Name`.

## Verification

- New backend tests `Admin/tests/nov19-nine-updates.test.mjs`: passed (three cases).
- New printer tests `Franchise/tests/nov19-nine-print.test.mjs`: passed (three cases).
- Existing `nov19-company-software-stock-expense.test.mjs` and specified print tests passed.
- TypeScript JSX syntax parsing passed for changed JSX/JS source.
- **Full Vite build and live deployment are NOT verified** here; uploaded dependencies are Windows-native and the Linux environment could not install the optional Rollup native binary. Run `npm ci` on your deployment machine and let `DEPLOY_BOTH_GITBASH.sh` verify builds before modifying the remote D1 database.
- Some older tests (e.g. `nov18-multi-utr-partial-points-company-stock.test.mjs`) still assert a retired manual company-stock balance; those assertions predate the source's own 19 November stock model and are not compatible. Other legacy tests use incomplete profile fixtures and fail a pre-existing server profile requirement.

## Deploy

First back up and validate your **real** D1 data. In Cloudflare account configure the worker and D1 bindings already described in `Admin/wrangler.jsonc`, and (if Forgot Password is needed) Resend secrets as in `UPDATE_19_NOV_HINDI.md`.

In Git Bash from the project root:

```bash
bash DEPLOY_BOTH_GITBASH.sh
```

The script installs dependencies, runs focused tests, builds Admin+Franchise, backs up remote D1, applies pending migrations and deploys both workers. Test on a staging/test franchise first. Never run an unreviewed production D1 migration without a successful backup.
