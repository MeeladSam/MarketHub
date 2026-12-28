const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { mutateStock } = require('../../../src/features/inventory/stock-mutation');
const {
    rows, startGate, measurements, instrumentCheckout, waitFor, checkoutData, createProduct,
    acceptQuote, primaryScope, otherScope
} = require('./support');

const workers = 8;
const trialsPerWorkload = 3;
const initialStock = 100;
const requestCount = 128;
const waitingOnProduct = `SELECT w.REQUESTING_THREAD_ID AS waitingThread, d.INDEX_NAME AS lockedIndex,
    d.LOCK_MODE AS lockMode FROM performance_schema.data_lock_waits w
    JOIN performance_schema.threads blocker ON blocker.THREAD_ID = w.BLOCKING_THREAD_ID
    JOIN performance_schema.data_locks d ON d.ENGINE = w.ENGINE AND d.ENGINE_LOCK_ID = w.REQUESTING_ENGINE_LOCK_ID
    WHERE blocker.PROCESSLIST_ID = ? AND d.OBJECT_SCHEMA = DATABASE() AND d.OBJECT_NAME = 'products'`;

const placeholders = (values) => values.map(() => '?').join(', ');
const same = (left, right) => String(left) === String(right);
const cents = (value) => Math.round(Number(value) * 100);

async function runRequests(checkout, requests, beforeCompletion) {
    const gate = startGate();
    const outcomes = [];
    let next = 0;
    const jobs = Array.from({ length: workers }, async (_, worker) => {
        await gate.ready;
        while (next < requests.length) {
            const requestIndex = next++;
            const { data, key } = requests[requestIndex];
            const started = performance.now();
            try {
                const result = await checkout.placeOrder(data, key);
                outcomes.push({ worker, requestIndex, orderId: result.orderId, durationMs: performance.now() - started });
            } catch (error) {
                outcomes.push({ worker, requestIndex, status: error.statusCode, errorCode: error.code || error.name,
                    durationMs: performance.now() - started });
            }
        }
    });
    const start = performance.now();
    gate.release();
    try {
        if (beforeCompletion) await beforeCompletion();
    } finally {
        await Promise.all(jobs);
    }
    return { outcomes, elapsed: performance.now() - start };
}

async function readCommitted(pool, scenario, products, requests) {
    const productIds = products.map(({ id }) => id);
    const keys = [...new Set(requests.map(({ key }) => key))];
    const productList = placeholders(productIds);
    return {
        orders: await rows(pool,
            `SELECT id, tenant_id, store_id, customer_id, currency, status, total, item_count
             FROM orders WHERE shipping_city = ? ORDER BY id`, [scenario]),
        payments: await rows(pool,
            `SELECT p.order_id, p.checkout_order_id, p.tenant_id, p.provider, p.status, p.amount, p.currency, p.provider_ref
             FROM payments p JOIN orders o ON p.order_id = o.id WHERE o.shipping_city = ?`, [scenario]),
        items: await rows(pool,
            `SELECT order_id, tenant_id, product_id, quantity, unit_price, line_total FROM order_items
             WHERE product_id IN (${productList})`, productIds),
        products: await rows(pool,
            `SELECT id, stock_qty FROM products WHERE id IN (${productList})`, productIds),
        movements: await rows(pool,
            `SELECT id, product_id, tenant_id, store_id, quantity_change, quantity_before, quantity_after, reason
             FROM inventory_movements WHERE product_id IN (${productList}) ORDER BY id`, productIds),
        outbox: await rows(pool,
            `SELECT product_id, COUNT(*) AS count FROM product_sync_outbox
             WHERE product_id IN (${productList}) AND operation = 'UPDATE' GROUP BY product_id`, productIds),
        receipts: await rows(pool,
            `SELECT tenant_id, store_id, customer_id, order_id, request_key, response_json FROM checkout_requests
             WHERE request_key IN (${placeholders(keys)})`, keys)
    };
}

function verifyOrders(committed, requests, outcomes) {
    const successes = outcomes.filter(({ orderId }) => orderId !== undefined);
    const uniqueOrders = new Map(successes.map((outcome) => [String(outcome.orderId), requests[outcome.requestIndex]]));
    assert.equal(committed.orders.length, uniqueOrders.size, 'Unreported or partially committed order');
    assert.equal(committed.payments.length, uniqueOrders.size);
    assert.equal(committed.receipts.length, uniqueOrders.size, 'Rejected checkouts must not leave claimed receipts');
    assert.equal(committed.items.length, Array.from(uniqueOrders.values()).reduce((sum, { data }) => sum + data.items.length, 0));

    for (const order of committed.orders) {
        const request = uniqueOrders.get(String(order.id));
        assert.ok(request, 'Order must belong to a reported successful request');
        assert.deepEqual([order.tenant_id, order.store_id, order.customer_id],
            [request.data.tenantId, request.data.storeId, request.data.customerId]);
        assert.equal(order.status, 'pending');
        assert.equal(order.item_count, request.data.items.length);
        const items = committed.items.filter(({ order_id }) => same(order_id, order.id));
        assert.equal(items.length, request.data.items.length);
        assert.equal(new Set(items.map(({ product_id }) => String(product_id))).size, items.length);
        for (const item of items) {
            assert.equal(item.tenant_id, request.data.tenantId);
            assert.ok(request.data.items.some((accepted) => same(item.product_id, accepted.productId) && item.quantity === accepted.quantity));
            assert.equal(cents(item.line_total), cents(item.unit_price) * item.quantity);
        }
        assert.equal(cents(order.total), items.reduce((sum, item) => sum + cents(item.line_total), 0));
        const receipt = committed.receipts.find(({ order_id }) => same(order_id, order.id));
        assert.ok(receipt);
        assert.equal(receipt.request_key, request.key);
        assert.deepEqual([receipt.tenant_id, receipt.store_id, receipt.customer_id],
            [order.tenant_id, order.store_id, order.customer_id]);
        const response = typeof receipt.response_json === 'string' ? JSON.parse(receipt.response_json) : receipt.response_json;
        assert.equal(Number(response.orderId), Number(order.id));
        const payment = committed.payments.find(({ order_id }) => same(order_id, order.id));
        assert.ok(payment);
        assert.equal(String(payment.checkout_order_id), String(order.id));
        assert.equal(payment.tenant_id, order.tenant_id);
        assert.equal(payment.provider, 'cod');
        assert.equal(payment.status, 'unpaid');
        assert.equal(payment.amount, order.total);
        assert.equal(payment.currency, order.currency);
        assert.equal(payment.provider_ref, null);
    }
    return { successes: successes.length, orders: uniqueOrders.size };
}

function verifyStock(committed, products, requests, adjustment) {
    return products.map((product) => {
        const quantityUsed = committed.items.filter(({ product_id }) => same(product_id, product.id))
            .reduce((total, { quantity }) => total + quantity, 0);
        const movements = committed.movements.filter(({ product_id }) => same(product_id, product.id));
        const seenReasons = new Set();
        let stock = product.initial;
        for (const movement of movements) {
            assert.equal(movement.tenant_id, product.scope.tenantId);
            assert.equal(movement.store_id, product.scope.storeId);
            assert.equal(movement.quantity_before, stock, 'Movement chain must reconcile from the initial stock');
            assert.ok(!seenReasons.has(movement.reason), 'Exactly one movement per committed line or authorized adjustment');
            seenReasons.add(movement.reason);
            if (movement.reason === 'Hardening concurrent adjustment') {
                assert.equal(movement.quantity_change, adjustment);
            } else {
                const line = committed.items.find(({ order_id, product_id }) => same(product.id, product_id) && movement.reason === `Checkout order ${order_id}`);
                assert.ok(line, 'Checkout movement must reference a committed item');
                assert.equal(movement.quantity_change, -line.quantity);
                assert.equal(cents(line.unit_price), cents(product.price));
            }
            stock += movement.quantity_change;
            assert.equal(movement.quantity_after, stock);
            assert.ok(stock >= 0, 'Stock must never be negative in the committed movement chain');
        }
        const adjustmentCount = movements.filter(({ reason }) => reason === 'Hardening concurrent adjustment').length;
        const adjustmentExpected = product.adjusted ? 1 : 0;
        assert.equal(adjustmentCount, adjustmentExpected);
        assert.equal(movements.length, committed.items.filter(({ product_id }) => same(product_id, product.id)).length + adjustmentExpected);
        assert.equal(committed.products.find(({ id }) => same(id, product.id)).stock_qty, stock);
        assert.equal(stock, product.initial + adjustment * adjustmentExpected - quantityUsed);
        const outboxUpdates = Number(committed.outbox.find(({ product_id }) => same(product_id, product.id))?.count ?? 0);
        assert.equal(outboxUpdates, movements.length);
        const requestedUnits = requests.reduce((total, { data }) => total + data.items
            .filter(({ productId }) => same(productId, product.id)).reduce((sum, item) => sum + item.quantity, 0), 0);
        return { productId: product.id, tenantId: product.scope.tenantId, storeId: product.scope.storeId,
            initialStock: product.initial, adjustment: adjustment * adjustmentExpected, requestedUnits,
            committedUnits: quantityUsed, finalStock: stock, inventoryMovements: movements.length, outboxUpdates };
    });
}

async function trial(pool, checkout, repository, mode, iteration) {
    const scenario = `MH-${mode}-${iteration}-${randomUUID()}`;
    const multi = mode === 'multi';
    const trialProducts = [{ scope: primaryScope, initial: initialStock, adjusted: multi }];
    if (multi) trialProducts.push({ scope: primaryScope, initial: initialStock }, { scope: otherScope, initial: initialStock });
    for (const [index, product] of trialProducts.entries()) {
        product.price = ['5.25', '7.05', '8.50'][index];
        product.id = await createProduct(pool, product.scope, product.initial, product.price);
    }

    const [first, second, third] = trialProducts;
    const quoted = new Map();
    async function request(scope, items, quote = true, key = randomUUID()) {
        const cacheKey = JSON.stringify([scope, items]);
        if (!quoted.has(cacheKey)) {
            const data = checkoutData(scope, items, scenario);
            quoted.set(cacheKey, quote ? await acceptQuote(checkout, data) : data);
        }
        return { data: quoted.get(cacheKey), key };
    }
    const item = (product, quantity) => ({ productId: product.id, quantity });
    const requests = [];
    if (multi) {
        const replay = await request(primaryScope, [item(first, 1), item(second, 1)]);
        const scopedRepeat = await request(otherScope, [item(third, 1)], true, replay.key);
        // Both scopes may reuse the same key, while the first scope may commit it only once.
        requests.push(replay, scopedRepeat, ...Array.from({ length: workers }, () => replay));
        // A cart with a product from a foreign scope cannot generate a quote.
        requests.push(await request(primaryScope, [item(third, 1)], false));
    }
    for (let index = 0; index < requestCount; index++) {
        const quantity = mode === 'single' ? 1 : 1 + (index % 4);
        if (multi && index % 3 === 0) requests.push(await request(otherScope, [item(third, quantity)]));
        else {
            const items = multi ? [item(second, quantity), item(first, quantity)] : [item(first, quantity)];
            requests.push(await request(primaryScope, items));
        }
    }

    const instrumentation = instrumentCheckout(repository, workers);
    const adjustment = multi ? 5 : 0;
    let adjustmentConnection;
    let adjustmentWait;
    let execution;
    let connectionMetrics;
    try {
        if (multi) {
            adjustmentConnection = await pool.getConnection();
            await adjustmentConnection.beginTransaction();
            await mutateStock(adjustmentConnection, { ...primaryScope, productId: first.id, quantityChange: adjustment,
                reason: 'Hardening concurrent adjustment' });
        }
        execution = await runRequests(checkout, requests, !multi ? undefined : async () => {
            try {
                adjustmentWait = await waitFor(async () => {
                    const pending = await rows(pool, waitingOnProduct, [adjustmentConnection.threadId]);
                    return pending.length && pending;
                });
                await adjustmentConnection.commit();
            } finally {
                await adjustmentConnection.rollback();
            }
        });
    } finally {
        if (adjustmentConnection) {
            try { await adjustmentConnection.rollback(); } finally { adjustmentConnection.release(); }
        }
        connectionMetrics = instrumentation.finish(requests.length);
    }

    assert.equal(execution.outcomes.length, requests.length);
    assert.equal(connectionMetrics.peakConnections, workers, 'Eight checked-out sessions must overlap');
    const unexpected = execution.outcomes.filter(({ orderId, status }) => orderId === undefined && status !== 409);
    assert.deepEqual(unexpected, [], 'Unexpected database or validation failures in overselling workload');
    const stored = await readCommitted(pool, scenario, trialProducts, requests);
    const orderStats = verifyOrders(stored, requests, execution.outcomes);
    const stock = verifyStock(stored, trialProducts, requests, adjustment);
    if (mode === 'single') {
        assert.equal(orderStats.orders, initialStock);
        assert.equal(stock[0].finalStock, 0);
    }
    if (mode === 'mixed') assert.equal(stock[0].finalStock, 0, 'The mixed schedule includes enough one-unit attempts to exhaust stock');
    if (multi) {
        const replayOrderIds = execution.outcomes.filter(({ requestIndex }) => requestIndex === 0 || (requestIndex >= 2 && requestIndex <= workers + 1))
            .map(({ orderId }) => orderId);
        assert.equal(replayOrderIds.length, workers + 1);
        assert.ok(replayOrderIds[0]);
        assert.ok(replayOrderIds.every((value) => same(value, replayOrderIds[0])));
        const crossScope = execution.outcomes.find(({ requestIndex }) => requestIndex === 1);
        assert.ok(crossScope.orderId && !same(crossScope.orderId, replayOrderIds[0]));
        assert.equal(execution.outcomes.find(({ requestIndex }) => requestIndex === workers + 2).status, 409);
    }

    return { experiment: 'last-100-units', mode, iteration, workers, requestedOperations: requests.length,
        successfulResponses: orderStats.successes, committedOrders: orderStats.orders,
        rejectedOperations: requests.length - orderStats.successes, acceptedReplays: orderStats.successes - orderStats.orders,
        payments: stored.payments.length, receipts: stored.receipts.length, orderItems: stored.items.length,
        stock, ...(adjustmentWait ? { adjustmentWait, adjustmentWaitSql: waitingOnProduct } : {}), ...connectionMetrics,
        ...measurements(execution.outcomes.map(({ durationMs }) => durationMs), execution.elapsed, orderStats.orders) };
}

async function oversell(context, emit) {
    const { pool, checkout, repository } = context;
    for (const mode of ['single', 'mixed', 'multi']) {
        const iterations = mode === 'multi' ? 1 : trialsPerWorkload;
        for (let iteration = 1; iteration <= iterations; iteration++) {
            emit(await trial(pool, checkout, repository, mode, iteration));
        }
    }
}

module.exports = { oversell };
