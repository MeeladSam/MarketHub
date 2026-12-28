-- Proposal only. Requires team approval and a representative staging rehearsal.
-- Targets the tenant/store-scoped merchant list ordered by created_at DESC, id DESC.
-- Retain the existing indexes until DBA measures read and write costs on the team workload.
ALTER TABLE orders
    ADD INDEX idx_orders_merchant_recent (tenant_id, store_id, created_at, id);
