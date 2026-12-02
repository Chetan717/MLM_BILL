-- Secure bearer-link tokens: only a SHA-256 hash is stored, never the original token.
-- Each link is scoped to one tenant and one invoice. Public GET is read-only.
CREATE TABLE IF NOT EXISTS invoice_share_links (
  token_hash TEXT PRIMARY KEY NOT NULL,
  tenant_id TEXT NOT NULL,
  invoice_id TEXT NOT NULL,
  created_by TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  expires_at INTEGER NOT NULL,
  revoked_at TEXT,
  revoked_by TEXT
);
CREATE INDEX IF NOT EXISTS idx_invoice_shares_tenant_invoice ON invoice_share_links(tenant_id,invoice_id);
CREATE INDEX IF NOT EXISTS idx_invoice_shares_expires ON invoice_share_links(expires_at);
