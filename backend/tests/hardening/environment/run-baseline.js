const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const { openLab, assertLabRedis } = require('./lab-guard');
const { runSqlFile } = require('./sql-files');

const backend = join(__dirname, '../../..');
const integration = join(backend, 'tests/integration');

function runSuite(name) {
    const env = { ...process.env, NODE_ENV: 'test' };
    delete env.NODE_OPTIONS;
    delete env.REDIS_URL;
    const result = spawnSync(process.execPath, ['--test', '--test-timeout=20000', join(integration, name + '.test.js')], {
        env, cwd: backend, stdio: 'inherit'
    });
    if (result.error) throw result.error;
    assert.equal(result.status, 0, 'Failed isolated suite ' + name);
}

async function run() {
    await assertLabRedis();
    const connection = await openLab();
    try {
        const [[state]] = await connection.query(
            'SELECT VERSION() AS version, @@transaction_isolation AS isolation, @@autocommit AS autocommit, ' +
            '(SELECT COUNT(*) FROM checkout_requests) AS receipts, ' +
            '(SELECT COUNT(*) FROM inventory_movements) AS movements, ' +
            '(SELECT COUNT(*) FROM orders) AS orders, ' +
            '(SELECT COUNT(*) FROM payments WHERE order_id = 241 AND checkout_order_id IS NULL) AS legacyPayments, ' +
            '(SELECT COUNT(*) FROM product_sync_outbox) AS pendingOutbox'
        );
        for (const [field, expected] of Object.entries({ receipts: 0, movements: 0, orders: 1, legacyPayments: 2, pendingOutbox: 0 })) {
            assert.equal(state[field], expected, 'Load fresh fixtures for the baseline before running');
        }
        console.log(JSON.stringify({ ...state, node: process.version, redis: 'guarded dedicated Redis DB 13', topLevelSuites: 6 }));
        runSuite('checkout-inventory');
        await runSqlFile(connection, join(integration, 'merchant-orders-fixture.sql'));
        for (const name of ['customer-orders', 'merchant-orders', 'order-integration', 'payment-checkout', 'payment-lifecycle']) {
            runSuite(name);
        }
    } finally {
        await connection.end();
    }
}

run().catch((error) => {
    // Never print connection options, raw driver errors or credential-bearing URLs.
    console.error('Isolated baseline failed:', error.code || error.name);
    if (error.code === 'ERR_ASSERTION') console.error(error.message);
    process.exitCode = 1;
});
