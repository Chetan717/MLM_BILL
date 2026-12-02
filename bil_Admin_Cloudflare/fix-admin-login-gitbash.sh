#!/usr/bin/env bash
# Run from the EXISTING admin project folder after placing this patch ZIP contents in it.
# Updates the existing Admin Worker, then securely rotates the existing Super Admin password in remote D1.
set -euo pipefail

if [[ ! -f worker/index.js || ! -f wrangler.jsonc || ! -f package.json ]]; then
  echo 'ERROR: Open Git Bash in your deployed MLM_SaaS_Admin_Cloudflare project folder.'
  exit 1
fi
if ! grep -q 'PASSWORD_ITERATIONS=100000' worker/index.js; then
  echo 'ERROR: Login patch missing. Extract the Login Fix ZIP into this project folder first.'
  exit 1
fi

echo 'STEP 1/2: Deploying patched Cloudflare Admin Worker...'
npm run cf:deploy

echo
echo 'STEP 2/2: Rotate the existing Super Admin password directly in remote D1.'
echo 'Use a NEW unique password; do not reuse one posted in chat.'
read -r -p 'Existing Super Admin email: ' ADMIN_EMAIL
read -r -s -p 'NEW Admin Password (minimum 14 characters): ' ADMIN_PASSWORD
echo
read -r -s -p 'Confirm NEW Admin Password: ' ADMIN_PASSWORD_CONFIRM
echo
if [[ "$ADMIN_PASSWORD" != "$ADMIN_PASSWORD_CONFIRM" ]]; then
  echo 'ERROR: Passwords do not match.'
  unset ADMIN_PASSWORD ADMIN_PASSWORD_CONFIRM
  exit 1
fi
if [[ ${#ADMIN_PASSWORD} -lt 14 || ${#ADMIN_PASSWORD} -gt 128 ]]; then
  echo 'ERROR: Password must be between 14 and 128 characters.'
  unset ADMIN_PASSWORD ADMIN_PASSWORD_CONFIRM
  exit 1
fi

TMP_SQL="./.mlm-admin-reset-$$.sql"
cleanup(){ rm -f -- "$TMP_SQL"; unset ADMIN_PASSWORD ADMIN_PASSWORD_CONFIRM ADMIN_EMAIL TMP_SQL; }
trap cleanup EXIT INT TERM

# Password is never included in a command-line argument or saved in plaintext.
ADMIN_EMAIL="$ADMIN_EMAIL" ADMIN_PASSWORD="$ADMIN_PASSWORD" TMP_SQL="$TMP_SQL" node <<'NODE'
const fs=require('node:fs');
const crypto=require('node:crypto');
const email=(process.env.ADMIN_EMAIL||'').trim().toLowerCase();
const password=process.env.ADMIN_PASSWORD||'';
if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>190){
  console.error('ERROR: Enter a valid email.');process.exit(1);
}
const salt=crypto.randomBytes(16).toString('base64');
const hash=crypto.pbkdf2Sync(password,Buffer.from(salt,'base64'),100000,32,'sha256').toString('hex');
const savedHash='pbkdf2-sha256$100000$'+hash;
const quote=s=>"'"+s.replace(/'/g,"''")+"'";
const sql=`UPDATE users SET salt=${quote(salt)},password_hash=${quote(savedHash)} WHERE role='superadmin' AND lower(email)=${quote(email)};\nDELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE role='superadmin' AND lower(email)=${quote(email)});\nSELECT name,email,role,active FROM users WHERE role='superadmin' AND lower(email)=${quote(email)};\n`;
fs.writeFileSync(process.env.TMP_SQL,sql,{mode:0o600});
NODE
unset ADMIN_PASSWORD ADMIN_PASSWORD_CONFIRM
npx wrangler d1 execute mlm-franchise-saas --remote --file="$TMP_SQL" --yes

echo
echo 'IMPORTANT: Confirm the last D1 query returned your Super Admin email.'
echo 'If the row is present, login using your NEW password at:'
echo 'https://mlm-saas-admin.chaitanyachaudhari717.workers.dev'
echo 'No database migrations or new Super Admin account are needed.'
