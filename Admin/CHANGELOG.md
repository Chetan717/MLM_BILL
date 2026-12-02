# 3.0.0 — Cloudflare SaaS commercialization refactor

- Replaced client-edited D1 workspace snapshot PUT with server-authoritative commands and tenant permission checks.
- Added atomic D1 revision-gated operation log, append-only audit table, sharded data sections, login attempt throttling and private R2 uploads.
- Added actual Owner/Manager/Cashier authentication and staff creation/disable, password change and Super Admin owner password reset.
- Added true D1-backed sales, dues, split payments, UTR checks, purchase orders, partial good/leakage receipt, replacements, stock adjustment, delivery, refunds, exchanges, cash transfer and daily closing actions.
- Updated dashboard graph from illustrative numbers to values computed from saved transactions.
- Preserved existing SaaS Super Admin, manual license and payment, upgraded SaaS metrics with 7-day expiry and current month revenue.
- Wrote integration tests and go-live acceptance checklist. See SECURITY_AND_LIMITATIONS.md for launch blockers.
