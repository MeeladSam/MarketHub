-- Proposal. Apply only after 007. No automatic grants to existing merchants.
ALTER TABLE mh_store_grants MODIFY COLUMN permission
    ENUM('orders:read','orders:fulfill','analytics:read','products:read','products:write') NOT NULL;
