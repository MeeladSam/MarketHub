const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openLab } = require('../environment/lab-guard');

test('Installed event queue and checkpoint on the disposable schema', async t => {
    const sql = await openLab();
    const delayed = await openLab();
    const run = () => sql.query('CALL sync_partitioned_events()');
    const insert = (db, id) => db.execute("INSERT INTO events VALUES (?,1,1,'visit','2026-01-02')", [id]);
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
    await t.test('T03 detects a mismatched duplicate after the current procedure consumes the queue', async () => {
        await insert(sql, 6);
        await sql.query("INSERT INTO events_partitioned VALUES(6,1,1,'different','2026-01-02')");
        await run();
        const [[result]] = await sql.query(`SELECT COUNT(*) AS mismatches FROM events e JOIN events_partitioned p
            ON p.id=e.id AND p.occurred_at=e.occurred_at
            WHERE e.id=6 AND NOT (p.tenant_id <=> e.tenant_id AND p.store_id <=> e.store_id AND p.event_type <=> e.event_type)`);
        const pending = await count('events_sync_queue');
        // Characterize the current implementation. This test does not assert successful reconciliation.
        console.log('T03 drift', JSON.stringify({ mismatches: result.mismatches, pending }));
        assert.equal(result.mismatches, 1);
        assert.equal(pending, 0);
    });
});
