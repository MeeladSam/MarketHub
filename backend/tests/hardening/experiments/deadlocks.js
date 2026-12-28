const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { setTimeout: delay } = require('node:timers/promises');
const { runTransaction } = require('../../../src/config/run-transaction');
const {
    rows, seed, stock, stockRead, withConnections, startGate, measurements,
    checkoutData, createProduct, acceptQuote, instrumentCheckout, primaryScope
} = require('./support');

const workers = 8;
const rounds = 12;
const holdMs = 20;
const trials = 3;
const lockSql = stockRead + ' FOR UPDATE';
const effectSql = 'INSERT INTO hardening_effects (seed_id, operation_id) VALUES (?, ?)';
const incrementSql = 'UPDATE hardening_probe SET quantity = quantity + 1 WHERE seed_id = ? AND id IN (?, ?)';

function errorCode(error) {
    return error.errno ?? error.code ?? error.name;
}

async function withoutRetry(getConnection, work) {
    const connection = await getConnection();
    try {
        await connection.beginTransaction();
        await work(connection);
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}

async function operation(connection, seedId, worker, operationId, ascending, retry) {
    const pair = 1 + Math.floor(worker / 2) * 2;
    const lockOrder = ascending || worker % 2 === 0 ? [pair, pair + 1] : [pair + 1, pair];
    let attempts = 0;
    let rollbackCalls = 0;
    const attemptErrors = [];
    const started = performance.now();
    const runner = retry ? runTransaction : withoutRetry;
    const getConnection = async () => {
        attempts++;
        return {
            beginTransaction: () => connection.beginTransaction(),
            commit: () => connection.commit(),
            execute: (sql, parameters) => connection.execute(sql, parameters),
            async rollback() {
                await connection.rollback();
                rollbackCalls++;
            },
            release() {}, // One connection is reserved for each worker during this matrix trial.
            destroy: () => connection.destroy()
        };
    };

    let finalError;
    try {
        await runner(getConnection, async (transaction) => {
            try {
                // This unique write happens before either contended lock. If a failed attempt left it behind,
                // a retry would get a duplicate-key error and the independent SQL validation would fail.
                await rows(transaction, effectSql, [seedId, operationId]);
                await rows(transaction, lockSql, [seedId, lockOrder[0]]);
                await delay(holdMs);
                await rows(transaction, lockSql, [seedId, lockOrder[1]]);
                const changed = await rows(transaction, incrementSql, [seedId, ...lockOrder]);
                assert.equal(changed.affectedRows, 2);
            } catch (error) {
                attemptErrors.push(errorCode(error));
                throw error;
            }
        });
    } catch (error) {
        finalError = errorCode(error);
    }

    return { operationId, sessionId: connection.threadId, worker, lockOrder, attempts, rollbackCalls,
        attemptErrors, finalError, durationMs: performance.now() - started };
}

async function trial(pool, configuration, iteration) {
    const { name, ascending, retry } = configuration;
    const seedId = await seed(pool, Array.from({ length: workers }, (_, index) => [index + 1, 1, 0]));
    return withConnections(pool, workers, async (...connections) => {
        await Promise.all(connections.map((connection) => connection.query('SET SESSION innodb_lock_wait_timeout = 3')));
        const start = performance.now();
        const operations = [];
        for (let round = 0; round < rounds; round++) {
            const gate = startGate();
            const burst = connections.map(async (connection, worker) => {
                await gate.ready;
                return operation(connection, seedId, worker, round * workers + worker + 1, ascending, retry);
            });
            gate.release();
            operations.push(...await Promise.all(burst));
        }
        const elapsed = performance.now() - start;

        const passed = operations.filter((operation) => operation.finalError === undefined);
        const failed = operations.filter((operation) => operation.finalError !== undefined);
        const errorCodes = operations.flatMap(({ attemptErrors }) => attemptErrors);
        const deadlocks1213 = errorCodes.filter((code) => code === 1213).length;
        const lockTimeouts1205 = errorCodes.filter((code) => code === 1205).length;
        const unexpected = failed.filter(({ finalError }) => finalError !== 1213 && finalError !== 1205);
        const databaseAttempts = operations.reduce((sum, operation) => sum + operation.attempts, 0);
        const rollbacks = operations.reduce((sum, operation) => sum + operation.rollbackCalls, 0);
        assert.deepEqual(unexpected, [], 'Unexpected database failure in deadlock matrix');
        assert.equal(rollbacks, databaseAttempts - passed.length, 'Every failed transaction was rolled back before returning or retrying');

        const session = connections[0];
        const ledger = await rows(session, 'SELECT operation_id FROM hardening_effects WHERE seed_id = ? ORDER BY operation_id', [seedId]);
        const counters = await rows(session, 'SELECT id, quantity FROM hardening_probe WHERE seed_id = ? ORDER BY id', [seedId]);
        assert.deepEqual(ledger.map((row) => row.operation_id), passed.map(({ operationId }) => operationId).sort((a, b) => a - b));
        assert.deepEqual(counters, counters.map(({ id }) => ({ id, quantity: passed.filter(({ lockOrder }) => lockOrder.includes(id)).length })));
        if (ascending) {
            assert.equal(deadlocks1213, 0, 'Ascending ordering should prevent this cycle on these row pairs');
            assert.equal(passed.length, workers * rounds);
        }
        return { experiment: 'deadlock-matrix', configuration: name, iteration, seedId, workers, rounds, holdMs,
            sessionIds: connections.map(({ threadId }) => threadId), order: ascending ? 'ascending' : 'opposite', boundedRetry: retry,
            logicalOperations: operations.length, databaseAttempts, commits: passed.length, rejected: failed.length,
            exhaustedRetries: retry ? failed.filter(({ attempts }) => attempts === 3).length : 0,
            deadlocks1213, lockTimeouts1205, retries: databaseAttempts - operations.length, rollbacks, counters,
            operations, ...measurements(operations.map(({ durationMs }) => durationMs), elapsed, passed.length) };
    });
}

async function checkoutWithEngineDeadlock({ pool, checkout, repository, payments }) {
    const seedId = await seed(pool, Array.from({ length: 48 }, (_, index) => [index + 1, 1, 0]));
    const productId = await createProduct(pool, primaryScope, 2);
    const city = 'MH-deadlock-' + randomUUID();
    const key = randomUUID();
    const data = await acceptQuote(checkout, checkoutData(primaryScope, [{ productId, quantity: 1 }], city));
    const afterPayment = startGate();
    const original = payments.createCheckoutPayment;
    const instrument = instrumentCheckout(repository);
    const paymentAttempts = [];
    const sessions = {};

    payments.createCheckoutPayment = async (connection, order, payment) => {
        await original(connection, order, payment);
        paymentAttempts.push(order.orderId);
        if (paymentAttempts.length === 1) {
            sessions.checkout = connection.threadId;
            const lock = rows(connection, lockSql, [seedId, 1]);
            afterPayment.release();
            await lock;
        }
    };

    let outcome;
    let rivalError;
    let metrics;
    try {
        await withConnections(pool, 1, async (rival) => {
            sessions.rival = rival.threadId;
            await rival.query('SET SESSION innodb_lock_wait_timeout = 3');
            await rival.beginTransaction();
            const updated = await rows(rival, 'UPDATE hardening_probe SET quantity = 1 WHERE seed_id = ?', [seedId]);
            assert.equal(updated.affectedRows, 48, 'The rival has more uncommitted writes than the checkout victim');

            const buying = checkout.placeOrder(data, key).then((result) => ({ result }), (error) => ({ error }));
            try {
                const first = await Promise.race([afterPayment.ready.then(() => 'after-payment'), buying.then(() => 'settled')]);
                assert.equal(first, 'after-payment', 'Checkout must reach the after-payment locking hook');
                try {
                    await rows(rival, 'SELECT id FROM products WHERE id = ? FOR UPDATE', [productId]);
                } catch (error) {
                    rivalError = errorCode(error);
                }
            } finally {
                await rival.rollback();
                outcome = await buying;
            }
        });
    } finally {
        payments.createCheckoutPayment = original;
        metrics = instrument.finish(1);
    }

    assert.ifError(outcome.error);
    assert.equal(rivalError, undefined, 'Expected Checkout to be selected as the lighter rollback victim');
    assert.equal(metrics.deadlocks1213, 1);
    assert.equal(metrics.rolledBack, 1);
    assert.equal(metrics.retries, 1);
    assert.equal(paymentAttempts.length, 2);
    assert.notEqual(paymentAttempts[0], paymentAttempts[1]);
    assert.equal(await stock(pool, seedId, 1), 0, 'Rival test transaction was rolled back');

    const [stored] = await rows(pool,
        `SELECT p.stock_qty AS stock,
            (SELECT COUNT(*) FROM orders WHERE shipping_city = ?) AS orders,
            (SELECT COUNT(*) FROM order_items WHERE product_id = ?) AS items,
            (SELECT COUNT(*) FROM inventory_movements WHERE product_id = ?) AS movements,
            (SELECT COUNT(*) FROM product_sync_outbox WHERE product_id = ? AND operation='UPDATE') AS outboxUpdates,
            (SELECT COUNT(*) FROM payments WHERE checkout_order_id IN (?, ?)) AS payments,
            (SELECT COUNT(*) FROM checkout_requests WHERE request_key = ? AND order_id = ?) AS receipts,
            (SELECT COUNT(*) FROM checkout_requests WHERE request_key = ?) AS claimedRows
         FROM products p WHERE p.id = ?`,
        [city, productId, productId, productId, ...paymentAttempts, key, outcome.result.orderId, key, productId]
    );
    const state = Object.fromEntries(Object.entries(stored).map(([name, value]) => [name, Number(value)]));
    assert.deepEqual(state, { stock: 1, orders: 1, items: 1, movements: 1, outboxUpdates: 1, payments: 1, receipts: 1, claimedRows: 1 });
    const replay = await checkout.placeOrder(data, key);
    assert.equal(replay.orderId, outcome.result.orderId);
    assert.equal(sessions.rival === sessions.checkout, false);
    return { experiment: 'real-checkout-deadlock-retry', seedId, productId, sessions, paymentAttempts,
        failedOrderId: paymentAttempts[0], committedOrderId: outcome.result.orderId, replayOrderId: replay.orderId,
        rivalError: rivalError ?? null, state, ...metrics };
}

async function deadlocks(context, emit) {
    for (const configuration of [
        { name: 'A', ascending: false, retry: false }, { name: 'B', ascending: true, retry: false },
        { name: 'C', ascending: false, retry: true }, { name: 'D', ascending: true, retry: true }
    ]) {
        let deadlockCount = 0;
        for (let iteration = 1; iteration <= trials; iteration++) {
            const result = await trial(context.pool, configuration, iteration);
            deadlockCount += result.deadlocks1213;
            emit(result);
        }
        if (!configuration.ascending) assert.ok(deadlockCount > 0, 'Expected at least one real engine deadlock in opposite-order trials');
    }
    emit(await checkoutWithEngineDeadlock(context));
}

module.exports = { deadlocks };
