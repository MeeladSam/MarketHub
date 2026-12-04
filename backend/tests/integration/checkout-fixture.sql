INSERT INTO tenants (id, name, country_code, created_at) VALUES
(1, 'Checkout test tenant', 'PS', NOW()), (2, 'Other test tenant', 'PS', NOW());
INSERT INTO stores (id, tenant_id, name, slug, currency, created_at) VALUES
(1, 1, 'Test store', 'test-store', 'SAR', NOW()),
(2, 2, 'Other store', 'other-test-store', 'EUR', NOW());
INSERT INTO customers (id, tenant_id, store_id, email, first_name, last_name, country_code, created_at) VALUES
(1, 1, 1, 'checkout@example.invalid', 'Test', 'Customer', 'PS', NOW()),
(2, 2, 2, 'other@example.invalid', 'Other', 'Customer', 'PS', NOW());
INSERT INTO products (id, tenant_id, store_id, sku, title, category, price, stock_qty, created_at) VALUES
(101, 1, 1, 'TEST-101', 'First item', 'test', 5.25, 10, NOW()),
(102, 1, 1, 'TEST-102', 'Second item', 'test', 5.75, 10, NOW()),
(103, 1, 1, 'TEST-103', 'Rollback item', 'test', 2.00, 10, NOW()),
(104, 1, 1, 'TEST-104', 'Later rollback item', 'test', 3.00, 10, NOW()),
(105, 1, 1, 'TEST-105', 'Scarce item', 'test', 4.00, 1, NOW()),
(106, 1, 1, 'TEST-106', 'Adjustment item', 'test', 8.00, 10, NOW()),
(107, 1, 1, 'TEST-107', 'Idempotency item', 'test', 3.00, 10, NOW()),
(108, 1, 1, 'TEST-108', 'Second idempotency item', 'test', 4.00, 10, NOW()),
(109, 1, 1, 'TEST-109', 'Retry item', 'test', 6.00, 10, NOW()),
(110, 1, 1, 'TEST-110', 'Lost acknowledgement item', 'test', 7.00, 10, NOW()),
(201, 2, 2, 'TEST-201', 'Other store item', 'test', 9.00, 10, NOW());
