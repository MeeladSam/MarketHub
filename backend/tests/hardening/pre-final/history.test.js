const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { openLab } = require('../environment/lab-guard');

test('F05 reconciliation finds historical drift after the queue is drained', async t => {
    const sql = await openLab();
    t.after(() => sql.end());
    const queries = readFileSync(join(__dirname, 'reconcile-window.sql'), 'utf8')
        .split(';').filter(part => part.trim());
    async function compare(source, target) {
        const [[missing]] = await sql.query(queries[0]);
        const [[extra]] = await sql.query(queries[1]);
        assert.equal(missing.missing_or_different, source);
        assert.equal(extra.target_only, target);
    }

    const [[pending]] = await sql.query('SELECT COUNT(*) AS n FROM events_sync_queue');
    assert.equal(pending.n, 0, 'Use a separate guarded fixture or the drained event test schema');
    await sql.query("SET @start_utc='2026-05-01', @end_utc='2026-05-02'");
    await sql.query(`INSERT INTO events
        (id,tenant_id,store_id,customer_id,session_id,event_type,product_id,order_id,device,country_code,properties,occurred_at)
        VALUES (9001,1,1,2,'ABC','page_view',101,241,'mobile','PS',JSON_OBJECT('n',1),'2026-05-01 00:00:00.001')`);
    await compare(1, 0);
    await sql.query('INSERT INTO events_partitioned SELECT * FROM events WHERE id=9001');
    await sql.query('CALL sync_partitioned_events()');
    await compare(0, 0);
    await sql.query("UPDATE events_partitioned SET session_id='abc' WHERE id=9001");
    await sql.query('CALL sync_partitioned_events()');
    const [[after]] = await sql.query('SELECT COUNT(*) AS n FROM events_sync_queue');
    assert.equal(after.n, 0);
    await compare(1, 0);
    await sql.query("UPDATE events_partitioned SET occurred_at='2026-05-01 00:00:00.002' WHERE id=9001");
    await compare(1, 1);
    await sql.query("UPDATE events_partitioned SET session_id='ABC', occurred_at='2026-05-01 00:00:00.001' WHERE id=9001");
    await compare(0, 0);
});
