const { createClient } = require('redis');

function createRedisClient(
    url = process.env.REDIS_URL || 'redis://127.0.0.1:6379',
    { allowReconnect = false } = {}
) {
    const client = createClient({
        url,
        socket: {
            connectTimeout: 5000,
            reconnectStrategy: allowReconnect
                ? (attempt) => attempt < 5 ? Math.min(100 * 2 ** attempt, 2000) : false
                : false
        },
        disableOfflineQueue: true
    });

    client.on('error', () => {
        console.error('Redis client error');
    });

    return client;
}

module.exports = {
    createRedisClient
};
