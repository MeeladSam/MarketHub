// Use only with fresh, disposable fixtures and the two comparison tables in team/README.md.
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { openLab } = require('../environment/lab-guard');

const tables = ['mh_write_base', 'mh_write_candidate'];
const cols = '(id,tenant_id,store_id,customer_id,order_number,status,channel,currency,subtotal,total,item_count,shipping_country,created_at,updated_at)';
const values = id => [id, 1, 1, 1, 'sample-' + id, 'pending', 'web', 'SAR', 5, 5, 1, 'PS',
    '2026-01-01 00:00:00', '2026-01-01 00:00:00'];
const runs = 4;
const batches = 16;
const rowsPerBatch = 50;
const size = 30000;

async function main() {
    const db = await openLab();
    try {
        for (const table of tables) {
            const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM ' + table);
            assert.equal(n, 0, 'Fresh comparison tables required');
            const [indexes] = await db.query('SHOW INDEX FROM ' + table);
            const candidate = indexes.filter(row => row.Key_name === 'idx_orders_merchant_recent');
            assert.equal(candidate.length, table === tables[0] ? 0 : 4);
            for (let i = 1; i <= size; i += 500) {
                await db.query('INSERT INTO ' + table + cols + ' VALUES ?', [Array.from({ length: 500 }, (_, j) => values(i+j))]);
            }
            await db.query('ANALYZE TABLE ' + table);
            const [[storage]] = await db.execute(`SELECT SUM(stat_value) * @@innodb_page_size AS bytes
                FROM mysql.innodb_index_stats WHERE database_name=DATABASE() AND table_name=?
                AND stat_name='size' AND index_name <> 'PRIMARY'`, [table]);
            console.log(JSON.stringify({ table, size, secondaryBytes: Number(storage.bytes) }));
        }
        for (let trial = 1; trial <= runs; trial++) {
            for (const table of trial % 2 ? tables : [...tables].reverse()) {
                for (const op of ['insert', 'indexedUpdate', 'nonIndexedUpdate', 'delete']) {
                    const samples = [];
                    for (let step = 0; step < batches; step++) {
                        const id = size + 1 + step * rowsPerBatch;
                        const rows = Array.from({ length: rowsPerBatch }, (_, j) => values(id+j));
                        const range = ' WHERE id >= ? AND id < ?';
                        const queries = {
                            insert: 'INSERT INTO ' + table + cols + ' VALUES ?',
                            indexedUpdate: 'UPDATE ' + table + ' SET created_at=created_at + INTERVAL 1 DAY' + range,
                            nonIndexedUpdate: 'UPDATE ' + table + ' SET updated_at=updated_at + INTERVAL 1 DAY' + range,
                            delete: 'DELETE FROM ' + table + range
                        };
                        const start = performance.now();
                        const [result] = await db.query(queries[op], op === 'insert' ? [rows] : [id, id + rowsPerBatch]);
                        samples.push(Number((performance.now() - start).toFixed(4)));
                        assert.equal(result.affectedRows, rowsPerBatch);
                    }
                    console.log(JSON.stringify({ table, trial, op, rowsPerBatch, batchMs: samples }));
                }
                const [[{ n }]] = await db.query('SELECT COUNT(*) AS n FROM ' + table);
                assert.equal(n, size);
            }
        }
    } finally {
        await db.end();
    }
}

main().catch(error => { console.error(error.code || error.name); process.exitCode = 1; });
