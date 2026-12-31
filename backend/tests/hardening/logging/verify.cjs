// Run with Node 24 on Linux. This test writes only to a dedicated lab cluster.
const assert = require('node:assert/strict');
const net = require('node:net');
const { fork } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { mkdtempSync, rmdirSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { openLab, assertLabRedis } = require('../environment/lab-guard');

const host = '127.0.0.1';
const mode = process.argv[2];
const available = mode === 'available';
const probe = randomUUID();
const check = (condition, label) => assert.ok(condition, label);

async function main() {
    check(process.platform === 'linux' && ['available', 'stalled'].includes(mode), 'Linux and explicit mode required');
    const env = process.env;
    await assertLabRedis();
    const db = await openLab();
    let mysql;
    try {
        [[{ mysql }]] = await db.query('SELECT VERSION() AS mysql');
    } finally { await db.end(); }

    let url;
    let blackhole;
    let accepted = 0;
    if (available) {
        url = env.MARKETHUB_LOG_LAB_URL;
        check(/^http:\/\/127\.0\.0\.1:[1-9]\d{4}$/.test(url), 'lab port required');
        const info = await (await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(5000) })).json();
        check(/^mh-logging-[a-z0-9-]+$/.test(info.cluster_name) &&
            info.cluster_name === env.MARKETHUB_LOG_LAB_NAME && info.version.number === '8.15.0', 'wrong cluster');
    } else {
        // TCP accepts requests but never replies. No real service is interrupted.
        blackhole = net.createServer(socket => {
            accepted++;
            socket.on('error', () => {});
            socket.resume();
        });
        blackhole.listen(0, host);
        await once(blackhole, 'listening');
        url = 'http://' + host + ':' + blackhole.address().port;
    }

    const cwd = mkdtempSync(join(tmpdir(), 'mh-shutdown-'));
    const keys = ['DB_HOST','DB_PORT','DB_USER','DB_PASSWORD','DB_NAME','MARKETHUB_LAB_ID','MARKETHUB_LAB_SERVER_UUID'];
    const child = fork(join(__dirname, 'observe.cjs'), [], {
        cwd, silent: true, execArgv: ['--unhandled-rejections=strict'],
        env: {
            ...Object.fromEntries(keys.map(k => [k, env[k]])),
            PORT: '0', BIND_HOST: host, NODE_ENV: 'test', PROBE: probe,
            JWT_SECRET: randomUUID(), REDIS_URL: env.MARKETHUB_TEST_REDIS_URL,
            MARKETHUB_REDIS_PREFIX: 'markethub:logging:' + probe,
            MARKETHUB_IDENTITY_SCHEMA: 'proposed-v1', CHECKOUT_IDEMPOTENCY_ENABLED: 'true',
            MARKETHUB_ELASTIC_LOGGING: 'true', ELASTICSEARCH_URL: url
        }
    });
    const events = [];
    let output = '';
    child.on('message', event => events.push(event));
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => { output += chunk; });
    const exited = once(child, 'close');
    const watchdog = setTimeout(() => child.kill('SIGKILL'), 60000);
    try {
        const [first] = await Promise.race([once(child, 'message').then(async () => {
            while (!events.some(e => e.port)) await once(child, 'message');
            return [events.find(e => e.port)];
        }), exited.then(() => { throw new Error('startup failed'); })]);
        const api = 'http://' + host + ':' + first.port;
        const start = Date.now();
        const response = await fetch(api + '/api/auth/login?marker=' + probe, {
            method: 'POST', signal: AbortSignal.timeout(5000),
            headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + probe, Cookie: 'probe=' + probe },
            body: JSON.stringify({ email: probe + '@example.invalid', password: probe })
        });
        const body = await response.text();
        const id = response.headers.get('x-request-id');
        const signalled = Date.now();
        check(child.kill('SIGTERM'), 'signal failed');
        const [code, signal] = await exited;
        const shutdownMs = Date.now() - signalled;
        check(response.status === 500 && events.some(e => e.injected), 'controlled 500 missing');
        check(body === '{"message":"Internal server error"}' && /^[a-f0-9-]{36}$/.test(id), 'unexpected response');
        check(![body, JSON.stringify([...response.headers]), output].some(s =>
            s.includes(probe) || /\n\s*at |UnhandledPromiseRejection|test-only-fault/.test(s)), 'unsafe output');
        const closed = events.filter(e => e.closed).map(e => e.closed);
        const sockets = {};
        for (const driver of ['mysql', 'redis', 'elastic']) {
            const connections = events.filter(e => e.driver === driver);
            sockets[driver] = { opened: connections.filter(e => e.opened).length,
                closed: connections.filter(e => !e.opened).length };
        }
        const refused = await fetch(api + '/api/health', { signal: AbortSignal.timeout(1000) })
            .then(() => false, e => e.cause?.code === 'ECONNREFUSED');
        const result = { mode, mysql, node: process.version, status: response.status, id, body: JSON.parse(body),
            pendingAtSignal: events.find(e => 'pending' in e)?.pending,
            remaining: Number(output.match(/Remaining logs: (\d+)/)?.[1]), code, signal, shutdownMs,
            closed, sockets, refused, accepted, acknowledged: events.filter(e => e.acknowledged).length };
        if (available) {
            const date = new Date(start).toISOString().slice(0,10).replaceAll('-', '.');
            const doc = await (await fetch(url + '/markethub-logs-' + date + '/_doc/' + id,
                { redirect: 'error', signal: AbortSignal.timeout(5000) })).json();
            const log = doc._source;
            check(doc.found && doc._id === id && log.request_id === id, 'request correlation');
            const timestamp = Date.parse(log['@timestamp']);
            check(timestamp >= start && timestamp <= signalled + 100 &&
                Number.isFinite(log.response_time_ms) && log.response_time_ms >= 0, 'timing');
            check(log.level === 'ERROR' && log.status_code === 500 && log.method === 'POST' &&
                log.service === 'markethub-backend' && ['/login','/api/auth/login'].includes(log.endpoint) &&
                log.message === 'POST ' + log.endpoint + ' completed' &&
                Object.keys(log).length === 9 && !JSON.stringify(log).includes(probe), 'unsafe or unexpected log');
            result.document = log;
        }
        console.log(JSON.stringify(result));
        check(refused && !signal && code === (available ? 0 : 1), 'exit and listener');
        check(result.pendingAtSignal === 1 && result.remaining === (available ? 0 : 1), 'queue accounting');
        check(available ? result.acknowledged === 1 : accepted > 0, 'transport');
        for (const [driver, counts] of Object.entries(sockets)) {
            check(closed.includes(driver) && counts.opened > 0 && counts.opened === counts.closed, driver + ' closure');
        }
        check(closed.includes('http') && shutdownMs <= 17000, 'HTTP closure and 15 s drain plus 2 s teardown');
    } finally {
        clearTimeout(watchdog);
        if (child.exitCode === null && !child.signalCode) child.kill('SIGKILL');
        blackhole?.close();
        rmdirSync(cwd);
    }
}
main().catch(err => {
    console.error(err instanceof assert.AssertionError ? err.message : err.code || err.name);
    process.exitCode = 1;
});
