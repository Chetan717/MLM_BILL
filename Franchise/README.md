# Franchise App (separate deployment)

Independent React/Vite Cloudflare Worker with billing UI. Deploy **after** the Admin Worker using `npm install`, `npm test`, `npm run build`, `npx wrangler deploy`.

`wrangler.jsonc` name: `mlm-saas-franchise`, service binding: `BACKEND` -> `mlm-saas-admin`. Does **not** store database credentials. Backend APIs use same-origin `/api` proxy via Cloudflare Service Binding. No demo bypass or public Sign Up.
