const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { openLab, assertLabRedis } = require('../environment/lab-guard');

async function openCatalogLab() {
    await assertLabRedis();
    const endpoint = new URL(process.env.ELASTICSEARCH_URL);
    assert.equal(endpoint.hostname, '127.0.0.1');
    assert.equal(endpoint.protocol, 'http:');
    assert.ok(endpoint.port && endpoint.port !== '9200');
    assert.equal(endpoint.href, endpoint.origin + '/');
    const index = process.env.ELASTICSEARCH_PRODUCT_INDEX;
    assert.match(index, /^mh_p2_[a-z0-9_-]+$/);
    const cluster = await (await fetch(endpoint, { redirect: 'error' })).json();
    assert.match(cluster.cluster_name, /^mh-p2-/);
    assert.ok(cluster.cluster_uuid && cluster.cluster_uuid === process.env.MARKETHUB_LAB_ES_UUID);
    return { db: await openLab(), indexUrl: new URL(index, endpoint) };
}

// Deliberately separate from test discovery. Only insert rows into a fresh synthetic lab.
async function seed() {
    const { db, indexUrl } = await openCatalogLab();
    try {
        const check = await fetch(indexUrl, { method: 'HEAD', redirect: 'error' });
        assert.equal(check.status, 404, 'Use a fresh disposable product index');
        const [[counts]] = await db.query(`
            SELECT (SELECT COUNT(*) FROM mh_store_access) enabled,
                   (SELECT COUNT(*) FROM mh_accounts) accounts,
                   (SELECT COUNT(*) FROM products) products`);
        assert.deepEqual(counts, { enabled: 0, accounts: 0, products: 16 });
        await db.beginTransaction();
        try {
            await db.query('INSERT INTO mh_store_access (store_id) VALUES (1),(2)');
            await db.query("INSERT INTO stores VALUES (3,1,'Closed','closed','SAR',NOW())");
            await db.query('INSERT INTO mh_store_access (store_id,is_active) VALUES (3,0)');
            await db.query(`INSERT INTO products
                (id,tenant_id,store_id,sku,title,category,price,stock_qty,is_active,created_at) VALUES
                (401,1,3,'CLOSED','Closed item','test',5,4,1,NOW()),
                (402,1,1,'ARCHIVED','Archived item','test',5,4,0,NOW()),
                (403,1,1,'SOLD','Sold out','test',5,0,1,NOW()),
                (404,1,1,'BLUE','Blue Notebook','Books',11,8,1,NOW()),
                (9007199254740993,1,1,'LARGE','Exact Identifier','Books',5,9,1,NOW())`);
            await db.commit();
        } catch (err) {
            await db.rollback();
            throw err;
        }
        execFileSync(process.execPath, [require.resolve('../../../scripts/sync-products.js')], { stdio: 'inherit' });
    } finally {
        await db.end();
    }
}

if (require.main === module) {
    seed().catch(err => {
        console.error('Catalog fixture refused or failed. Check fresh lab prerequisites.', err.code || err.name);
        process.exitCode = 1;
    });
}

module.exports = { openCatalogLab };
