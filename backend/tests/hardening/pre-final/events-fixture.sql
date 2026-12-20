-- Disposable synthetic fixture only.
CREATE TABLE events (
    id BIGINT UNSIGNED NOT NULL PRIMARY KEY,
    tenant_id INT UNSIGNED NOT NULL,
    store_id INT UNSIGNED NOT NULL,
    customer_id BIGINT UNSIGNED NULL,
    session_id CHAR(32) NOT NULL DEFAULT '',
    event_type VARCHAR(40) NOT NULL,
    product_id BIGINT UNSIGNED NULL,
    order_id BIGINT UNSIGNED NULL,
    device VARCHAR(20) NULL,
    country_code CHAR(2) NULL,
    properties JSON NULL,
    occurred_at DATETIME(3) NOT NULL
) ENGINE=InnoDB;

CREATE TABLE events_partitioned LIKE events;

ALTER TABLE events_partitioned
DROP PRIMARY KEY,
ADD PRIMARY KEY(id, occurred_at)
PARTITION BY RANGE COLUMNS(occurred_at) (
    PARTITION p2024 VALUES LESS THAN ('2025-01-01'),
    PARTITION p2025 VALUES LESS THAN ('2026-01-01'),
    PARTITION p2026 VALUES LESS THAN ('2027-01-01'),
    PARTITION p_future VALUES LESS THAN (MAXVALUE)
);
