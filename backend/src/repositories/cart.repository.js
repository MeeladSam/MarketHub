const { randomUUID } = require('node:crypto');
const {
    MAX_QUANTITY,
    MAX_CART_LINES,
    validateId
} = require('../utils/cart.validation');

const DEFAULT_TTL = 7 * 24 * 60 * 60;
const REVISION_FIELD = '@revision';

const ADD_ITEM_SCRIPT = `
    local signature = ARGV[1] .. ':' .. ARGV[2]
    if KEYS[2] then
        local previous = redis.call('GET', KEYS[2])
        if previous then
            if previous ~= signature then return -2 end
            return 1
        end
    end
    local current = tonumber(
        redis.call('HGET', KEYS[1], ARGV[1]) or '0'
    )

    if redis.call('HEXISTS', KEYS[1], ARGV[1]) == 0 then
        local lines = redis.call('HLEN', KEYS[1]) - redis.call('HEXISTS', KEYS[1], '@revision')
        if lines >= tonumber(ARGV[6]) then return -3 end
    end
    local quantity = current + tonumber(ARGV[2])

    if quantity > tonumber(ARGV[3]) then
        return -1
    end

    redis.call(
        'HSET', KEYS[1], ARGV[1], quantity
    )
    redis.call('HSET', KEYS[1], '@revision', ARGV[5])

    redis.call(
        'EXPIRE', KEYS[1], ARGV[4]
    )

    if KEYS[2] then redis.call('SET', KEYS[2], signature, 'EX', math.min(600, tonumber(ARGV[4]))) end
    return quantity
`;

const UPDATE_ITEM_SCRIPT = `
    if redis.call(
        'HEXISTS', KEYS[1], ARGV[1]
    ) == 0 then
        return 0
    end

    redis.call(
        'HSET', KEYS[1], ARGV[1], ARGV[2]
    )
    redis.call('HSET', KEYS[1], '@revision', ARGV[4])

    redis.call(
        'EXPIRE', KEYS[1], ARGV[3]
    )

    return 1
`;

const REMOVE_ITEM_SCRIPT = `
    local removed = redis.call(
        'HDEL', KEYS[1], ARGV[1]
    )

    if removed == 1 then
        redis.call('HDEL', KEYS[1], '@revision')
        if redis.call('EXISTS', KEYS[1]) == 1 then
            redis.call('HSET', KEYS[1], '@revision', ARGV[3])
            redis.call('EXPIRE', KEYS[1], ARGV[2])
        end
    end

    return removed
`;

const SNAPSHOT_SCRIPT = `
    local revision = redis.call('HGET', KEYS[1], '@revision')
    if not revision and redis.call('EXISTS', KEYS[1]) == 1 then
        redis.call('HSET', KEYS[1], '@revision', ARGV[1])
    end
    return redis.call('HGETALL', KEYS[1])
`;

const CLEANUP_SCRIPT = `
    if redis.call('EXISTS', KEYS[2]) == 1 then
        return 1
    end
    if redis.call('HGET', KEYS[1], '@revision') ~= ARGV[1] then
        return 0
    end
    if redis.call('HLEN', KEYS[1]) ~= (#ARGV - 2) / 2 + 1 then
        return 0
    end
    for i = 3, #ARGV, 2 do
        if redis.call('HGET', KEYS[1], ARGV[i]) ~= ARGV[i+1] then
            return 0
        end
    end
    redis.call('SET', KEYS[2], '1', 'EX', ARGV[2])
    redis.call('DEL', KEYS[1])
    return 1
`;

function createCartRepository(
    redisClient,
    {
        ttl = DEFAULT_TTL,
        prefix = 'markethub:cart'
    } = {}
) {
    if (!Number.isSafeInteger(ttl) || ttl < 1) {
        throw new Error('Invalid cart TTL');
    }

    function getKey(storeId, userId) {
        const store = validateId(storeId, 'store ID');
        const user = validateId(userId, 'user ID');

        return `${prefix}:store:${store}:user:${user}`;
    }

    async function getCart(storeId, userId) {
        const key = getKey(storeId, userId);

        const data = await redisClient.hGetAll(key);

        return Object.entries(data).filter(([field]) => field !== REVISION_FIELD).map(
            ([productId, quantity]) => ({
                productId,
                quantity: Number(quantity)
            })
        );
    }

    async function getSnapshot(accountId, storeId) {
        const pairs = await redisClient.eval(SNAPSHOT_SCRIPT, {
            keys: [getKey(storeId, accountId)], arguments: [randomUUID()]
        });
        let revision = null;
        const items = [];
        for (let i = 0; i < pairs.length; i += 2) {
            if (pairs[i] === REVISION_FIELD) revision = pairs[i + 1];
            else items.push({ productId: pairs[i], quantity: Number(pairs[i + 1]) });
        }
        return { storeId: String(storeId), items, revision };
    }

    async function removePurchasedIfUnchanged({ storeId, accountId, orderId, revision, items }) {
        const key = getKey(storeId, accountId);
        if (!revision || !Array.isArray(items) || !items.length) return false;
        const products = items.map(item => validateId(item.productId, 'product ID'));
        if (new Set(products).size !== products.length) return false;
        const result = await redisClient.eval(CLEANUP_SCRIPT, {
            keys: [key, key + ':ordered:' + validateId(orderId, 'order ID')],
            arguments: [revision, String(ttl), ...items.flatMap((item, index) => [products[index], String(item.quantity)])]
        });
        return result === 1;
    }

    async function addItem(
        storeId,
        userId,
        productId,
        quantity,
        requestKey
    ) {
        const cartKey = getKey(storeId, userId);
        return redisClient.eval(ADD_ITEM_SCRIPT, {
            keys: requestKey ? [cartKey, cartKey + ':add:' + requestKey] : [cartKey],
            arguments: [
                String(productId),
                String(quantity),
                String(MAX_QUANTITY),
                String(ttl),
                randomUUID(),
                String(MAX_CART_LINES)
            ]
        });
    }

    async function updateItem(
        storeId,
        userId,
        productId,
        quantity
    ) {
        return redisClient.eval(UPDATE_ITEM_SCRIPT, {
            keys: [getKey(storeId, userId)],
            arguments: [
                String(productId),
                String(quantity),
                String(ttl),
                randomUUID()
            ]
        });
    }

    async function removeItem(
        storeId,
        userId,
        productId
    ) {
        return redisClient.eval(REMOVE_ITEM_SCRIPT, {
            keys: [getKey(storeId, userId)],
            arguments: [
                String(productId),
                String(ttl),
                randomUUID()
            ]
        });
    }

    async function clearCart(storeId, userId) {
        await redisClient.del(
            getKey(storeId, userId)
        );
    }

    return {
        getKey,
        getCart,
        getSnapshot,
        removePurchasedIfUnchanged,
        addItem,
        updateItem,
        removeItem,
        clearCart
    };
}

module.exports = {
    createCartRepository
};
