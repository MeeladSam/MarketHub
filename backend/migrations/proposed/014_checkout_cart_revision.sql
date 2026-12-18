-- D01: proposed, apply only after 003 with checkout writers stopped.
-- Preflight separately: group committed receipts by scope and cartRevision;
-- any duplicate must be adjudicated before deployment. No data is repaired here.
-- One atomic ALTER validates historical receipts and adds the durable constraint.
SET SESSION lock_wait_timeout = 10;
ALTER TABLE checkout_requests
    ADD COLUMN cart_revision_digest BINARY(32) GENERATED ALWAYS AS (
        CASE WHEN JSON_TYPE(JSON_EXTRACT(response_json, '$.cartRevision')) = 'STRING'
             THEN UNHEX(SHA2(JSON_UNQUOTE(JSON_EXTRACT(response_json, '$.cartRevision')), 256))
             ELSE NULL END
    ) STORED,
    ADD UNIQUE KEY uq_checkout_cart_revision
        (tenant_id, store_id, customer_id, cart_revision_digest);
