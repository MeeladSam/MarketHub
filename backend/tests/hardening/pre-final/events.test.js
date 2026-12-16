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
});
