const assert = require('node:assert/strict');
const { join } = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { openLab } = require('./lab-guard');
const { runSqlFile } = require('./sql-files');

const backend = join(__dirname, '../../..');
const migrationDir = join(backend, 'migrations');
const migrationPaths = [
    '001_inventory_movements.sql',
    '002_product_sync_outbox.sql',
    'proposed/003_checkout_requests.sql',
    'proposed/004_payment_management.sql'
];

function evidence(name, value) {
    console.log(JSON.stringify({ name, ...value }));
}

async function legacyPayments(connection) {
    const [rows] = await connection.query(
        'SELECT o.status AS orderStatus, p.id, p.order_id, p.provider, p.status, p.amount, p.currency ' +
        'FROM payments p JOIN orders o ON o.id = p.order_id AND o.tenant_id = p.tenant_id ' +
        'WHERE p.order_id = 241 ORDER BY p.id'
    );
    assert.equal(rows.length, 2);
    return rows;
}

async function applyMigration(connection, path) {
    await runSqlFile(connection, join(migrationDir, path), (timing) => evidence('migration-execution', { path, ...timing }));
}

async function pendingAlterProbe(connection, path) {
    const blocker = await openLab();
    const [[{ id: blockedId }]] = await connection.query('SELECT CONNECTION_ID() AS id');
    let alter;
    try {
        await connection.query('SET SESSION lock_wait_timeout = 5');
        await blocker.beginTransaction();
        await blocker.query('SELECT id FROM orders WHERE id = 241');
        alter = applyMigration(connection, path).then(() => ({ ok: true }), (error) => ({ error }));
        const deadline = Date.now() + 3000;
        let pending;
        while (Date.now() < deadline) {
            const [list] = await blocker.query('SHOW PROCESSLIST');
            pending = list.find(({ Id, State }) => Number(Id) === Number(blockedId) && /metadata lock/i.test(State || ''));
            if (pending) break;
            await sleep(20);
        }
        evidence('orders-alter-metadata-lock', { waiter: blockedId, state: pending?.State ?? 'not observed' });
    } finally {
        try {
            await blocker.rollback();
        } finally {
            await blocker.end();
        }
        if (alter) {
            const result = await alter;
            if (!result.ok) throw result.error;
        }
    }
}

async function verifyDefinitions(connection) {
    const [tables] = await connection.query(
        "SELECT table_name AS name, engine AS engine FROM information_schema.tables WHERE table_schema = DATABASE() " +
        "AND table_name IN ('inventory_movements', 'product_sync_outbox', 'checkout_requests', 'orders', 'payments')"
    );
    assert.equal(tables.length, 5);
    assert.ok(tables.every(({ engine }) => engine === 'InnoDB'), 'All involved tables must use InnoDB');
    const [columns] = await connection.query(
        "SELECT table_name AS name, column_name AS col, column_type AS type, is_nullable AS nullable " +
        "FROM information_schema.columns WHERE table_schema = DATABASE() AND " +
        "((table_name = 'orders' AND column_name = 'status') OR (table_name = 'payments' AND column_name IN ('status', 'checkout_order_id')))"
    );
    assert.match(columns.find(({ name, col }) => name === 'orders' && col === 'status').type, /'confirmed','processing'\)$/);
    assert.match(columns.find(({ name, col }) => name === 'payments' && col === 'status').type, /'unpaid'\)$/);
    assert.deepEqual(columns.find(({ col }) => col === 'checkout_order_id'),
        { name: 'payments', col: 'checkout_order_id', type: 'bigint unsigned', nullable: 'YES' });
    const [indexes] = await connection.query(
        "SELECT table_name AS name, index_name AS idx, non_unique AS duplicates, " +
        "GROUP_CONCAT(column_name ORDER BY seq_in_index) AS columns " +
        "FROM information_schema.statistics WHERE table_schema = DATABASE() " +
        "AND ((table_name = 'inventory_movements' AND index_name IN ('idx_inventory_product', 'idx_inventory_store')) " +
        "OR (table_name = 'checkout_requests' AND index_name = 'PRIMARY') " +
        "OR (table_name = 'payments' AND index_name = 'uq_payments_checkout_order') " +
        "OR (table_name = 'product_sync_outbox' AND index_name = 'idx_sync_pending')) " +
        "GROUP BY table_name, index_name, non_unique ORDER BY table_name, index_name"
    );
    for (const [name, idx, duplicates, indexedColumns] of [
        ['inventory_movements', 'idx_inventory_product', 1, 'product_id,created_at'],
        ['inventory_movements', 'idx_inventory_store', 1, 'tenant_id,store_id'],
        ['checkout_requests', 'PRIMARY', 0, 'tenant_id,store_id,customer_id,request_key'],
        ['payments', 'uq_payments_checkout_order', 0, 'checkout_order_id'],
        ['product_sync_outbox', 'idx_sync_pending', 1, 'status,next_attempt_at,id']
    ]) {
        assert.deepEqual(indexes.find((row) => row.name === name && row.idx === idx),
            { name, idx, duplicates, columns: indexedColumns });
    }
    evidence('migration-definitions', { tables, columns, indexes });
}

async function verifyTransactionalEffects(connection) {
    const { mutateStock } = require('../../../src/features/inventory/stock-mutation');
    const productId = 990001;
    const [[preflight]] = await connection.execute(
        'SELECT (SELECT COUNT(*) FROM products WHERE id = ?) AS products, ' +
        '(SELECT COUNT(*) FROM product_sync_outbox WHERE product_id = ?) AS events, ' +
        '(SELECT stock_qty FROM products WHERE id = 101) AS stock, ' +
        '(SELECT COUNT(*) FROM inventory_movements WHERE product_id = 101) AS movements, ' +
        '(SELECT COUNT(*) FROM product_sync_outbox WHERE product_id = 101) AS updates',
        [productId, productId]
    );
    assert.deepEqual({ products: preflight.products, events: preflight.events }, { products: 0, events: 0 });
    await connection.beginTransaction();
    try {
        await connection.execute(
            "INSERT INTO products (id, tenant_id, store_id, sku, title, category, price, stock_qty, created_at) " +
            "VALUES (?, 1, 1, 'MIGRATION-PROBE', 'Synthetic migration probe', 'test', 4.50, 2, NOW())",
            [productId]
        );
        await connection.execute('UPDATE products SET stock_qty = 1 WHERE id = ?', [productId]);
        await connection.execute('DELETE FROM products WHERE id = ?', [productId]);
        const [events] = await connection.execute(
            'SELECT operation FROM product_sync_outbox WHERE product_id = ? ORDER BY id', [productId]
        );
        assert.deepEqual(events.map(({ operation }) => operation), ['INSERT', 'UPDATE', 'DELETE']);
        const change = await mutateStock(connection, {
            tenantId: 1, storeId: 1, productId: 101, quantityChange: -1, reason: 'lab migration rollback check', requireActive: true
        });
        assert.equal(change.quantityAfter, preflight.stock - 1);
        const [[movement]] = await connection.execute(
            'SELECT quantity_before, quantity_after, quantity_change, movement_type FROM inventory_movements WHERE id = ?',
            [change.movementId]
        );
        assert.deepEqual(movement, {
            quantity_before: preflight.stock, quantity_after: preflight.stock - 1, quantity_change: -1, movement_type: 'OUT'
        });
        await assert.rejects(connection.execute(
            "INSERT INTO inventory_movements (tenant_id, store_id, product_id, movement_type, quantity_change, quantity_before, " +
            "quantity_after, reason) VALUES (1, 1, 29999999, 'OUT', -1, 1, 0, 'lab FK check')"
        ), { code: 'ER_NO_REFERENCED_ROW_2' });
    } finally {
        await connection.rollback();
    }
    const [[after]] = await connection.execute(
        'SELECT (SELECT COUNT(*) FROM products WHERE id = ?) AS products, ' +
        '(SELECT COUNT(*) FROM product_sync_outbox WHERE product_id = ?) AS events, ' +
        '(SELECT stock_qty FROM products WHERE id = 101) AS stock, ' +
        '(SELECT COUNT(*) FROM inventory_movements WHERE product_id = 101) AS movements, ' +
        '(SELECT COUNT(*) FROM product_sync_outbox WHERE product_id = 101) AS updates',
        [productId, productId]
    );
    assert.deepEqual(after, preflight);
    evidence('inventory-and-trigger-rollback', { operations: ['INSERT', 'UPDATE', 'DELETE'], before: preflight, after });
}

async function verifyIdempotencyAndPaymentConstraints(connection) {
    const key = 'migration-check-shared-key';
    const hash = 'a'.repeat(64);
    const insertRequest = 'INSERT INTO checkout_requests ' +
        '(tenant_id, store_id, customer_id, request_key, request_hash, order_id, response_json) VALUES (?, ?, ?, ?, ?, ?, ?)';
    const insertPayment = "INSERT INTO payments (tenant_id, order_id, provider, status, amount, currency, created_at, checkout_order_id) " +
        "VALUES (1, 241, 'cod', 'unpaid', 8.00, 'SAR', NOW(), ?)";
    await connection.beginTransaction();
    try {
        await connection.execute(insertRequest, [1, 1, 1, key, hash, 241, '{"orderId":241}']);
        await connection.execute(insertRequest, [2, 2, 2, key, hash, null, null]);
        await assert.rejects(connection.execute(insertRequest, [1, 1, 1, key, 'b'.repeat(64), null, null]), { code: 'ER_DUP_ENTRY' });
        await assert.rejects(connection.execute(insertRequest, [1, 1, 1, key + '-fk', hash, 990001, null]), { code: 'ER_NO_REFERENCED_ROW_2' });
        const [[receipt]] = await connection.execute(
            'SELECT request_hash, order_id, response_json FROM checkout_requests WHERE tenant_id = 1 AND store_id = 1 AND customer_id = 1 AND request_key = ?',
            [key]
        );
        assert.equal(receipt.request_hash, hash);
        assert.equal(receipt.order_id, 241);
        assert.deepEqual(typeof receipt.response_json === 'string' ? JSON.parse(receipt.response_json) : receipt.response_json, { orderId: 241 });
        await assert.rejects(connection.execute(insertPayment, [240]), { code: 'ER_CHECK_CONSTRAINT_VIOLATED' });
        await connection.execute(insertPayment, [241]);
        await assert.rejects(connection.execute(insertPayment, [241]), { code: 'ER_DUP_ENTRY' });
        const [[row]] = await connection.query(
            'SELECT o.status AS orderStatus, p.status AS paymentStatus FROM orders o JOIN payments p ON p.checkout_order_id = o.id WHERE o.id = 241'
        );
        assert.deepEqual(row, { orderStatus: 'paid', paymentStatus: 'unpaid' });
    } finally {
        await connection.rollback();
    }
    const [[state]] = await connection.execute(
        'SELECT (SELECT COUNT(*) FROM checkout_requests WHERE request_key = ?) AS receipts, ' +
        '(SELECT COUNT(*) FROM payments WHERE checkout_order_id = 241) AS managedPayments', [key]
    );
    assert.deepEqual(state, { receipts: 0, managedPayments: 0 });
    evidence('idempotency-and-payment-constraints', { preserved: state });
}

async function run() {
    const args = process.argv.slice(2);
    assert.ok(args.length === 0 || (args.length === 1 && ['--verify-existing', '--apply-proposals'].includes(args[0])),
        'Use a fresh schema, --apply-proposals after DBA installs 001/002, or --verify-existing after all four');
    const verifyExisting = args.includes('--verify-existing');
    if (!verifyExisting) {
        assert.equal(process.env.MARKETHUB_LAB_ALLOW_DDL, '1', 'Enable DDL only with the separately guarded lab migration account');
    }
    const connection = await openLab();
    try {
        const [[config]] = await connection.query(
            'SELECT VERSION() AS version, @@transaction_isolation AS isolation, @@autocommit AS autocommit, ' +
            '@@innodb_flush_log_at_trx_commit AS redoFlush, @@sync_binlog AS syncBinlog, @@log_bin AS binlog'
        );
        evidence('isolated-mysql', config);
        const before = await legacyPayments(connection);
        if (!verifyExisting) {
            const [tables] = await connection.query(
                "SELECT table_name AS name FROM information_schema.tables WHERE table_schema = DATABASE() AND " +
                "table_name IN ('inventory_movements', 'product_sync_outbox', 'checkout_requests')"
            );
            const alreadyInstalled = args.includes('--apply-proposals');
            assert.deepEqual(tables.map(row => row.name).sort(), alreadyInstalled
                ? ['inventory_movements', 'product_sync_outbox'] : [],
            'Expected the selected legacy schema without the proposed migrations');
            const [columns] = await connection.query(
                "SELECT column_type AS type FROM information_schema.columns WHERE table_schema = DATABASE() AND " +
                "((table_name = 'orders' AND column_name = 'status') OR (table_name = 'payments' AND column_name IN ('status', 'checkout_order_id')))"
            );
            assert.equal(columns.length, 2);
            assert.ok(columns.every(({ type }) => !/confirmed|processing|unpaid/.test(type)),
                'This lab has a partial migration 004');
            for (const path of migrationPaths.slice(alreadyInstalled ? 2 : 0, 3)) await applyMigration(connection, path);
            await pendingAlterProbe(connection, migrationPaths[3]);
        }
        await verifyDefinitions(connection);
        await verifyTransactionalEffects(connection);
        await verifyIdempotencyAndPaymentConstraints(connection);
        const after = await legacyPayments(connection);
        assert.deepEqual(after, before, 'Legacy order and payment values changed after migration');
        evidence('legacy-payment-compatibility', { attempts: after.length, unchanged: true });
    } finally {
        await connection.end();
    }
}

run().catch((error) => {
    console.error('Isolated migration validation failed:', error.code || error.name);
    if (error.code === 'ERR_ASSERTION') console.error(error.message);
    process.exitCode = 1;
});
