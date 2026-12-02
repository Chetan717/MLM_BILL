# Cloudflare Super Admin Login Fix

## Error fixed

`NotSupportedError: Pbkdf2 failed: iteration counts above 100000 are not supported (requested 210000)`

- The original code used Cloudflare WebCrypto PBKDF2 at 210,000 iterations.
- New password records now use `pbkdf2-sha256$100000$<lowercase hex digest>` with a random 16-byte salt in the existing `salt` column.
- Existing legacy 210,000-round unversioned hashes can be verified using Node `node:crypto` and are upgraded after successful login. This compatibility path has not been exercised on your live Worker, so a direct password reset is bundled to guarantee compatible hashes.
- The login, account password-change, new customer, reset-account, and staff flows use the same hashing format.
- No D1 migrations, franchise worker changes, new database, API secrets, or user creation are required.

## Simple Git Bash steps (existing deployments)

1. Download and **extract the patch ZIP directly into your current** `MLM_SaaS_Admin_Cloudflare` folder; allow overwriting `worker/index.js`. Do not overwrite your real `wrangler.jsonc` (this patch does not contain it).
2. Open Git Bash **inside that admin folder**.
3. Run ONE command: `bash fix-admin-login-gitbash.sh`.
4. It deploys the fixed Admin Worker, then asks your **existing** Super Admin email and a **new** 14+ character password (typing is hidden), then rotates the password directly in your existing remote D1 DB. Confirm the D1 output lists your admin email. The old password is revoked; any old login sessions are removed.
5. Sign in at your Admin URL using the new password.

**If you already patched and want to keep the current password:** use `npm run cf:deploy` alone and try signing in. Old passwords should migrate on first successful login, but it is safest to rotate any password previously disclosed in chat.

## Why only Admin is patched

The Franchise Worker is a separate UI/API proxy. It forwards authentication to the Admin Worker, which owns the database and password hashing. There is nothing to change in the Franchise app.

## Verification

`npm test` -- 17 local automated tests passed including direct legacy-hash login and auto-upgrade. `node --check worker/index.js` passed. Cloudflare live deploy is not performed by the zip builder. New hashes use 100,000 rounds, the maximum currently accepted by Cloudflare Workers WebCrypto.

If deployment or login fails, open Cloudflare Worker logs with `npx wrangler tail mlm-saas-admin --format pretty`. Do not send any passwords, tokens or D1 hash values in logs/screenshots.
