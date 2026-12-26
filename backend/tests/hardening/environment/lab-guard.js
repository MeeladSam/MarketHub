const assert = require('node:assert/strict');
const mysql = require('mysql2/promise');
const mysqlAuth = require('../../../src/config/mysql-auth');
const { createClient } = require('redis');

const MYSQL_PORTS_TO_REJECT = new Set([3306, 13306, 33060]);
const REDIS_PORTS_TO_REJECT = new Set([6379, 6380]);

function isolatedPort(value, excluded, name) {
    assert.match(value || '', /^\d{4,5}$/, `${name} must be an explicit test port`);
    const port = Number(value);
    assert.ok(port >= 1024 && port <= 65535 && !excluded.has(port), `${name} is not an allowed test port`);
    return port;
}

function assertLabEnvironment(env = process.env) {
    const id = env.MARKETHUB_LAB_ID;
    assert.match(id || '', /^[a-f0-9]{20,32}$/, 'Use the token generated when provisioning the disposable lab');
    assert.equal(env.DB_HOST, '127.0.0.1', 'MySQL endpoint must be literal IPv4 loopback');
    const port = isolatedPort(env.DB_PORT, MYSQL_PORTS_TO_REJECT, 'MySQL port');
    const database = 'markethub_test_payment_' + id;
    const user = 'mh_test_' + id.slice(0, 15);
    assert.ok(env.DB_NAME === database, 'Unexpected test database; the full name must match the lab token');
    assert.ok(env.DB_USER === user, 'Unexpected test account; the name must match the lab token');
    assert.ok(typeof env.DB_PASSWORD === 'string' && env.DB_PASSWORD.length >= 20, 'Use a dedicated generated test password');
    const uuid = env.MARKETHUB_LAB_SERVER_UUID;
    assert.match(uuid || '', /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i,
        'Use the server UUID read from the isolated instance during bootstrap');
    const allowDdl = env.MARKETHUB_LAB_ALLOW_DDL === '1';
    const guardSchema = allowDdl ? 'markethub_guard_' + id : database;
    return { id, uuid: uuid.toLowerCase(), allowDdl, guardSchema, connection: {
        ...mysqlAuth(env),
        host: '127.0.0.1', port, user, database, password: env.DB_PASSWORD, connectTimeout: 3000
    } };
}

function grantTargets(grants, database, { guardSchema = database, allowDdl = false } = {}) {
    const unescape = (name) => name.replaceAll('\\_', '_').replaceAll('\\%', '%');
    const ddlGrants = new Set(['CREATE', 'ALTER', 'INDEX', 'REFERENCES', 'TRIGGER', 'SELECT', 'INSERT', 'UPDATE', 'DELETE']);
    return grants.every((statement) => {
        if (/\bWITH GRANT OPTION\b|\bWITH ADMIN OPTION\b|^GRANT PROXY\b/i.test(statement)) return false;
        if (/^GRANT USAGE ON \*\.\* TO /i.test(statement)) return true;
        if (/^GRANT EXECUTE ON PROCEDURE /i.test(statement)) {
            const routine = statement.match(/^GRANT EXECUTE ON PROCEDURE `([^`]+)`\.`sync_partitioned_events` TO /i);
            return Boolean(routine && unescape(routine[1]) === database);
        }
        const grant = statement.match(/^GRANT\s+(.+?)\s+ON\s+`([^`]+)`\.(\*|`[^`]+`)\s+TO\s+/i);
        if (!grant) return false;
        const [, permissions, schema, target] = grant;
        if (schema === 'performance_schema' || schema === 'mysql') {
            const readableTables = {
                performance_schema: new Set([
                    '`data_locks`', '`data_lock_waits`', '`threads`', '`metadata_locks`',
                    '`events_statements_history`', '`session_status`'
                ]),
                mysql: new Set(['`innodb_index_stats`', '`innodb_table_stats`'])
            };
            return permissions === 'SELECT' && readableTables[schema].has(target);
        }
        const schemaName = unescape(schema);
        if ((schemaName === guardSchema || schemaName === database) && target === '`hardening_lab_marker`') {
            return permissions === 'SELECT';
        }
        if (schemaName !== database) return false;
        const approvedPermissions = () => permissions.replace(/\([^()]*\)/g, '').split(',')
            .every((permission) => ddlGrants.has(permission.trim()));
        if (target !== '*') return approvedPermissions();
        // MySQL grants can treat underscores as wildcards for database-level grants.
        if (schema.replaceAll('\\_', '').includes('_')) return false;
        if (!allowDdl) return permissions === 'SELECT';
        return guardSchema !== database && approvedPermissions();
    });
}

async function openLab(env = process.env) {
    const lab = assertLabEnvironment(env);
    const connection = await mysql.createConnection(lab.connection);
    try {
        const [[server]] = await connection.query(
            'SELECT DATABASE() AS db, CURRENT_USER() AS account, @@server_uuid AS uuid, VERSION() AS version'
        );
        assert.ok(server.db === lab.connection.database, 'Connected schema does not match this test run');
        assert.ok(server.account.split('@')[0] === lab.connection.user, 'Authenticated account is not the isolated test account');
        assert.ok(server.uuid.toLowerCase() === lab.uuid, 'MySQL server UUID differs from the disposable instance');
        const [[marker]] = await connection.execute(`SELECT token FROM \`${lab.guardSchema}\`.hardening_lab_marker WHERE token = ?`, [lab.id]);
        assert.ok(marker?.token === lab.id, 'Disposable schema marker is missing');
        const [privileges] = await connection.query('SHOW GRANTS FOR CURRENT_USER()');
        assert.ok(grantTargets(privileges.map((row) => Object.values(row)[0]), lab.connection.database, lab),
            'Test account has unexpected grants; use only exact-schema grants and allowed metadata reads');
        return connection;
    } catch (error) {
        await connection.end();
        throw error;
    }
}

async function assertLabRedis(env = process.env) {
    const id = assertLabEnvironment(env).id;
    let endpoint;
    try { endpoint = new URL(env.MARKETHUB_TEST_REDIS_URL); } catch {
        throw new Error('Supply the dedicated Redis URL through MARKETHUB_TEST_REDIS_URL');
    }
    assert.ok(endpoint.protocol === 'redis:' && endpoint.hostname === '127.0.0.1'
        && endpoint.pathname === '/13' && !endpoint.search && !endpoint.hash,
    'Redis must use the dedicated IPv4 loopback test endpoint and database 13');
    isolatedPort(endpoint.port, REDIS_PORTS_TO_REJECT, 'Redis port');
    const redis = createClient({ url: endpoint.href, socket: { reconnectStrategy: false, connectTimeout: 3000 } });
    redis.on('error', () => {});
    try {
        await redis.connect();
        const marker = await redis.get('markethub:hardening:' + id + ':guard');
        assert.ok(marker === id, 'Redis marker is missing for this disposable test run');
    } finally {
        if (redis.isOpen) await redis.close();
    }
}

module.exports = { assertLabEnvironment, assertLabRedis, grantTargets, openLab };
