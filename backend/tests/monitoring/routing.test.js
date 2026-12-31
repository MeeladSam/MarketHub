const { test } = require('node:test');
const assert = require('node:assert/strict');

// Inject in-process pools before loading the router. No network connections.
test('Replica routing with controlled driver responses', async t => {
    const mysql = require('mysql2/promise');
    const status = {
        Source_Server_Id: 1, Replica_IO_Running: 'Yes', Replica_SQL_Running: 'Yes',
        Last_IO_Errno: 0, Last_SQL_Errno: 0, Seconds_Behind_Source: 0
    };
    const replica = {
        query: async ({ sql }) => sql.includes('SHOW REPLICA')
            ? [[status]] : [[{ serverId: 2, readOnly: 1, superReadOnly: 1 }]],
        execute: async () => [[{ id: 1, title: 'Earlier version' }]]
    };
    const primary = { execute: async () => [[{ id: 1, title: 'Current version' }]] };
    Object.assign(process.env, {
        REPLICA_ENABLED: 'true', REPLICA_HOST: '127.0.0.1', REPLICA_PORT: '24318',
        REPLICA_USER: 'simulated', REPLICA_PASSWORD: require('node:crypto').randomUUID()
    });
    t.mock.method(mysql, 'createPool', options => options.port === 24318 ? replica : primary);
    const { browseProducts } = require('../../src/features/product-browsing/product-browsing.repository');
    const { invalidateReplicaHealth } = require('../../src/config/replica-health');
    let now = Date.now();
    t.mock.method(Date, 'now', () => now);
    async function browse(requireFresh = false) {
        invalidateReplicaHealth();
        now += 2000;
        return browseProducts({ tenantId: 1, storeId: 1, requireFresh });
    }
    await t.test('Healthy browse may be stale, fresh reads always use primary', async () => {
        assert.equal((await browse()).rows[0].title, 'Earlier version');
        assert.equal((await browse(true)).rows[0].title, 'Current version');
    });
    await t.test('Unknown and high lag fall back', async () => {
        for (const lag of [null, 3]) {
            status.Seconds_Behind_Source = lag;
            assert.equal((await browse()).source, 'primary');
        }
        status.Seconds_Behind_Source = 0;
    });
    await t.test('Wrong source identity falls back', async () => {
        status.Source_Server_Id = 4;
        assert.equal((await browse()).source, 'primary');
        status.Source_Server_Id = 1;
    });
    await t.test('Replica connection reset falls back', async () => {
        replica.execute = async () => { throw Object.assign(new Error('Simulated reset'), { code: 'ECONNRESET' }); };
        assert.equal((await browse()).source, 'primary');
    });
    await t.test('Unreachable replica health falls back', async () => {
        replica.query = async () => { throw new Error('Unavailable'); };
        assert.equal((await browse()).source, 'primary');
    });
});
