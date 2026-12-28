-- Requires coordinated deployment with the inventory adjustment API.
CREATE TABLE inventory_adjustment_requests (
    tenant_id INT UNSIGNED NOT NULL,
    store_id INT UNSIGNED NOT NULL,
    account_id BIGINT UNSIGNED NOT NULL,
    request_key VARCHAR(128)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    request_hash CHAR(64)
        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    response_json JSON NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (tenant_id, store_id, account_id, request_key)
) ENGINE=InnoDB;
