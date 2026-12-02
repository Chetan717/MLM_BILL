-- Non-destructive archival. Retain invoices, payments and audit/history.
ALTER TABLE tenants ADD COLUMN deleted_at TEXT;
CREATE INDEX IF NOT EXISTS tenants_active_page_idx ON tenants(deleted_at, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS tenants_status_license_page_idx ON tenants(deleted_at, status, license_until, created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS tenants_name_prefix_idx ON tenants(name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS tenants_franchise_prefix_idx ON tenants(franchise_name COLLATE NOCASE);
CREATE INDEX IF NOT EXISTS payments_page_idx ON manual_payments(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS payments_tenant_sum_idx ON manual_payments(tenant_id,amount_paise);
-- Enforce idempotent delete even across concurrently executing Workers.
CREATE UNIQUE INDEX IF NOT EXISTS license_events_one_archive_idx ON license_events(tenant_id) WHERE action='deleted';
