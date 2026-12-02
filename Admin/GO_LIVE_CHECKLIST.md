# SaaS go-live acceptance checklist (complete before accepting paying businesses)

- [ ] Connect Cloudflare account, create D1 and R2, configure real domain/HTTPS and account-specific secrets; apply migrations to staging and production.
- [ ] `npm ci`, `npm test`, `npm run build`, `npm run cf:deploy` all pass in CI and Cloudflare.
- [ ] Create Super Admin once; delete BOOTSTRAP_TOKEN; verify public sign-up does not exist.
- [ ] Super Admin creates two separate franchises and staff accounts; confirm that records/files from Account A cannot be read by Account B.
- [ ] Test license expiration and suspension across all pages and endpoints, including file access; verify renewal and manual payment do not charge customers automatically.
- [ ] Confirm invoice creation without stock deduction; partial delivery deducts only shipped pieces; repeat/concurrent delivery cannot overdraw stock.
- [ ] Test Cash + Bank partial receipt, UTR replay across sale and dues, payment dates, dashboard subtotals, refund account balances and cash-to-bank transfer.
- [ ] Test Company Order -> partial receive -> good stock vs leakage claim -> replacement and outstanding company dues.
- [ ] Test Return / Refund / Exchange with accepted and rejected stock, partial refund, duplicate returns and equal-points replacement.
- [ ] Test owner/manager/cashier permissions through direct API requests (not only hidden menu links).
- [ ] Test simultaneous invoices on two devices; verify conflict handling, unique invoice numbers and no double charge.
- [ ] Validate all printed customer documents and GST/tax invoice requirements with a local accounting professional.
- [ ] Test D1 restore and private R2 receipt recovery. Configure ongoing backups, retention, uptime alerts and incident response.
- [ ] Run an independent security assessment and meaningful load/stress test, including large data sets and high concurrent traffic.
- [ ] Configure WhatsApp Business onboarding and consent only if/direct when the owner intends to sell that advertised capability; until then label it unavailable.
- [ ] Sign off a staged pilot with real reconciliation before moving any paying customer to the system.
