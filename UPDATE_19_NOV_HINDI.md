# MLM BILL – 19 November 2026 update

**Base:** MLM_BILL_Complete_18Nov_Updated.zip. Existing Admin and Franchise source included. This is a source release, not a verified live deployment.

## Changes made

1. Pending Points: show only remaining product quantities; products fully consumed are hidden.
2. Retired old manual Company Stock Set/Edit balance. Historical data remains stored but unused.
3. Customer Dues: bottom total across all matching search/date-filter results, not just visible page.
4. Pending Point PDF: removed the Pending Products/Qty column in PDF only; one invoice remains one row. CSV retains product breakdown.
5. Quotation: uses sale-invoice-styled View/Print layout with QUOTATION identity.
6. Physical vs Company Software Stock tabs; software opening stock at product creation, one-time initialization for legacy products (0 is valid); separate software stock adjustment permissions. Delivery/receipt still only touch physical stock. Purchase Order creation increases software qty; point use decreases software qty.
7. Approved Point List: calculated software stock value = software quantity × **Purchase Price**. This is a working valuation assumption because the uploaded PDF does not specify DP/MRP basis; change this if your accounting policy requires DP.
8. Product label renamed Stock Alert Minimum Qty.
9. Removed SKU/point-type instructional hint.
10. New Sale Payment Method selector only for customers with available advances; thermal payment mode display conditional.
11. WhatsApp-specific icon replaced with recognizable WhatsApp vector symbol in main franchise app and landing page.
12. Order List / Purchase List View/Print uses sale-invoice-styled document with correct Order/Purchase identity and product rows.
13. Advance receipt printing uses sale-invoice-styled Advance Receipt identity.
14. Expense menu under Invoice Point with Add Expense, Expense List, partial no: **full expense return only**, Cash/Bank effects, one-time return, audit history and dashboard outstanding amount.
15. Forgot Password: mobile → account-specific recovery email OTP → new password. Requires an email delivery provider; see setup below.

## Important migration and email setup

New migration: `Admin/migrations/0009_account_recovery_otp.sql`. It adds `users.recovery_email` and `password_reset_otps`. The deployment script backs up D1 and applies pending migrations before deploy. Do not skip it.

Email sending uses Resend's HTTPS API, requiring a verified domain. Configure Cloudflare Admin Worker secrets BEFORE using Forgot Password:

```bash
cd Admin
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put EMAIL_FROM
cd ..
```

For `EMAIL_FROM`, enter an email on a domain verified with Resend, such as `billing@your-verified-domain.example` (replace this example; do NOT enter the example as-is). Sender display name is **MLM BILL**. Never put the API key in `wrangler.jsonc`, source or browser.

After deploy, log into each owner/staff account → **My Profile → Set My Recovery Email**. Enter that login account’s email and current password. Owner and staff accounts use separate recovery emails; never fall back to another person's email. OTP expires after 10 minutes, is single-use and is blocked after 5 wrong attempts. Email service and end-to-end OTP delivery cannot be tested without credentials.

## Tests and limits

Verified in the current source environment: 6 focused backend tests (stock, expenses, permissions and earlier MRP conversions), 7 frontend-print/export/source tests; TypeScript JSX parse succeeds. Entire Vite build is **not verified** because the dependency install could not complete in this environment. Deployment script runs clean npm ci, focused tests and actual builds before altering D1; stops if any step fails.

This release changes previously specified Company Stock behavior intentionally: the 18 Nov financial balance is removed in favor of the 19 Nov product-wise quantity model. Product-wise value is calculated, never manually set. Legacy orders are not retroactively credited. Editing an old order starts tracking its edited quantities; this requires review before production operation.

### Deployment

1. Extract the ZIP.
2. Configure email secrets as above if you need OTP; email setup can be performed after deployment too.
3. Run from extracted main folder:

```bash
bash DEPLOY_BOTH_GITBASH.sh
```

This script creates a D1 SQL backup, runs migration, validates DB columns, then deploys Admin followed by Franchise. Verify with a test account before general use. No live deployment has been performed from this conversation.
