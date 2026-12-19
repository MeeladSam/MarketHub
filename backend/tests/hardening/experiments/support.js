const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { setTimeout: delay } = require('node:timers/promises');

const stockRead = 'SELECT quantity FROM hardening_probe WHERE seed_id = ? AND id = ?';
const stockWrite = 'UPDATE hardening_probe SET quantity = ? WHERE seed_id = ? AND id = ?';

async function rows(connection, sql, parameters = []) {
    return (await connection.execute(sql, parameters))[0];
}

async function seed(pool, source) {
    const id = randomUUID();
    const tuples = source.map(() => '(?, ?, ?, ?)').join(', ');
    const values = source.flatMap(([row, bucket, quantity]) => [id, row, bucket, quantity]);
    await rows(pool, 'INSERT INTO hardening_probe (seed_id, id, bucket, quantity) VALUES ' + tuples, values);
    return id;
}

async function stock(connection, seedId, id, locking = false) {
    const [result] = await rows(connection, locking ? stockRead + ' FOR UPDATE' : stockRead, [seedId, id]);
    assert.ok(result, 'Probe row must exist');
    return result.quantity;
}

async function withConnections(pool, count, work) {
    const connections = [];
    try {
        for (let index = 0; index < count; index++) connections.push(await pool.getConnection());
        assert.equal(new Set(connections.map((connection) => connection.threadId)).size, count);
        return await work(...connections);
    } finally {
        await Promise.all(connections.map(async (connection) => {
            try {
                await connection.rollback();
            } catch {
                connection.destroy();
                return;
            }
            connection.release();
        }));
    }
}

function startGate() {
    let release;
    const ready = new Promise((resolve) => { release = resolve; });
    return { ready, release };
}

function round(value) {
    return Math.round(value * 1000) / 1000;
}

function measurements(durations, elapsed, committed) {
    const sorted = [...durations].sort((a, b) => a - b);
    const percentile = (point) => round(sorted[Math.ceil(sorted.length * point) - 1]);
    return {
        durationMs: round(elapsed),
        committedPerSecond: round(committed * 1000 / elapsed),
        attemptedPerSecond: round(durations.length * 1000 / elapsed),
        latencyMs: sorted.length ? { p50: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99), max: round(sorted.at(-1)) } : null
    };
}

function instrumentCheckout(repository, firstWaveSize = 0) {
    const original = repository.getConnection;
    const active = new Set();
    const connectionIds = new Set();
    const firstWave = startGate();
    let firstWaveTimeout;
    const counts = { attempts: 0, released: 0, destroyed: 0, rolledBack: 0, deadlocks1213: 0, timeouts1205: 0, peakConnections: 0 };

    repository.getConnection = async () => {
        const connection = await original();
        const attempt = ++counts.attempts;
        assert.ok(!active.has(connection.threadId), 'A checked-out connection cannot serve two attempts');
        active.add(connection.threadId);
        connectionIds.add(connection.threadId);
        counts.peakConnections = Math.max(counts.peakConnections, active.size);
        if (firstWaveSize && attempt === 1) firstWaveTimeout = setTimeout(firstWave.release, 3000);
        if (attempt === firstWaveSize) {
            clearTimeout(firstWaveTimeout);
            firstWave.release();
        }
        if (attempt <= firstWaveSize) await firstWave.ready;

        const track = async (operation, argumentsList) => {
            try {
                return await connection[operation](...argumentsList);
            } catch (error) {
                if (error.code === 'ER_LOCK_DEADLOCK') counts.deadlocks1213++;
                if (error.code === 'ER_LOCK_WAIT_TIMEOUT') counts.timeouts1205++;
                throw error;
            }
        };

        return {
            threadId: connection.threadId,
            beginTransaction: (...args) => track('beginTransaction', args),
            execute: (...args) => track('execute', args),
            query: (...args) => track('query', args),
            commit: (...args) => track('commit', args),
            async rollback() {
                await connection.rollback();
                counts.rolledBack++;
            },
            release() {
                assert.ok(active.delete(connection.threadId));
                counts.released++;
                connection.release();
            },
            destroy() {
                assert.ok(active.delete(connection.threadId));
                counts.destroyed++;
                connection.destroy();
            }
        };
    };

    return {
        finish(logicalOperations) {
            repository.getConnection = original;
            assert.equal(active.size, 0, 'Every acquired connection must be released or destroyed');
            assert.equal(counts.released + counts.destroyed, counts.attempts);
            return { ...counts, retries: counts.attempts - logicalOperations, distinctConnections: connectionIds.size };
        }
    };
}

async function waitFor(check, { timeoutMs = 2000, intervalMs = 15 } = {}) {
    const deadline = performance.now() + timeoutMs;
    do {
        const result = await check();
        if (result) return result;
        await delay(intervalMs);
    } while (performance.now() < deadline);
    assert.fail('Expected database state was not observed before the deadline');
}

function checkoutData(scope, items, scenario, payment = { method: 'cod' }) {
    return { ...scope, shippingCity: scenario, shippingCountry: 'PS', items, payment };
}

async function createProduct(pool, { tenantId, storeId }, quantity, price = '5.25') {
    const sku = 'HARD-' + randomUUID().replaceAll('-', '');
    assert.ok(sku.length <= 40, 'Experiment SKU exceeds products.sku VARCHAR(40)');
    const result = await rows(pool,
        `INSERT INTO products (tenant_id, store_id, sku, title, category, price, stock_qty, is_active, created_at)
         VALUES (?, ?, ?, 'Hardening fixture product', 'test', ?, ?, 1, NOW())`,
        [tenantId, storeId, sku, price, quantity]
    );
    assert.ok(Number.isSafeInteger(result.insertId) && result.insertId > 0);
    return result.insertId;
}

async function acceptQuote(checkout, data) {
    const quote = await checkout.getQuote(data, { bindQuote: true });
    return quote.cartFingerprint ? { ...data, acceptedQuote: quote.cartFingerprint } : data;
}

const primaryScope = { tenantId: 1, storeId: 1, customerId: 1 };
const otherScope = { tenantId: 2, storeId: 2, customerId: 2 };

module.exports = {
    rows, seed, stock, stockRead, stockWrite, withConnections, startGate, measurements, round,
    instrumentCheckout, waitFor, checkoutData, createProduct, acceptQuote, primaryScope, otherScope
};
