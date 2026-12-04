-- Team review required before applying outside isolated tests.
CREATE TABLE checkout_requests (
    tenant_id INT UNSIGNED NOT NULL,
    store_id INT UNSIGNED NOT NULL,
    customer_id BIGINT UNSIGNED NOT NULL,
    request_key VARCHAR(128) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    request_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    order_id BIGINT UNSIGNED NULL,
    response_json JSON NULL,
    created_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6),
    PRIMARY KEY (tenant_id, store_id, customer_id, request_key),
    CONSTRAINT fk_checkout_request_order FOREIGN KEY (order_id) REFERENCES orders(id)
) ENGINE=InnoDB;
