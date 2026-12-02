# Security, financial correctness and known limitations

## Improved versus the earlier demo

- No user can send an arbitrary workspace JSON snapshot and overwrite financial records (`PUT /api/workspace` removed). Each change is a **server-validated command**, and the tenant ID always comes from the authenticated session.
- Server creates invoice/order/receipt numbers, calculates totals from server product prices, validates integer stock and cents, enforces UTR uniqueness, validates stock delivery/receiving, checks available cash/bank for outflows, checks refund caps, enforces user role and license status.
- D1 `batch` uses **operation-log INSERT first** with a database trigger that checks the expected workspace revision and active license before any write. Concurrent or repeated actions roll back rather than silently commit.
- Audit has both a finite workspace UI history and an append-only `app_audit` D1 table. Staff identities are authenticated, not selectable in the browser.
- Login cookie is HttpOnly, Secure and SameSite=Lax. Password hashes are PBKDF2 + random salts; login attempts are throttled. Private APIs return no-store, with security headers and origin checks.
- R2 objects are private and scoped by `tenantId/fileUUID`; object fetches require a valid licensed session.

## Not yet verified / limitations requiring work before public commercial launch

1. **Real deployment unverified.** No Cloudflare account/credentials were provided, so production DNS, R2, D1 migrations and HTTPS live behavior have **not** been deployed or tested here. Run the `GO_LIVE_CHECKLIST.md` on a staging account and real cloud environment.
2. **GST and statutory compliance.** Professional Indian tax invoices need verified company details, tax rate per item, HSN/SAC as applicable, CGST/SGST/IGST split, rounding, credit notes and accountancy validation. Current sale price represents the configured price and is **not** a certified GST computation. Have a CA/tax professional approve before issuing statutory tax invoices.
3. **WhatsApp direct messaging not integrated.** Official WhatsApp Business access, allowed onboarding templates, approvals, messaging charges and customer opt-ins remain external requirements. The app has text preview only, not QR pairing.
4. **Load / stress testing pending.** D1 rows are now sharded 100 entries per row, but the browser still loads the complete tenant workspace. For high-volume franchises, replace bulk data hydration with paginated, indexed entity APIs and per-entity ledger tables.
5. **Backup/recovery drill pending.** Configure Cloudflare D1 Time Travel/restore procedures, periodic off-site backups as your technical safety policy, and test restore without overwriting active businesses. R2 attachment lifecycle / backups also need operational ownership.
6. **Formal security review pending.** Independent penetration test for CSRF, session fixation, brute-force / WAF, file malware scanning, access control, DoS, password policy and incident response, plus privacy/legal requirements for customer mobile numbers and invoices.
7. **Offline payments require human verification.** Manual payments and license renewals are intentionally separate: an admin must first verify payment in their bank/UPI statements and then record it and renew the license.
8. **No self-serve sign-up, payment gateway, subscription auto-charge, automatic WhatsApp invoice delivery or email service.** These are intentionally omitted per owner requirement.
9. **No certified double-entry accounting ledger / reconciliation export.** Current cash/bank summaries are transaction-derived, and no audited bank reconciliation/ledger architecture is included. Review of refunds, returns, exchange points and compliance is required before real-money production.

## Cloudflare secrets / operational rules

- Keep `BOOTSTRAP_TOKEN` temporary. Delete it immediately after admin creation. Never store credentials, database UUID secrets or manual UPI verification tokens in source control.
- Run 0001, 0002, 0003 migrations against a backup/staging environment before production migration.
- Use owner and staff accounts separately; never share owner credentials with cashiers.
- Configure production WAF, request rate limits and monitoring for API error rates, license renewals, R2 usage, D1 rows read/write, and authentication attempts.
- Maintain a customer support policy for account password reset and duplicate UTR disputes.

This package is intended as a **deployable full-stack beta/release candidate**, not a guarantee of commercial readiness or financial compliance. A successful local test suite is necessary but not sufficient for going live.
