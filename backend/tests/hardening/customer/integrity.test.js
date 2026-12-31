const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openLab, assertLabRedis } = require('../environment/lab-guard');

test('013 enforces links without application validation', async t => {
    await assertLabRedis();
    const db = await openLab();
    t.after(async () => { await db.rollback(); await db.end(); });
    await db.beginTransaction();

    const [[existing]] = await db.query(`SELECT COUNT(*) AS n FROM mh_customer_links l
        JOIN orders o ON o.customer_id=l.customer_id AND o.store_id=l.store_id
        WHERE l.account_id=1 AND o.id=241`);
    assert.equal(existing.n, 1, 'Use the pre-013 historical fixture described in README.md');

    await db.query("INSERT INTO stores VALUES (3,1,'Third','third','SAR',NOW())");
    await db.query('INSERT INTO mh_store_access(store_id) VALUES (3)');
    await db.query("INSERT INTO mh_accounts(id,email,full_name,password_hash) VALUES (2,'demo@example.invalid','Demo','no-login')");
    await db.query("INSERT INTO customers(id,tenant_id,store_id,email,first_name,last_name,country_code,created_at) VALUES(3,1,3,'demo@example.invalid','Demo','Buyer','PS',NOW())");
    await db.query('INSERT INTO mh_customer_links VALUES (2,3,3)');

    async function reject(label, sql, errno, expected) {
        await t.test(label, async () => {
            await assert.rejects(db.query(sql), err => {
                const key = /CONSTRAINT .([a-z0-9_]+). FOREIGN KEY/i.exec(err.sqlMessage)?.[1];
                assert.equal(err.errno, errno);
                assert.ok(key && (!expected || key === expected), key);
                console.log(JSON.stringify({ label, errno, key }));
                return true;
            });
        });
    }
    await reject('same tenant wrong store', 'INSERT INTO mh_customer_links VALUES (2,1,3)', 1452, 'fk_link_store_customer');
    await reject('wrong tenant', 'INSERT INTO mh_customer_links VALUES (2,1,2)', 1452, 'fk_link_store_customer');
    await reject('orphan customer', 'INSERT INTO mh_customer_links VALUES (2,2,999999)', 1452);
    await reject('orphan account', 'INSERT INTO mh_customer_links VALUES (99999,2,2)', 1452);
    await reject('wrong store update', 'UPDATE mh_customer_links SET store_id=1 WHERE account_id=2', 1452, 'fk_link_store_customer');
    await reject('wrong customer update', 'UPDATE mh_customer_links SET customer_id=2 WHERE account_id=2', 1452, 'fk_link_store_customer');
    await reject('wrong customer tenant', 'UPDATE customers SET tenant_id=2 WHERE id=3', 1452, 'fk_customer_store_tenant');
    await reject('wrong tenant insert', "INSERT INTO customers(id,tenant_id,store_id,email,first_name,last_name,country_code,created_at) VALUES(4,2,3,'bad@example.invalid','Test','Only','PS',NOW())",
        1452, 'fk_customer_store_tenant');
    await reject('move linked customer', 'UPDATE customers SET store_id=1 WHERE id=3', 1451, 'fk_link_store_customer');
    await reject('move parent store', 'UPDATE stores SET tenant_id=2 WHERE id=3', 1451, 'fk_customer_store_tenant');
    const [rows] = await db.query(`SELECT l.account_id,l.store_id,c.id FROM mh_customer_links l
        JOIN customers c ON c.id=l.customer_id AND c.store_id=l.store_id
        JOIN stores s ON s.id=c.store_id AND s.tenant_id=c.tenant_id ORDER BY l.account_id`);
    assert.deepEqual(rows.map(row => Object.values(row)), [[1,1,1],[2,3,3]]);
});