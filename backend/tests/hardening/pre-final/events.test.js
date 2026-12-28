const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openLab } = require('../environment/lab-guard');

test('Installed event queue and checkpoint on the disposable schema', async t => {
    const sql = await openLab();
    const delayed = await openLab();
    const run = () => sql.query('CALL sync_partitioned_events()');
    const insert = (db, id) => db.execute("INSERT INTO events (id,tenant_id,store_id,event_type,occurred_at) VALUES (?,1,1,'visit','2026-01-02')", [id]);
    const count = async table => (await sql.query('SELECT COUNT(*) AS n FROM ' + table))[0][0].n;
    const state = async () => (await sql.query('SELECT processed_rows,last_batch_rows FROM events_sync_state'))[0][0];
    t.after(async () => { await delayed.end(); await sql.end(); });
    assert.equal(await count('events'), 0);
    await t.test('Commit-order inversion does not skip a lower ID', async () => {
        await delayed.beginTransaction();
        try {
            await insert(delayed, 1);
            await insert(sql, 2);
            await run();
            assert.equal(await count('events_partitioned'), 1);
            await delayed.commit();
        } finally { await delayed.rollback(); }
        await run();
        assert.equal(await count('events_partitioned'), 2);
        await run();
        assert.deepEqual(await state(), { processed_rows: 2, last_batch_rows: 0 });
    });
    await t.test('Advisory lock defers work and duplicate rows preserve parity', async () => {
        await insert(sql, 3);
        await sql.query('INSERT INTO events_partitioned SELECT * FROM events WHERE id=3');
        await delayed.query("SELECT GET_LOCK('markethub_events_sync',0)");
        try {
            await run();
            assert.equal(await count('events_sync_queue'), 1);
        } finally { await delayed.query("SELECT RELEASE_LOCK('markethub_events_sync')"); }
        await run();
        assert.equal(await count('events_partitioned'), 3);
        assert.equal(await count('events_sync_queue'), 0);
        const [[parity]] = await sql.query(`SELECT COUNT(*) AS n FROM events e JOIN events_partitioned p
            ON p.id=e.id AND p.occurred_at=e.occurred_at
            WHERE e.id=3 AND NOT (p.tenant_id <=> e.tenant_id AND p.store_id <=> e.store_id AND p.event_type <=> e.event_type)`);
        assert.equal(parity.n, 0);
    });
    await t.test('Broken source rolls back copied rows and progress', async () => {
        await insert(sql, 4);
        await insert(sql, 5);
        await sql.query('DELETE FROM events WHERE id=5');
        await assert.rejects(run(), { sqlState: '45000' });
        assert.equal(await count('events_partitioned'), 3);
        assert.equal(await count('events_sync_queue'), 2);
        assert.equal((await state()).processed_rows, 3);
        // Restore the missing fixture atomically and retain its queue entry.
        await sql.beginTransaction();
        try {
            await sql.query('DELETE FROM events_sync_queue WHERE event_id=5');
            await insert(sql, 5);
            await sql.commit();
        } finally { await sql.rollback(); }
        await run();
        assert.equal(await count('events_sync_queue'), 0);
        assert.equal(await count('events_partitioned'), 5);
        assert.equal((await state()).processed_rows, 5);
    });
    await t.test('F05 rejects mismatched payloads and preserves progress', async () => {
        const checkpoint = async () => (await sql.query(
            'SELECT processed_rows,last_batch_rows,CAST(last_success_at AS CHAR) AS last_success FROM events_sync_state WHERE id=1'
        ))[0][0];
        const mutations = [
            ['tenant_id', '2'],
            ['store_id', '2'],
            ['customer_id', '99'],
            ['session_id', "'different-session'"],
            ['event_type', "'different'"],
            ['product_id', '99'],
            ['order_id', '99'],
            ['device', "'mobile'"],
            ['country_code', "'PS'"],
            ['properties', "JSON_OBJECT('changed', true)"]
        ];

        let id = 6;

        for (const [column, value] of mutations) {
            const before = await checkpoint();
            const targetBefore = await count('events_partitioned');

            await insert(sql, id);

            await sql.execute(
                'INSERT INTO events_partitioned SELECT * FROM events WHERE id=?',
                [id]
            );

            await sql.execute(
                `UPDATE events_partitioned SET ${column}=${value} WHERE id=?`,
                [id]
            );

            // Include a valid event in the same batch to verify rollback.
            await insert(sql, id + 1);

            await assert.rejects(run(), { sqlState: '45000' });

            assert.equal(await count('events_sync_queue'), 2);
            assert.equal(await count('events_partitioned'), targetBefore + 1);
            assert.deepEqual(await checkpoint(), before);
            const [pending] = await sql.query('SELECT event_id FROM events_sync_queue ORDER BY event_id');
            assert.deepEqual(pending.map(row => Number(row.event_id)), [id, id + 1]);

            const [[lock]] = await sql.query(
                "SELECT IS_FREE_LOCK('markethub_events_sync') AS free"
            );
            assert.equal(Number(lock.free), 1);

            // Repair the synthetic target row.
            await sql.execute(
                'DELETE FROM events_partitioned WHERE id=?',
                [id]
            );

            await run();

            assert.equal(await count('events_sync_queue'), 0);
            assert.equal(await count('events_partitioned'), targetBefore + 2);
            assert.equal(
                Number((await state()).processed_rows),
                Number(before.processed_rows) + 2
            );

            console.log('F05 PASS:', column, 'rollback and recovery');

            id += 2;
        }
    });
});
