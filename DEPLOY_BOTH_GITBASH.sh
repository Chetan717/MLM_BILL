#!/usr/bin/env bash
# MLM BILL 19 Nov release. Admin + Franchise; D1 backup is mandatory before migrations.
set -Eeuo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ADMIN="$ROOT/Admin"
FRANCHISE="$ROOT/Franchise"
[[ -f "$ADMIN/worker/index.js" && -f "$ADMIN/wrangler.jsonc" && -f "$FRANCHISE/src/main-app.jsx" && -f "$FRANCHISE/wrangler.jsonc" ]] || { echo "Incomplete software folders" >&2; exit 1; }

echo "[1/7] Install Admin dependencies..."
(cd "$ADMIN" && npm ci)
echo "[2/7] Install Franchise dependencies..."
(cd "$FRANCHISE" && npm ci)
echo "[3/7] Run focused Admin + Finance tests..."
(cd "$ADMIN" && node --experimental-sqlite --test tests/nov17-profile-mrp-partial.test.mjs tests/nov19-company-software-stock-expense.test.mjs tests/nov19-nine-updates.test.mjs)
echo "[4/7] Run focused Franchise + Print tests..."
(cd "$FRANCHISE" && node --test tests/mobile-login-ui.test.mjs tests/invoice-preview-pdf-fix.test.mjs tests/nov18-pending-export.test.mjs tests/nov19-nine-print.test.mjs tests/nov19-payment-summary.test.mjs tests/nov23-pricing-order-thermal.test.mjs)

echo "[5/7] Build BOTH apps before making live changes..."
(cd "$ADMIN" && npm run build)
(cd "$FRANCHISE" && npm run build)

echo "[6/7] Backup D1, apply pending migrations and validate columns..."
mkdir -p "$ROOT/Database_Backups"
STAMP="$(date +%Y%m%d-%H%M%S)"
(cd "$ADMIN" && npx wrangler d1 export mlm-franchise-saas --remote --output="$ROOT/Database_Backups/backup-$STAMP.sql")
(cd "$ADMIN" && npx wrangler d1 migrations apply mlm-franchise-saas --remote)
(cd "$ADMIN" && npx wrangler d1 execute mlm-franchise-saas --remote --command "SELECT mobile FROM users LIMIT 0;")
(cd "$ADMIN" && npx wrangler d1 execute mlm-franchise-saas --remote --command "SELECT deleted_at FROM tenants LIMIT 0;")
(cd "$ADMIN" && npx wrangler d1 execute mlm-franchise-saas --remote --command "SELECT permissions_json FROM staff_roles LIMIT 0;")

echo "[7/7] Deploy Admin, then Franchise Web..."
(cd "$ADMIN" && npx wrangler deploy)
(cd "$FRANCHISE" && npx wrangler deploy)
echo "DONE. Admin + Franchise deployed. Verify public pricing/WhatsApp, Company Dues paid totals, received-list amounts and both thermal widths using a test franchise."
