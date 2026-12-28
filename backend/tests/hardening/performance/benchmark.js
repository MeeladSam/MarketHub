const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { performance } = require('node:perf_hooks');
const { openLab } = require('../environment/lab-guard');
const checkout = require('../../../src/features/checkout/checkout.repository');
const merchant = require('../../../src/features/merchant-orders/merchant-orders.repository');
const payments = require('../../../src/features/payments/payment.repository');
const { mutateStock } = require('../../../src/features/inventory/stock-mutation');
const { captureQueries, seed, writer } = require('./workload');

const candidates = [
    ['perf_merchant_recent', 'tenant_id, store_id, created_at, id'],
    ['perf_customer_recent', 'tenant_id, store_id, customer_id, created_at, id'],
    ['perf_merchant_status', 'tenant_id, store_id, status, created_at, id']
];
const counters = ['Handler_read_first', 'Handler_read_key', 'Handler_read_next', 'Handler_read_prev',
    'Handler_read_rnd_next', 'Sort_rows', 'Sort_scan', 'Sort_range', 'Created_tmp_tables', 'Created_tmp_disk_tables'];

function boundedSetting(name, fallback, min, max) {
    const value = Number(process.env[name] ?? fallback);
    assert.ok(Number.isInteger(value) && value >= min && value <= max, `${name} must be an integer from ${min} to ${max}`);
    return value;
}

function summarize(samples) {
    const sorted = [...samples].sort((a, b) => a - b);
    return { median: sorted[Math.ceil(sorted.length / 2) - 1], p95: sorted[Math.ceil(sorted.length * 0.95) - 1], samples };
}

async function sessionCounters(connection) {
    const values = counters.map(() => '?').join(', ');
    const [rows] = await connection.query(`SHOW SESSION STATUS WHERE Variable_name IN (${values})`, counters);
    return Object.fromEntries(rows.map(({ Variable_name, Value }) => [Variable_name, Number(Value)]));
}

async function readIndexSizes(connection) {
    const [[table]] = await connection.query(`SELECT INDEX_LENGTH AS secondaryBytes, DATA_LENGTH AS clusteredBytes
        FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = 'orders'`);
    try {
        const [indexes] = await connection.query(`SELECT index_name AS name, stat_value AS pages,
            stat_value * @@innodb_page_size AS bytes FROM mysql.innodb_index_stats
            WHERE database_name = DATABASE() AND table_name = 'orders' AND stat_name = 'size' ORDER BY index_name`);
        return { ...table, indexes };
    } catch (error) {
        if (!['ER_TABLEACCESS_DENIED_ERROR', 'ER_DBACCESS_DENIED_ERROR'].includes(error.code)) throw error;
        return { ...table, perIndexUnavailable: error.code };
    }
}

async function readPlan(connection, query) {
    const [rows] = await connection.execute(`EXPLAIN FORMAT=JSON ${query.sql}`, query.params);
    const estimated = JSON.parse(rows[0].EXPLAIN);
    if (query.explainOnly) return { estimated, executed: false };
    const [actual] = await connection.execute(`EXPLAIN ANALYZE ${query.sql}`, query.params);
    return { estimated, actual: actual.map(row => row.EXPLAIN).join('\n'), executed: true };
}

async function examinedRows(connection, query) {
    const tag = `/* benchmark:${query.name} */`;
    try {
        await connection.execute(`${tag} ${query.sql}`, query.params);
        const [[statement]] = await connection.execute(`SELECT ROWS_EXAMINED AS rowsExamined
            FROM performance_schema.events_statements_history
            WHERE THREAD_ID = PS_CURRENT_THREAD_ID() AND SQL_TEXT LIKE ? ORDER BY EVENT_ID DESC LIMIT 1`, [`${tag}%`]);
        return statement ? { rowsExamined: Number(statement.rowsExamined) } : { unavailable: 'Statement history was not captured' };
    } catch (error) {
        if (!['ER_TABLEACCESS_DENIED_ERROR', 'ER_DBACCESS_DENIED_ERROR'].includes(error.code)) throw error;
        return { unavailable: error.code };
    }
}

async function sampleQuery(connection, query, expected, repetitions) {
    const { name, sql, params, explainOnly } = query;
    const plan = await readPlan(connection, query);
    if (explainOnly) return { name, sql, params, plan };
    const [warmResult] = await connection.execute(sql, params);
    if (expected.has(name)) assert.deepEqual(warmResult, expected.get(name), `${name} result changed with candidate index`);
    else expected.set(name, warmResult);
    const metricsBefore = await sessionCounters(connection);
    const samples = [];
    for (let run = 0; run < repetitions; run++) {
        const start = performance.now();
        const [rows] = await connection.execute(sql, params);
        samples.push(performance.now() - start);
        assert.deepEqual(rows, warmResult, `${name} result changed across repeated reads`);
    }
    const metricsAfter = await sessionCounters(connection);
    return { name, sql, params, plan, elapsedMs: summarize(samples), resultCount: warmResult.length,
        examined: await examinedRows(connection, query), perQueryHandlerCounters: Object.fromEntries(counters.map(name =>
            [name, (metricsAfter[name] - metricsBefore[name]) / repetitions])) };
}

async function commitCheckout(connection, number) {
    const request = { key: `performance-checkout-${number}`, hash: 'b'.repeat(64) };
    const started = performance.now();
    await connection.beginTransaction();
    try {
        await checkout.claimRequest(connection, writer, request);
        const product = await checkout.lockProduct(connection, writer.tenantId, writer.storeId, writer.productId);
        const price = product.price;
        const id = await checkout.createOrder(connection, { ...writer, orderNumber: `PERF-WRITE-${number}`, currency: 'SAR',
            subtotal: price, total: price, itemCount: 1, shippingCity: 'Nablus', shippingCountry: 'PS' });
        await checkout.createOrderItem(connection, { ...writer, orderId: id, quantity: 1, unitPrice: price, lineTotal: price });
        await mutateStock(connection, { ...writer, quantityChange: -1, reason: 'Performance checkout cost', requireActive: true });
        await payments.createCheckoutPayment(connection, { ...writer, orderId: id, currency: 'SAR', total: price },
            { provider: 'cod', status: 'unpaid' });
        await checkout.completeRequest(connection, writer, request, { orderId: id });
        await connection.commit();
        return { id, elapsedMs: performance.now() - started };
    } catch (error) {
        await connection.rollback();
        throw error;
    }
}

async function sampleWrites(connection, repetitions) {
    const writes = [];
    const updates = [];
    const [before] = await connection.execute('SELECT stock_qty FROM products WHERE id = ?', [writer.productId]);
    for (let index = 0; index < repetitions; index++) {
        writes.push(await commitCheckout(connection, index));
    }
    const ids = writes.map(row => row.id);
    for (const id of ids) {
        const start = performance.now();
        await connection.beginTransaction();
        try {
            assert.equal(await merchant.updateStatus(connection, writer, id, 'pending', 'confirmed'), true);
            await connection.commit();
            updates.push(performance.now() - start);
        } catch (error) {
            await connection.rollback();
            throw error;
        }
    }
    const [[after]] = await connection.execute('SELECT stock_qty FROM products WHERE id = ?', [writer.productId]);
    assert.equal(after.stock_qty, before[0].stock_qty - repetitions);

    await connection.beginTransaction();
    try {
        for (const table of ['checkout_requests', 'payments', 'order_items']) {
            const [deleted] = await connection.query(`DELETE FROM ${table} WHERE order_id IN (?)`, [ids]);
            assert.equal(deleted.affectedRows, repetitions);
        }
        const [deleted] = await connection.query('DELETE FROM orders WHERE id IN (?)', [ids]);
        assert.equal(deleted.affectedRows, repetitions);
        await connection.execute('UPDATE products SET stock_qty = ? WHERE id = ?', [before[0].stock_qty, writer.productId]);
        const [movements] = await connection.execute('DELETE FROM inventory_movements WHERE product_id = ? AND reason = ?',
            [writer.productId, 'Performance checkout cost']);
        assert.equal(movements.affectedRows, repetitions);
        await connection.execute('DELETE FROM product_sync_outbox WHERE product_id = ? AND operation = ?', [writer.productId, 'UPDATE']);
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    }
    return { checkoutTransactionMs: summarize(writes.map(row => row.elapsedMs)), statusUpdateTransactionMs: summarize(updates) };
}

async function main() {
    const size = boundedSetting('MARKETHUB_PERF_ORDERS', 60000, 4000, 600000);
    const repetitions = boundedSetting('MARKETHUB_PERF_REPETITIONS', 9, 3, 60);
    const writeRepetitions = boundedSetting('MARKETHUB_PERF_WRITES', 18, 3, 100);
    const commit = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
    const connection = await openLab();
    try {
        const [[metadata]] = await connection.query(`SELECT VERSION() AS mysqlVersion, DATABASE() AS schemaName,
            @@innodb_buffer_pool_size AS bufferPoolBytes, @@innodb_page_size AS pageBytes,
            @@innodb_flush_log_at_trx_commit AS flushAtCommit, @@sync_binlog AS syncBinlog`);
        await connection.query('SET SESSION information_schema_stats_expiry = 0');
        await connection.query("SET SESSION time_zone = '+00:00'");
        const data = await seed(connection, size);
        const queries = await captureQueries(data, size);
        const [counts] = await connection.query(`SELECT tenant_id, store_id, COUNT(*) AS orders,
            SUM(status = 'delivered') AS delivered FROM orders GROUP BY tenant_id, store_id ORDER BY store_id`);
        assert.equal(counts.reduce((sum, row) => sum + Number(row.orders), 0), size);
        const expected = new Map();
        const configurations = [];
        for (const [name, definition] of [['baseline', null], ...candidates, ['baseline-repeat', null]]) {
            const start = performance.now();
            if (definition) await connection.query(`ALTER TABLE orders ADD INDEX ${name} (${definition})`);
            const addIndexMs = definition ? performance.now() - start : null;
            try {
                const [analysis] = await connection.query('ANALYZE TABLE orders');
                assert.equal(analysis.find(row => row.Msg_type === 'status')?.Msg_text, 'OK', 'Order index statistics refresh failed');
                const indexSizes = await readIndexSizes(connection);
                const reads = [];
                for (const query of queries) reads.push(await sampleQuery(connection, query, expected, repetitions));
                const writes = await sampleWrites(connection, writeRepetitions);
                configurations.push({ name, definition, addIndexMs, indexSizes, reads, writes });
            } finally {
                if (definition) await connection.query(`ALTER TABLE orders DROP INDEX ${name}`);
            }
        }
        console.log(JSON.stringify({ commit, nodeVersion: process.version, metadata, size, counts,
            repetitions, writeRepetitions, configurations }, null, 2));
    } finally {
        await connection.end();
    }
}

main().catch(error => {
    console.error(error);
    process.exitCode = 1;
});
