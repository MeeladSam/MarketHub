-- Proposed migration. Requires approval before shared deployment.
ALTER TABLE mh_store_grants
MODIFY COLUMN permission
ENUM('orders:read','orders:fulfill','analytics:read') NOT NULL;
