-- Shard records for D1 per-row limits; workspaces table retains revision/tenant locking.
CREATE TABLE IF NOT EXISTS workspace_sections (
 tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
 section_key TEXT NOT NULL, data TEXT NOT NULL,
 updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (tenant_id, section_key)
);
