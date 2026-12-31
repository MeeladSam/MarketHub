const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { rows, seed, stock, stockRead, stockWrite, withConnections, waitFor, createProduct, primaryScope, round } = require('./support');
const { begin } = require('./isolation');

const waitDiagnosis = `SELECT waiting.PROCESSLIST_ID AS waitingSession, blocking.PROCESSLIST_ID AS blockingSession,
    waits.REQUESTING_ENGINE_TRANSACTION_ID AS waitingTransaction, waits.BLOCKING_ENGINE_TRANSACTION_ID AS blockingTransaction,
    wanted.OBJECT_NAME AS lockedTable, wanted.INDEX_NAME AS lockedIndex, wanted.LOCK_TYPE AS lockType,
    wanted.LOCK_MODE AS waitingMode, wanted.LOCK_STATUS AS waitingStatus, wanted.LOCK_DATA AS lockedData,
    held.LOCK_MODE AS blockingMode, held.LOCK_STATUS AS blockingStatus
    FROM performance_schema.data_lock_waits waits
    JOIN performance_schema.data_locks wanted ON wanted.ENGINE = waits.ENGINE
        AND wanted.ENGINE_LOCK_ID = waits.REQUESTING_ENGINE_LOCK_ID
    JOIN performance_schema.data_locks held ON held.ENGINE = waits.ENGINE
        AND held.ENGINE_LOCK_ID = waits.BLOCKING_ENGINE_LOCK_ID
    JOIN performance_schema.threads waiting ON waiting.THREAD_ID = waits.REQUESTING_THREAD_ID
    JOIN performance_schema.threads blocking ON blocking.THREAD_ID = waits.BLOCKING_THREAD_ID
    WHERE waiting.PROCESSLIST_ID = ? AND blocking.PROCESSLIST_ID = ? AND wanted.OBJECT_SCHEMA = DATABASE()`;

const lockFootprint = `SELECT l.INDEX_NAME AS lockedIndex, l.LOCK_TYPE AS lockType,
    l.LOCK_MODE AS lockMode, l.LOCK_STATUS AS lockStatus, COUNT(*) AS instances
    FROM performance_schema.data_locks l
    JOIN performance_schema.threads t ON t.THREAD_ID = l.THREAD_ID
    WHERE t.PROCESSLIST_ID = ? AND l.OBJECT_SCHEMA = DATABASE() AND l.OBJECT_NAME = 'hardening_probe'
    GROUP BY l.INDEX_NAME, l.LOCK_TYPE, l.LOCK_MODE, l.LOCK_STATUS`;

async function observeWait(observer, waiter, blocker) {
    return waitFor(async () => {
        const waitRows = await rows(observer, waitDiagnosis, [waiter.threadId, blocker.threadId]);
        return waitRows.length && waitRows;
    });
}

async function hotProduct(pool) {
    const id = await createProduct(pool, primaryScope, 100);
    const lockProduct = 'SELECT id, stock_qty FROM products WHERE id = ? AND tenant_id = ? AND store_id = ? FOR UPDATE';
    return withConnections(pool, 3, async (blocker, waiter, observer) => {
        const keys = [id, primaryScope.tenantId, primaryScope.storeId];
        await begin(blocker, 'REPEATABLE READ');
        await rows(blocker, lockProduct, keys);
        await begin(waiter, 'REPEATABLE READ');
        await waiter.query('SET SESSION innodb_lock_wait_timeout = 4');
        const start = performance.now();
        const pending = rows(waiter, lockProduct, keys).then((result) => ({ result }), (error) => ({ error }));
        let waitRows;
        let observedAfterMs;
        let outcome;
        try {
            waitRows = await observeWait(observer, waiter, blocker);
            observedAfterMs = round(performance.now() - start);
        } finally {
            await blocker.commit();
            outcome = await pending;
        }
        const waitedMs = round(performance.now() - start);
        assert.ifError(outcome.error);
        await waiter.commit();
        assert.equal(outcome.result[0].stock_qty, 100);
        assert.ok(waitRows.every((row) => row.lockedTable === 'products' && row.lockedIndex === 'PRIMARY'));
        assert.ok(waitRows.every((row) => row.lockType === 'RECORD' && row.waitingStatus === 'WAITING' && row.blockingStatus === 'GRANTED'));
        assert.ok(waitedMs >= observedAfterMs);
        return { experiment: 'hot-product-row', seedProductId: id, initialQuantity: 100, isolation: 'REPEATABLE READ',
            sessions: { blocking: blocker.threadId, waiting: waiter.threadId, observer: observer.threadId },
            sql: [lockProduct, waitDiagnosis], waitRows, observedAfterMs, waitedMs, finalQuantity: outcome.result[0].stock_qty };
    });
}

async function lockTimeout(pool) {
    const seedId = await seed(pool, [[1, 1, 100], [2, 1, 10]]);
    const lookup = stockRead + ' FOR UPDATE';
    return withConnections(pool, 2, async (blocker, waiter) => {
        const [setting] = await rows(waiter, 'SELECT @@GLOBAL.innodb_rollback_on_timeout AS rollbackOnTimeout');
        const wholeRollback = Number(setting.rollbackOnTimeout) === 1;
        await begin(blocker, 'REPEATABLE READ');
        await stock(blocker, seedId, 1, true);
        await waiter.query('SET SESSION innodb_lock_wait_timeout = 1');
        await begin(waiter, 'REPEATABLE READ');
        await rows(waiter, stockWrite, [9, seedId, 2]);

        const started = performance.now();
        let errorCode;
        try {
            await stock(waiter, seedId, 1, true);
        } catch (error) {
            errorCode = error.errno ?? error.code;
        }
        const durationMs = round(performance.now() - started);
        assert.equal(errorCode, 1205);
        const ownAfterTimeout = await stock(waiter, seedId, 2);
        assert.equal(ownAfterTimeout, wholeRollback ? 10 : 9);
        await waiter.rollback();
        await blocker.commit();
        const final = await stock(pool, seedId, 2);
        assert.equal(final, 10);
        return { experiment: 'lock-timeout-and-explicit-rollback', seedId,
            sessions: { blocking: blocker.threadId, waiting: waiter.threadId },
            sql: [lookup, stockWrite, 'SET SESSION innodb_lock_wait_timeout = 1', 'ROLLBACK'],
            innodbRollbackOnTimeout: wholeRollback, errorCode, durationMs, priorWriteObservedBeforeExplicitRollback: ownAfterTimeout,
            committedQuantityAfterExplicitRollback: final };
    });
}

async function gap(pool, isolation) {
    const seedId = await seed(pool, [[110, 1, 1], [190, 1, 1]]);
    const rangeSql = 'SELECT id FROM hardening_probe FORCE INDEX (PRIMARY) WHERE seed_id = ? AND id BETWEEN 100 AND 199 ORDER BY id FOR UPDATE';
    const insert = 'INSERT INTO hardening_probe (seed_id, id, bucket, quantity) VALUES (?, 150, 1, 1)';
    return withConnections(pool, 3, async (rangeReader, writer, observer) => {
        await begin(rangeReader, isolation);
        const before = await rows(rangeReader, rangeSql, [seedId]);
        assert.deepEqual(before.map(({ id }) => id), [110, 190]);
        await begin(writer, isolation);
        await writer.query('SET SESSION innodb_lock_wait_timeout = 4');
        const pending = rows(writer, insert, [seedId]).then((result) => ({ result }), (error) => ({ error }));
        let waitRows = [];
        let outcome;
        if (isolation === 'REPEATABLE READ') {
            try {
                waitRows = await observeWait(observer, writer, rangeReader);
            } finally {
                await rangeReader.commit();
                outcome = await pending;
            }
            assert.ok(waitRows.some(({ waitingMode }) => waitingMode?.includes('INSERT_INTENTION')));
        } else {
            outcome = await pending;
            assert.ifError(outcome.error);
            await writer.commit();
            const visible = await rows(rangeReader, rangeSql, [seedId]);
            assert.deepEqual(visible.map(({ id }) => id), [110, 150, 190]);
            await rangeReader.commit();
        }
        assert.ifError(outcome.error);
        if (isolation === 'REPEATABLE READ') await writer.commit();
        assert.equal(await stock(pool, seedId, 150), 1);
        return { experiment: 'range-insert-lock', seedId, isolation, waitRows,
            sessions: { rangeReader: rangeReader.threadId, writer: writer.threadId, observer: observer.threadId },
            insertCommittedWhileRangeReaderOpen: isolation === 'READ COMMITTED', committedInsertedId: 150,
            sql: [rangeSql, insert, waitDiagnosis] };
    });
}

async function compareIndexFootprint(pool) {
    const seedId = await seed(pool, Array.from({ length: 64 }, (_, index) => [index + 1, index % 32, 5]));
    const query = (index) => `SELECT id, quantity FROM hardening_probe FORCE INDEX (${index})
        WHERE seed_id = ? AND bucket = 7 ORDER BY id FOR UPDATE`;
    return withConnections(pool, 2, async (subject, observer) => {
        async function observe(index) {
            const sql = query(index);
            const plan = await rows(subject, 'EXPLAIN ' + sql, [seedId]);
            await begin(subject, 'REPEATABLE READ');
            const result = await rows(subject, sql, [seedId]);
            const locks = await rows(observer, lockFootprint, [subject.threadId]);
            await subject.rollback();
            const recordLocks = locks.filter(({ lockType }) => lockType === 'RECORD')
                .reduce((sum, row) => sum + Number(row.instances), 0);
            return { sql, plan, result, recordLocks, locks };
        }

        const baseline = await observe('PRIMARY');
        const indexed = await observe('idx_hardening_bucket');
        assert.deepEqual(baseline.result, [{ id: 8, quantity: 5 }, { id: 40, quantity: 5 }]);
        assert.deepEqual(indexed.result, baseline.result);
        assert.ok(indexed.recordLocks < baseline.recordLocks, 'Narrow index lookup should lock fewer index records in this fixture');
        return { experiment: 'indexed-lock-footprint', seedId, isolation: 'REPEATABLE READ', seedRows: 64,
            sql: [lockFootprint], baseline, indexed };
    });
}

async function statusDiagnostics(connection) {
    const counters = await rows(connection, "SHOW GLOBAL STATUS WHERE Variable_name IN ('Innodb_deadlocks', 'Innodb_row_lock_waits', 'Innodb_row_lock_time')");
    const [settings] = await rows(connection, `SELECT @@performance_schema AS performanceSchema,
        @@innodb_deadlock_detect AS deadlockDetection, @@innodb_flush_log_at_trx_commit AS flushAtCommit,
        @@GLOBAL.sync_binlog AS syncBinlog, @@GLOBAL.log_bin AS binlogEnabled, @@GLOBAL.binlog_format AS binaryLogFormat`);
    let engine;
    try {
        const [status] = await rows(connection, 'SHOW ENGINE INNODB STATUS');
        const section = status.Status.split('LATEST DETECTED DEADLOCK')[1]?.split('TRANSACTIONS')[0];
        // Output only fixture-specific modes/table references. Skip transaction text, names and network addresses.
        const lines = section?.split('\n').filter((line) => /RECORD LOCKS|ROLL BACK TRANSACTION/.test(line)) ?? [];
        engine = { available: true, recentDeadlockLockLines: lines };
    } catch (error) {
        if (!['ER_SPECIFIC_ACCESS_DENIED_ERROR', 'ER_ACCESS_DENIED_ERROR', 'ER_TABLEACCESS_DENIED_ERROR'].includes(error.code)) throw error;
        engine = { available: false, errorCode: error.code };
    }
    return { experiment: 'innodb-diagnostics', sql: ['SHOW GLOBAL STATUS', 'SHOW ENGINE INNODB STATUS'], counters, settings, engine };
}

async function locks({ pool }, emit) {
    emit(await hotProduct(pool));
    emit(await lockTimeout(pool));
    emit(await gap(pool, 'REPEATABLE READ'));
    emit(await gap(pool, 'READ COMMITTED'));
    emit(await compareIndexFootprint(pool));
    emit(await statusDiagnostics(pool));
}

module.exports = { locks };
