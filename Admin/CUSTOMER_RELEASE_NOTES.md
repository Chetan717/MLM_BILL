# SaaS Admin — Pagination and Mobile Navigation Update

Keep deploying Admin and Franchise separately. This is the Admin application with the previously fixed PBKDF2 login logic and D1/R2 Worker.

## Updated

- Accounts list: pagination 10/25/50 records, first/previous/next/last and search reset.
- Manual Payments list: pagination 10/25/50 records.
- Overview recent accounts remain a short 8-row preview.
- Mobile admin navigation collapses into a drawer; forms and tables remain usable with touch-friendly controls and horizontally scrollable rows.
- No change to authentication, Super Admin bootstrap, passwords, manual license billing, database migrations, or customer data.

## IMPORTANT — Preserve existing D1 database ID

The source `wrangler.jsonc` has `REPLACE_WITH_YOUR_D1_DATABASE_UUID` as a placeholder. **Do not deploy this literal value.** Keep the working `wrangler.jsonc` from your current installed Admin folder (with your actual D1 UUID and R2 bucket). When updating just the UI, copy **only** `src/Admin.jsx` and `src/saas.css` into the existing Admin project; no Worker change or D1 migration is required.

Then from the existing Admin directory (Git Bash):

```bash
npm install
npm test
npm run cf:deploy
```

A full Vite production build and live Cloudflare deployment were not verified here due to npm download timeout; automated backend tests passed.
