# MLM BILL - 21 Nov 2026 - Eight Invoice Designs

Settings > Print Settings > Change Invoice Format supports eight designs:
Primary (default), Copper, Cobalt, Plum Sidebar, Classic Sand, Teal, Emerald & White, Navy & Gold.

- The choice is saved in the existing workspace `settings.update` `printing.invoiceTheme` field (owner only), and restored on refresh/login.
- Existing physical page-size options (A4, 58mm, 80mm) are preserved independently of the premium design.
- The shared invoice preview/print output renders the selected design, as do the standard record/receipt printer and thermal print output (high-contrast monochrome).
- Quotations keep their payment summary hidden; advance receipts remain amount-only.
- This is a PRESENTATION-ONLY change. Do not edit historic amounts, tax, points, deliveries, or cash/bank ledgers.
- The prior default remains `primary` when no `invoiceTheme` is stored.
- Prior PDFs already downloaded or printed are not modified; reopening and printing a record uses the latest saved theme.

## Verification
`cd Franchise && node --test tests/nov21-invoice-themes.test.mjs` (four tests pass).
Full Vite production build not verified in this environment: npm dependency installation could not complete; run the repository deployment script after backing up live D1 and testing a franchise.

## Deployment
From the extracted `MLM_BILL` directory in Git Bash:
`bash DEPLOY_BOTH_GITBASH.sh`

The supplied style references are translated into CSS-based variations. Exact pixel-for-pixel reproduction of PDF samples and every edge case across long records has not been independently visually verified.
