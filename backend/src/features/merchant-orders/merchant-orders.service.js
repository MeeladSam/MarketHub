const repository = require('./merchant-orders.repository');

const statuses = new Set(['pending', 'paid', 'fulfilled', 'shipped', 'delivered', 'cancelled', 'refunded']);
const nextStatus = new Map([['paid', 'fulfilled'], ['fulfilled', 'shipped'], ['shipped', 'delivered']]);
const validId = (value) => Number.isSafeInteger(value) && value > 0;

function failure(message, statusCode) {
    return Object.assign(new Error(message), { statusCode });
}

function merchantScope(actor) {
    if (!actor) throw failure('Merchant authentication required', 401);
    if (actor.role !== 'merchant' || !validId(actor.tenantId) || !validId(actor.storeId)) {
        throw failure('Merchant store access required', 403);
    }
    return actor;
}

async function list(actor, query) {
    const scope = merchantScope(actor);
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 20);
    const { status } = query;
    const offset = (page - 1) * limit;
    if (!validId(page) || !validId(limit) || limit > 100 || !Number.isSafeInteger(offset)) {
        throw failure('Invalid order pagination', 400);
    }
    if (status !== undefined && !statuses.has(status)) throw failure('Invalid order status', 400);
    const results = await repository.list(scope, { status, limit, offset });
    return { ...results, page, limit };
}

async function details(actor, id) {
    const scope = merchantScope(actor);
    if (!validId(id)) throw failure('Invalid order ID', 400);
    const order = await repository.details(scope, id);
    if (!order) throw failure('Order not found', 404);
    return { ...order, nextStatus: nextStatus.get(order.status) ?? null };
}

async function changeStatus(actor, id, { expectedStatus, status }) {
    const scope = merchantScope(actor);
    if (!validId(id) || !statuses.has(expectedStatus) || !statuses.has(status)) {
        throw failure('Invalid order ID or status', 400);
    }
    if (nextStatus.get(expectedStatus) !== status) throw failure('Invalid fulfillment transition', 409);
    if (!await repository.changeStatus(scope, id, expectedStatus, status)) {
        await details(scope, id);
        throw failure('Order status changed. Refresh and try again.', 409);
    }
    return details(scope, id);
}

module.exports = { list, details, changeStatus };
