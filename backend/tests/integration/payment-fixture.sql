INSERT INTO products (id, tenant_id, store_id, sku, title, category, price, stock_qty, created_at) VALUES
(111, 1, 1, 'PAY-111', 'Mock payment item', 'test', 7.25, 10, NOW()),
(112, 1, 1, 'PAY-112', 'Cash on delivery item', 'test', 3.50, 10, NOW()),
(113, 1, 1, 'PAY-113', 'Payment rollback item', 'test', 9.00, 10, NOW()),
(114, 1, 1, 'PAY-114', 'Decline and validation item', 'test', 4.15, 10, NOW()),
(115, 1, 1, 'PAY-115', 'Payment lock contention item', 'test', 2.15, 1, NOW());
INSERT INTO orders (id, tenant_id, store_id, customer_id, order_number, status, channel, currency,
                    subtotal, total, item_count, shipping_country, created_at, updated_at)
VALUES (241, 1, 1, 1, 'MH-PAYMENT-LEGACY', 'paid', 'web', 'SAR', 8.00, 8.00, 0, 'PS', NOW(), NOW());
INSERT INTO payments (tenant_id, order_id, provider, status, amount, currency, created_at)
VALUES (1, 241, 'paypal', 'failed', 8.00, 'SAR', NOW()), (1, 241, 'card', 'captured', 8.00, 'SAR', NOW());
