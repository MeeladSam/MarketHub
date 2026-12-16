const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');
const path = require('node:path');
const { openLab, assertLabRedis } = require('../environment/lab-guard');

const repo = path.resolve(__dirname, '../../../..');
const children = [];
async function shutdown() {
    await Promise.all(children.map(async child => {
        if (child.exitCode !== null || child.signalCode !== null) return;
        const ended = once(child, 'exit');
        child.kill();
        await ended;
    }));
}
function start(cwd, args, env) {
    const child = spawn(process.execPath, args, { cwd, env, stdio: 'inherit', windowsHide: true });
    children.push(child);
    return child;
}
async function ready(child, url) {
    for (let tries = 0; tries < 80; tries++) {
        if (child.exitCode !== null || child.signalCode !== null) throw new Error('Child exited during startup');
        if (await fetch(url, { signal: AbortSignal.timeout(700) }).then(r => r.ok, () => false)) return;
        await delay(250);
    }
    throw new Error('Loopback startup timed out');
}
async function main() {
    const [apiPort = '15400', webPort = '15401'] = process.argv.slice(2);
    for (const port of [apiPort, webPort]) {
        if (!/^\d{4,5}$/.test(port) || +port > 65535 || port === apiPort && apiPort === webPort) throw new Error('Use distinct unused lab ports');
    }
    await assertLabRedis();
    const database = await openLab();
    await database.end();
    const api = 'http://127.0.0.1:' + apiPort;
    const web = 'http://127.0.0.1:' + webPort;
    const env = {
        ...process.env, NODE_ENV: 'test', BIND_HOST: '127.0.0.1', PORT: apiPort,
        FRONTEND_ORIGIN: web, REDIS_URL: process.env.MARKETHUB_TEST_REDIS_URL,
        CHECKOUT_IDEMPOTENCY_ENABLED: 'true', MARKETHUB_IDENTITY_SCHEMA: 'proposed-v1',
        MARKETHUB_REDIS_PREFIX: 'markethub:demo:' + randomUUID(),
        PARTITIONED_EVENTS_ENABLED: 'true', REPLICA_ENABLED: 'false',
        MONITOR_DB_ENABLED: 'false', MONITOR_REPLICA_ENABLED: 'false',
        MARKETHUB_CUSTOMER_PROVISIONING_STORES: '1:1'
    };
    const backend = start(path.join(repo, 'backend'), ['src/server.js'], env);
    await ready(backend, api + '/api/ready');
    const frontend = start(path.join(repo, 'frontend'), [
        'node_modules/vite/bin/vite.js', '--host', '127.0.0.1', '--port', webPort, '--strictPort'
    ], { ...env, VITE_API_URL: api, VITE_ENABLE_ACCOUNT_MANAGEMENT: 'true' });
    await ready(frontend, web);
    console.log('MarketHub demo ready at ' + web);
    if (process.env.MARKETHUB_STARTUP_CHECK === '1') return;
    await Promise.race(children.map(child => once(child, 'exit')));
}
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => void shutdown());
main().catch(error => { console.error(error.message); process.exitCode = 1; }).finally(shutdown);
