const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { test } = require('node:test');

test('mock payment and COD commit with their checkout order', async (suite) => {
    assert.match(process.env.DB_NAME || '', /^markethub_test_payment_[a-z0-9_]+$/);
    process.env.CHECKOUT_IDEMPOTENCY_ENABLED = 'true';
    const pool = require('../../src/config/database');
    const checkout = require('../../src/features/checkout/checkout.service');
    const payments = require('../../src/features/payments/payment.repository');
    suite.after(() => pool.end());

    const nextYear = String(new Date().getUTCFullYear() + 1).slice(-2);
    const card = { holder: 'DEMO CUSTOMER', number: '4242424242424242', expiration: '12/' + nextYear, cvv: '123' };
    const online = { method: 'mock_card', card };
    const cod = { method: 'cod' };
    const place = (productId, payment, key = randomUUID()) => checkout.placeOrder({
        tenantId: 1, storeId: 1, customerId: 1, shippingCity: 'Nablus', shippingCountry: 'PS',
        items: [{ productId, quantity: 1, unitPrice: '0.01' }], payment
    }, key);
    const query = async (sql, values = []) => (await pool.execute(sql, values))[0];
    const state = async (id) => ({
        stock: (await query('SELECT stock_qty FROM products WHERE id=?', [id]))[0].stock_qty,
        items: (await query('SELECT COUNT(*) AS n FROM order_items WHERE product_id=?', [id]))[0].n,
        movements: (await query('SELECT COUNT(*) AS n FROM inventory_movements WHERE product_id=?', [id]))[0].n,
        updates: (await query('SELECT COUNT(*) AS n FROM product_sync_outbox WHERE product_id=?', [id]))[0].n
    });
    const stored = (id) => query('SELECT order_id, checkout_order_id, tenant_id, provider, status, amount, currency, provider_ref FROM payments WHERE order_id=?', [id]);

    await suite.test('approves an online fixture exactly once under concurrent replay', async () => {
        const key = randomUUID();
        const [first, replay] = await Promise.all([place(111, online, key), place(111, online, key)]);
        assert.deepEqual(first, replay);
        assert.equal(first.status, 'pending');
        assert.deepEqual(first.payment, { method: 'mock_card', status: 'paid', amount: '7.25', currency: 'SAR' });
        assert.deepEqual(await stored(first.orderId), [{
            order_id: first.orderId, checkout_order_id: first.orderId, tenant_id: 1,
            provider: 'card', status: 'captured', amount: '7.25', currency: 'SAR', provider_ref: null
        }]);
        assert.deepEqual(await state(111), { stock: 9, items: 1, movements: 1, updates: 1 });
        await assert.rejects(query(
            "INSERT INTO payments (tenant_id, order_id, provider, status, amount, currency, created_at, checkout_order_id) VALUES (1, ?, 'card', 'captured', 7.25, 'SAR', NOW(), ?)",
            [first.orderId, first.orderId]
        ), { code: 'ER_DUP_ENTRY' });
        await assert.rejects(place(111, cod, key), { statusCode: 409 });
        const receipt = (await query('SELECT response_json FROM checkout_requests WHERE order_id=?', [first.orderId]))[0];
        assert.doesNotMatch(JSON.stringify(receipt), /4242424242424242|DEMO CUSTOMER|"cvv"|"expiration"/);
    });

    await suite.test('rejects invalid fields, non-fixture cards and a simulated decline without side effects', async () => {
        const before = await query('SELECT (SELECT COUNT(*) FROM orders) orders, (SELECT COUNT(*) FROM payments) payments, (SELECT COUNT(*) FROM checkout_requests) receipts');
        for (const [override, failure] of [
            [{ number: '4242424242424241' }, { statusCode: 400, message: 'Enter a valid test card number' }],
            [{ number: '4111111111111111' }, { statusCode: 400, message: 'Only the documented demo cards are accepted' }],
            [{ expiration: '01/20' }, { statusCode: 400, message: 'The test card has expired' }],
            [{ cvv: '12' }, { statusCode: 400, message: 'Use a 3 or 4 digit demo CVV' }],
            [{ holder: ' ' }, { statusCode: 400, message: 'Enter a demo cardholder name' }],
            [{ number: '4000000000000002' }, { statusCode: 402 }]
        ]) {
            await assert.rejects(place(114, { method: 'mock_card', card: { ...card, ...override } }), failure);
        }
        assert.deepEqual(await state(114), { stock: 10, items: 0, movements: 0, updates: 0 });
        assert.deepEqual(await query('SELECT (SELECT COUNT(*) FROM orders) orders, (SELECT COUNT(*) FROM payments) payments, (SELECT COUNT(*) FROM checkout_requests) receipts'), before);
    });

    await suite.test('creates an unpaid COD record without card fields', async () => {
        const result = await place(112, cod);
        assert.equal(result.status, 'pending');
        assert.equal(result.payment.method, 'cod');
        assert.equal(result.payment.status, 'unpaid');
        assert.equal((await stored(result.orderId))[0].status, 'unpaid');
        assert.deepEqual(await state(112), { stock: 9, items: 1, movements: 1, updates: 1 });
    });

    await suite.test('a failure after the payment insert rolls back payment, order, stock, movement, outbox and receipt', async () => {
        const original = payments.createCheckoutPayment;
        let insertedOrder;
        payments.createCheckoutPayment = async (connection, order, payment) => {
            await original(connection, order, payment);
            insertedOrder = order.orderId;
            throw new Error('Payment test abort after write');
        };
        const key = randomUUID();
        try {
            await assert.rejects(place(113, online, key), /Payment test abort/);
        } finally {
            payments.createCheckoutPayment = original;
        }
        assert.ok(insertedOrder);
        assert.deepEqual(await stored(insertedOrder), []);
        assert.deepEqual(await query('SELECT id FROM orders WHERE id=?', [insertedOrder]), []);
        assert.deepEqual(await query('SELECT order_id FROM checkout_requests WHERE request_key=?', [key]), []);
        assert.deepEqual(await state(113), { stock: 10, items: 0, movements: 0, updates: 0 });
    });

    await suite.test('competing distinct payments for one stock unit leave one order and payment', async () => {
        const results = await Promise.allSettled([place(115, online), place(115, cod)]);
        assert.equal(results.filter((result) => result.status === 'fulfilled').length, 1);
        assert.equal(results.find((result) => result.status === 'rejected').reason.statusCode, 409);
        const winner = results.find((result) => result.status === 'fulfilled').value;
        assert.equal((await stored(winner.orderId)).length, 1);
        assert.deepEqual(await state(115), { stock: 0, items: 1, movements: 1, updates: 1 });
    });

    await suite.test('preserves multiple historical payment attempts in the additive schema', async () => {
        const history = await query('SELECT provider, status, checkout_order_id FROM payments WHERE order_id=241 ORDER BY id');
        assert.deepEqual(history, [
            { provider: 'paypal', status: 'failed', checkout_order_id: null },
            { provider: 'card', status: 'captured', checkout_order_id: null }
        ]);
        assert.deepEqual(await query('SELECT status FROM orders WHERE id=241'), [{ status: 'paid' }]);
        await assert.rejects(query(
            "INSERT INTO payments (tenant_id, order_id, provider, status, amount, currency, created_at, checkout_order_id) VALUES (1, 241, 'cod', 'unpaid', 8.00, 'SAR', NOW(), 240)"
        ), { code: 'ER_CHECK_CONSTRAINT_VIOLATED' });
    });
});
