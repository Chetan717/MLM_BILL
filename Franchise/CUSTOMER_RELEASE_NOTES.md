# Franchise Web App — Customer UI and Mobile Update

This ZIP contains the complete Franchise React/Worker source. It is **not** a separately deployed database; it uses the existing `BACKEND` Cloudflare service binding to `mlm-saas-admin`.

## Updated

- Removed the visible `Cloudflare D1 · ... (owner) · Sign Out` bar and the cloud/database badge / technical footer. The user remains authenticated and can **Sign Out from My Profile**.
- Professional invoice-only A4 print and its customer/product/date filename remain intact.
- All franchise **table list** screens now use 10/25/50 rows per page, next/previous/first/last, correct count, and page reset when searching/filtering.
- Customer History cards also paginate. Date-range totals and financial summaries still calculate across the full filtered dataset.
- Mobile-width app uses a slide-out drawer with a dimmed backdrop, touch-friendly inputs/buttons, and responsive two-column metrics. Paginated tables become readable vertical cards on narrow screens; forms and dialogs fit 320px+ screens without desktop-width sidebars.
- No changes to API endpoints, tenant identity, cash, billing, stock, license checks, audit, or customer data schema.

## Deployment to existing Worker

1. Keep an offline backup of your current deployed source and any local changes.
2. Replace the *franchise-app* source with these files (or copy the changed `src` files and `index.html` into your current folder).
3. In Git Bash from the Franchise project directory, run:

```bash
npm install
npm test
npm run cf:deploy
```

Your `wrangler.jsonc` must keep the `BACKEND` service binding pointing to `mlm-saas-admin`. This ZIP already has the expected binding.

## Performance / launch limitations

**The new pagination is client-side.** It reduces browser DOM rendering and makes navigation usable on phones, but does **not** paginate D1 SQL reads. The existing API loads its workspace and calculates filtered totals in the browser. Large multi-year customer datasets still require server-side query pagination, indexing, backup/restore drills and load tests before a large commercial roll-out.

These source changes passed JSX parse/transpile and all available automated Node tests. A full Vite production build and mobile browser device run were not completed in the authoring environment because npm dependency download timed out. Do not claim that production deployment is already verified.
