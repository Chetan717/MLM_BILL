-- Transaction gate: all business changes use optimistic revision compare-and-swap.
-- INSERT is FIRST in the atomic D1.batch. Trigger validates current revision BEFORE any writes.
CREATE TABLE IF NOT EXISTS operation_log (
 tenant_id TEXT NOT NULL REFERENCES tenants(id), op_id TEXT NOT NULL,
 expected_revision INTEGER NOT NULL, actor_id TEXT NOT NULL REFERENCES users(id),
 action TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
 PRIMARY KEY (tenant_id, op_id)
);
CREATE INDEX IF NOT EXISTS operation_log_actor_idx ON operation_log(tenant_id,created_at);
CREATE TRIGGER IF NOT EXISTS operation_revision_guard BEFORE INSERT ON operation_log
BEGIN
 SELECT CASE WHEN COALESCE((SELECT revision FROM workspaces WHERE tenant_id=NEW.tenant_id),-1) != NEW.expected_revision OR NOT EXISTS(SELECT 1 FROM tenants WHERE id=NEW.tenant_id AND status='active' AND license_until >= date('now'))
   THEN RAISE(ABORT, 'workspace_revision_conflict') END;
END;
CREATE TABLE IF NOT EXISTS app_audit (
 id TEXT PRIMARY KEY, tenant_id TEXT NOT NULL REFERENCES tenants(id),
 actor_id TEXT NOT NULL REFERENCES users(id), action TEXT NOT NULL,
 detail TEXT NOT NULL, occurred_at TEXT NOT NULL, op_id TEXT NOT NULL,
 FOREIGN KEY (tenant_id, op_id) REFERENCES operation_log(tenant_id, op_id)
);
CREATE INDEX IF NOT EXISTS app_audit_tenant_idx ON app_audit(tenant_id,occurred_at);
CREATE TABLE IF NOT EXISTS login_throttle (
 ip_hash TEXT PRIMARY KEY, attempts INTEGER NOT NULL DEFAULT 0,
 window_start INTEGER NOT NULL DEFAULT 0, blocked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS staff_roles (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, role TEXT NOT NULL CHECK(role IN ('manager','cashier')));
CREATE UNIQUE INDEX IF NOT EXISTS one_superadmin ON users(role) WHERE role='superadmin';
