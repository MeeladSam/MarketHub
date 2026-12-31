const { createClient } = require('redis');

function createRedisClient(
    url = process.env.REDIS_URL || 'redis://127.0.0.1:6379',
    { allowReconnect = false } = {}
) {
    let established = false;
    const client = createClient({
        url,
        socket: {
            connectTimeout: 5000,
            reconnectStrategy: allowReconnect
                ? (attempt) => (established || attempt < 5) ? Math.min(100 * 2 ** Math.min(attempt, 5), 2000) : false
                : false
        },
        disableOfflineQueue: true
    });

    // C02: preserve finite initial startup failure, but recover an established client.
    client.on('ready', () => { established = true; });
    client.on('error', () => {
        console.error('Redis client error');
    });

    return client;
}

module.exports = {
    createRedisClient
};
