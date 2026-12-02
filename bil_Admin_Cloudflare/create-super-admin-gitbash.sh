#!/usr/bin/env bash
# One-time Super Admin creation for MLM SaaS Cloudflare D1.
# Run this from the Admin project's directory in Git Bash:
#   bash create-super-admin-gitbash.sh
set -euo pipefail

if [[ ! -f wrangler.jsonc ]] || [[ ! -f migrations/0001_init.sql ]]; then
  echo 'ERROR: Open Git Bash inside the MLM_SaaS_Admin_Cloudflare project folder first.'
  exit 1
fi

read -r -p 'New Admin Email: ' ADMIN_EMAIL
read -r -s -p 'New Admin Password (14 or more characters): ' ADMIN_PASSWORD
echo
read -r -s -p 'Confirm New Password: ' CONFIRM_PASSWORD
echo

if [[ "$ADMIN_PASSWORD" != "$CONFIRM_PASSWORD" ]]; then
  echo 'ERROR: Passwords do not match.'
  unset ADMIN_PASSWORD CONFIRM_PASSWORD
  exit 1
fi
if [[ ${#ADMIN_PASSWORD} -lt 14 ]] || [[ ${#ADMIN_PASSWORD} -gt 128 ]]; then
  echo 'ERROR: Password must be 14 to 128 characters long.'
  unset ADMIN_PASSWORD CONFIRM_PASSWORD
  exit 1
fi

TMP_SQL="./.mlm-superadmin-setup-$$.sql"
cleanup() { rm -f -- "$TMP_SQL"; unset ADMIN_PASSWORD CONFIRM_PASSWORD ADMIN_EMAIL TMP_SQL; }
trap cleanup EXIT INT TERM

# Hash format is identical to worker/index.js: 16-byte salt encoded in base64,
# PBKDF2-HMAC-SHA256, 210000 iterations, 32-byte key encoded in lowercase hex.
ADMIN_EMAIL="$ADMIN_EMAIL" ADMIN_PASSWORD="$ADMIN_PASSWORD" TMP_SQL="$TMP_SQL" node <<'NODE'
const fs = require('node:fs');
const crypto = require('node:crypto');
const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD || '';
if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 190) {
  console.error('ERROR: Enter a valid email address.'); process.exit(1);
}
const salt = crypto.randomBytes(16).toString('base64');
const hash = crypto.pbkdf2Sync(password, Buffer.from(salt,'base64'), 210000, 32, 'sha256').toString('hex');
const id = crypto.randomUUID();
const sqlString = str => "'" + str.replace(/'/g, "''") + "'";
const sql = `INSERT INTO users (id,tenant_id,name,email,salt,password_hash,role,active)
SELECT ${sqlString(id)}, NULL, 'Super Admin', ${sqlString(email)}, ${sqlString(salt)}, ${sqlString(hash)}, 'superadmin', 1
WHERE NOT EXISTS (SELECT 1 FROM users WHERE role='superadmin');\n`;
fs.writeFileSync(process.env.TMP_SQL,sql,{mode:0o600});
NODE

unset ADMIN_PASSWORD CONFIRM_PASSWORD
echo 'Creating Super Admin directly in your REMOTE Cloudflare D1 database...'
npx wrangler d1 execute mlm-franchise-saas --remote --file="$TMP_SQL" --yes

echo
echo 'Super Admin record currently in D1:'
npx wrangler d1 execute mlm-franchise-saas --remote --command="SELECT name,email,role,active FROM users WHERE role='superadmin';"
echo
echo 'DONE: If the email above matches the one you entered, open the Admin website and sign in.'
echo 'If another email is already listed, the script did NOT replace the existing Super Admin.'
echo 'After login, remove any old bootstrap secret: npx wrangler secret delete BOOTSTRAP_TOKEN'
