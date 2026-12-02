# MLM BILL — 23 November 2026 update

## 1. Website Plans & Pricing
Only two **display-only** cards in the public Landing Page: **6 Months — ₹6,000** and **12 Months — ₹8,000**. Pricing navigation, responsive cards and a Buy Now link are provided.
Buy Now opens WhatsApp **+91 8789703395**, with the selected plan and amount pre-filled for the user to review/send. It does **not** charge money, create an order, sign up a customer or activate a license. Existing manual account creation/license activation in Admin is unchanged.

## 2. Attached 21 November PDF — Order & Received List (four points)
1. Order List > Payment shows valid initial order payment PLUS saved Company Dues receipts (including partial payments). Existing order invoice View/Print already used the full payment history and remains so.
2. Order List and Order Received List show **Total Amount** at the bottom, aggregated across **all matching date/search filters**, not just the visible pagination page. Received total is sum of (good + leakage) units x receipt rate.
3. Menu/page name **Purchase List** is changed to **Order Received List**. Internal route keys and historical invoice data remain unchanged. Exports also use the new display title and correct amounts.
4. 58mm/80mm thermal product rows present **serial/product + SP + Qty × Rate + Amount** in one compact table row. Very long product names can wrap (rather than crop or overlap), to protect printed information.

## Files / safety
- Public UI: `Franchise/src/LandingPage.jsx`, `landing.css`, `pricing-plans.js`.
- Order list and PDF row: `Franchise/src/main-app.jsx`, `order-payment.js`, `list-exports.js`, `invoice-print.js`.
- New focused tests: `Franchise/tests/nov23-pricing-order-thermal.test.mjs`.
- No backend schema changes, license permission changes or payment gateway integrations.
- No `node_modules`, previous `dist`, local `.wrangler`, database backups or hidden credentials are included in this source archive. These were intentionally excluded.

## Testing
Five new regression tests pass. Previously existing targeted invoice tests (14) also pass. The full historical test suite has pre-existing failures, so the project is **not certified production-ready**. `npm ci` could not finish in the execution environment because registry connectivity failed; full Vite build and live Cloudflare deployment were **not verified**.

## Deployment
**Do not delete the old ZIP.** Take a D1 backup and test in staging/test franchise first. From Git Bash inside the extracted `MLM_BILL` folder:

```bash
bash DEPLOY_BOTH_GITBASH.sh
```

This script installs dependencies, runs the focused tests including 23 Nov, builds both apps, backs up D1, applies pending migrations and deploys Admin + Franchise only after those commands succeed. Check pricing page, WhatsApp links, dues payment totals, filtered totals and both thermal print widths before using in production.
