INSERT INTO orders
    (id, tenant_id, store_id, customer_id, order_number, status, channel, currency, subtotal,
     total, item_count, shipping_city, shipping_country, created_at, updated_at)
VALUES
    (301, 1, 1, 1, 'MH-TEST-301', 'paid', 'web', 'SAR', 10.50, 10.50, 1, 'Nablus', 'PS', NOW(), NOW()),
    (302, 1, 1, 1, 'MH-TEST-302', 'paid', 'web', 'SAR', 5.25, 5.25, 0, 'Nablus', 'PS', NOW(), NOW()),
    (303, 2, 2, 2, 'MH-TEST-303', 'paid', 'web', 'EUR', 9.00, 9.00, 0, 'Nablus', 'PS', NOW(), NOW());
INSERT INTO order_items (tenant_id, order_id, product_id, quantity, unit_price, line_total)
VALUES (1, 301, 101, 2, 5.25, 10.50);
