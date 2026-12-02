-- Staff permissions are tenant-isolated by users.tenant_id and staff_roles.user_id.
-- NULL preserves historic role permissions until owner explicitly sets custom grants.
ALTER TABLE staff_roles ADD COLUMN permissions_json TEXT;
