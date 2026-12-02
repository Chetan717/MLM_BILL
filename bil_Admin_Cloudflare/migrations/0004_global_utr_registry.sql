-- Global transaction reference uniqueness across all tenants and payment modules.
-- Existing records should be indexed using Admin's UTR Backfill action after migration.
CREATE TABLE IF NOT EXISTS payment_utr_registry (
 normalized_utr TEXT PRIMARY KEY NOT NULL,
 tenant_id TEXT NOT NULL,
 record_type TEXT NOT NULL,
 record_number TEXT NOT NULL,
 operation_id TEXT NOT NULL,
 created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_utr_registry_tenant ON payment_utr_registry(tenant_id);
