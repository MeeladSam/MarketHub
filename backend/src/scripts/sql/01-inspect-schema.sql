-- Run against shopdb_full. Read-only. Paste the output back so index decisions rest on facts.

SELECT VERSION() AS mysql_version,
       @@innodb_buffer_pool_size AS buffer_pool_bytes,
       @@transaction_isolation AS isolation;

-- Approximate sizes (estimates, cheap). Do NOT use COUNT(*) on products at 50M rows just to size it.
SELECT TABLE_NAME, TABLE_ROWS AS approx_rows,
       ROUND(DATA_LENGTH / 1048576) AS data_mb, ROUND(INDEX_LENGTH / 1048576) AS index_mb
  FROM information_schema.TABLES
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('stores', 'products', 'tenants');

-- Existing indexes: inspect these BEFORE proposing any new one.
SHOW INDEX FROM stores;
SHOW INDEX FROM products;

-- Foreign keys of both tables.
SELECT TABLE_NAME, CONSTRAINT_NAME, COLUMN_NAME, REFERENCED_TABLE_NAME, REFERENCED_COLUMN_NAME
  FROM information_schema.KEY_COLUMN_USAGE
 WHERE TABLE_SCHEMA = DATABASE()
   AND TABLE_NAME IN ('stores', 'products')
   AND REFERENCED_TABLE_NAME IS NOT NULL;

-- Is products partitioned already (or planned)? Which expression?
SELECT PARTITION_NAME, PARTITION_METHOD, PARTITION_EXPRESSION, TABLE_ROWS
  FROM information_schema.PARTITIONS
 WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'products';

SHOW CREATE TABLE stores;
SHOW CREATE TABLE products;

-- Store size distribution (needed to choose realistic test stores).
-- WARNING: scans an index over the whole products table. Run once, on a dev copy, off-peak.
-- SELECT store_id, COUNT(*) AS n FROM products WHERE is_active = 1 GROUP BY store_id ORDER BY n DESC LIMIT 10;