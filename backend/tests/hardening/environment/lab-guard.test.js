const assert = require('node:assert/strict');
const { test } = require('node:test');
const { assertLabEnvironment, grantTargets } = require('./lab-guard');

const id = 'e45161b79cd57e3be6a777a62ceb32fa';
const database = 'markethub_test_payment_' + id;
const valid = {
    MARKETHUB_LAB_ID: id,
    MARKETHUB_LAB_SERVER_UUID: '1906d024-be0e-4403-8b19-41801d300349',
    DB_HOST: '127.0.0.1',
    DB_PORT: '23346',
    DB_NAME: database,
    DB_USER: 'mh_test_' + id.slice(0, 15),
    DB_PASSWORD: 'synthetic-unit-test-unused'
};

test('requires the explicit loopback port and the provisioned run identity', () => {
    assert.equal(assertLabEnvironment(valid).connection.database, database);
    for (const overrides of [
        { DB_HOST: 'localhost' }, { DB_HOST: '100.64.4.5' }, { DB_PORT: '3306' }, { DB_PORT: '13306' },
        { DB_PORT: '0' }, { DB_PORT: '' }, { DB_NAME: 'shopdb' }, { DB_NAME: 'shopdb_full' },
        { DB_NAME: 'markethub_test_suffix' }, { DB_USER: 'root' },
        { MARKETHUB_LAB_SERVER_UUID: '' }, { MARKETHUB_LAB_ID: 'tiny' }
    ]) {
        assert.throws(() => assertLabEnvironment({ ...valid, ...overrides }));
    }
});

test('rejects wildcard or foreign data grants and permits named diagnostics', () => {
    const mysqlAccount = " TO 'test_account'@'%'";
    const use = (grants) => grantTargets(grants.map((grant) => grant + mysqlAccount), database);
    assert.ok(use([
        'GRANT USAGE ON *.*',
        `GRANT SELECT, INSERT ON \`${database}\`.\`orders\``,
        `GRANT SELECT ON \`${database.replaceAll('_', '\\_')}\`.*`,
        `GRANT SELECT ON \`${database}\`.\`hardening_lab_marker\``,
        'GRANT SELECT ON `performance_schema`.`metadata_locks`'
    ]));
    for (const grant of [
        'GRANT ALL PRIVILEGES ON *.*', 'GRANT SELECT ON `shopdb`.`orders`',
        `GRANT SELECT ON \`${database}\`.*`,
        `GRANT SELECT, UPDATE ON \`${database.replaceAll('_', '\\_')}\`.*`,
        `GRANT SELECT, UPDATE ON \`${database}\`.\`hardening_lab_marker\``,
        'GRANT UPDATE ON `performance_schema`.`metadata_locks`',
        'GRANT SELECT ON `mysql`.`user`',
        'GRANT SELECT ON `performance_schema`.*'
    ]) assert.equal(use([grant]), false);
    assert.equal(grantTargets(['GRANT USAGE ON *.*' + mysqlAccount + ' WITH GRANT OPTION'], database), false);
});

test('accepts scoped DDL only with an explicitly separate read-only sentinel', () => {
    const lab = assertLabEnvironment({ ...valid, MARKETHUB_LAB_ALLOW_DDL: '1' });
    const account = " TO 'lab_ddl'@'%'";
    const dataGrant = `GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX, REFERENCES, TRIGGER ON \`${database.replaceAll('_', '\\_')}\`.*` + account;
    const markerGrant = `ON \`${lab.guardSchema}\`.\`hardening_lab_marker\`` + account;
    assert.ok(grantTargets([dataGrant, 'GRANT SELECT ' + markerGrant], database, lab));
    assert.equal(grantTargets([dataGrant], database), false);
    assert.equal(grantTargets([dataGrant], database, { allowDdl: true }), false);
    assert.equal(grantTargets([dataGrant, 'GRANT SELECT, UPDATE ' + markerGrant], database, lab), false);
    assert.equal(grantTargets([dataGrant.replace('CREATE,', 'DROP,'), 'GRANT SELECT ' + markerGrant], database, lab), false);
});
