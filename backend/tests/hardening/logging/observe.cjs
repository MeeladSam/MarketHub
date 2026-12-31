// Loaded only in the guarded test child. Observe the real server and driver lifecycle.
const assert = require('node:assert/strict');
const net = require('node:net');
const http = require('node:http');
const { assertLabEnvironment } = require('../environment/lab-guard');

assert(process.send && process.env.NODE_ENV === 'test');
assertLabEnvironment();
const send = data => process.send(data);
const ports = new Map([
    [Number(process.env.DB_PORT), 'mysql'],
    [Number(new URL(process.env.REDIS_URL).port), 'redis'],
    [Number(new URL(process.env.ELASTICSEARCH_URL).port), 'elastic']
]);
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (...args) {
    this.once('connect', () => {
        const driver = ports.get(this.remotePort);
        if (!driver) return;
        send({ driver, opened: true });
        this.once('close', () => send({ driver, opened: false }));
    });
    return connect.apply(this, args);
};

const listen = http.Server.prototype.listen;
http.Server.prototype.listen = function (...args) {
    this.once('listening', () => send({ port: this.address().port }));
    this.once('close', () => send({ closed: 'http' }));
    return listen.apply(this, args);
};

const pool = require('../../../src/config/database');
const elastic = require('../../../src/config/elasticsearch');
const redis = require('../../../src/config/redis');
const logging = require('../../../src/features/centralized-logging/log.service');

function observeClose(object, method, name) {
    const original = object[method].bind(object);
    object[method] = async (...args) => {
        const result = await original(...args);
        send({ closed: name });
        return result;
    };
}
observeClose(pool, 'end', 'mysql');
observeClose(elastic, 'close', 'elastic');
const create = redis.createRedisClient;
redis.createRedisClient = (...args) => {
    const client = create(...args);
    client.once('end', () => send({ closed: 'redis' }));
    return client;
};

// Fail only the synthetic lookup before it can hit the database. No new route.
const execute = pool.execute.bind(pool);
pool.execute = async (sql, params) => {
    if (sql.includes('FROM mh_accounts WHERE email = ?') &&
        params[0] === process.env.PROBE + '@example.invalid') {
        send({ injected: true });
        throw new Error('test-only-fault-' + process.env.PROBE);
    }
    return execute(sql, params);
};

let pending = 0;
const write = logging.writeLog;
logging.writeLog = log => {
    write(log);
    pending++;
};
const bulk = elastic.bulk.bind(elastic);
elastic.bulk = async (...args) => {
    const result = await bulk(...args);
    pending -= result.items.filter(item => !item.index.error).length;
    send({ acknowledged: result.items.length });
    return result;
};
process.once('SIGTERM', () => send({ pending }));
require('../../../src/server');
