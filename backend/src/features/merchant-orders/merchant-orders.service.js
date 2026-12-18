const repository = require('./merchant-orders.repository');
const payments = require('../payments/payment.repository');
const { runTransaction } = require('../../config/run-transaction');

const managedTransitions = new Map([
    ['pending', 'confirmed'], ['confirmed', 'processing'], ['processing', 'shipped'], ['shipped', 'delivered']
]);
const legacyTransitions = new Map([['paid', 'fulfilled'], ['fulfilled', 'shipped'], ['shipped', 'delivered']]);
const statuses = new Set(['pending', 'confirmed', 'processing', 'paid', 'fulfilled', 'shipped', 'delivered', 'cancelled', 'refunded']);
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

function orderAction(actor, order) {
    const payment = order.payment;
    if (actor.fulfillmentAllowed === false) return null;
    if (payment?.managedCheckout) {
        const validPayment = (payment.method === 'cod' && payment.status === 'unpaid') ||
            (payment.method === 'mock_card' && payment.status === 'paid');
        if (actor.fulfillmentAllowed !== true || !validPayment || payment.amount !== order.total ||
            payment.currency !== order.currency) return null;
        return managedTransitions.get(order.status) ?? null;
    }
    return legacyTransitions.get(order.status) ?? null;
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
    const nextStatus = orderAction(scope, order);
    return {
        ...order,
        nextStatus,
        requiresCashConfirmation: nextStatus === 'delivered' && order.payment?.managedCheckout === true &&
            order.payment.method === 'cod'
    };
}

async function changeStatus(actor, id, { expectedStatus, status, cashCollected = false }) {
    const scope = merchantScope(actor);
    if (!validId(id) || !statuses.has(expectedStatus) || !statuses.has(status) || typeof cashCollected !== 'boolean') {
        throw failure('Invalid order ID, status, or cash confirmation', 400);
    }
    await runTransaction(repository.getConnection, async (connection) => {
        const order = await repository.lockOrder(connection, scope, id);
        if (!order) throw failure('Order not found', 404);
        if (order.status !== expectedStatus) throw failure('Order status changed. Refresh and try again.', 409);

        const payment = await payments.lockCheckoutPayment(connection, scope.tenantId, id);
        if (scope.fulfillmentAllowed === false || (payment && scope.fulfillmentAllowed !== true)) {
            throw failure('Merchant fulfillment permission required', 403);
        }
        const transitions = payment ? managedTransitions : legacyTransitions;
        if (transitions.get(expectedStatus) !== status) throw failure('Invalid fulfillment transition', 409);

        const collectCash = payment?.provider === 'cod' && status === 'delivered';
        if (cashCollected !== collectCash) {
            throw failure(collectCash ? 'Confirm that cash was collected before marking delivered.' :
                'Cash confirmation is only valid for a Cash on Delivery order at delivery.', 409);
        }
        if (payment) {
            const expectedPayment = payment.provider === 'cod' ? 'unpaid' : 'captured';
            if (!['cod', 'card'].includes(payment.provider) || payment.status !== expectedPayment ||
                payment.amount !== order.total || payment.currency !== order.currency) {
                throw failure('Order payment is inconsistent. Refresh before continuing.', 409);
            }
        }
        if (collectCash && !await payments.captureCash(connection, scope.tenantId, id, payment.id)) {
            throw failure('Payment status changed. Refresh and try again.', 409);
        }
        if (!await repository.updateStatus(connection, scope, id, expectedStatus, status)) {
            throw failure('Order status changed. Refresh and try again.', 409);
        }
    });
    // S01: the integrated route independently verifies the read grant.
    if (scope.readAllowed === false) return { id, status };
    return details(scope, id);
}

module.exports = { list, details, changeStatus };
