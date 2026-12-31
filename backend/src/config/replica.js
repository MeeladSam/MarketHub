const mysql = require('mysql2/promise');
const mysqlAuth = require('./mysql-auth');

const enabled = process.env.REPLICA_ENABLED === 'true';

if (enabled && ['REPLICA_HOST', 'REPLICA_PORT', 'REPLICA_USER', 'REPLICA_PASSWORD'].some(key => !process.env[key])) {
    throw new Error('Explicit replica connection required');
}

const replicaPool = enabled
    ? mysql.createPool({
        host: process.env.REPLICA_HOST || '127.0.0.1',
        port: Number(process.env.REPLICA_PORT || 3308),
        user: process.env.REPLICA_USER,
        password: process.env.REPLICA_PASSWORD,
        ...mysqlAuth({ DB_SERVER_PUBLIC_KEY_FILE: process.env.REPLICA_SERVER_PUBLIC_KEY_FILE }),
        database: process.env.DB_NAME,
        waitForConnections: true,
        connectionLimit: 10,
        queueLimit: 100,
        connectTimeout: 2000
    })
    : null;

module.exports = replicaPool;
