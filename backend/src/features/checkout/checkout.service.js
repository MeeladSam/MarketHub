const repository = require('./checkout.repository');
const { mutateStock } = require('../inventory/stock-mutation');
const { getPaymentMethod, preparePayment } = require('../payments/payment.service');
const payments = require('../payments/payment.repository');
const { createHash, randomBytes, randomInt } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

function createError(message, statusCode = 400) {
    const error = new Error(message);
    error.statusCode = statusCode;
    return error;
}

function validId(id) {
    return Number.isSafeInteger(id) && id > 0;
}

function toCents(price) {
    return Math.round(Number(price) * 100);
}

function toMoney(cents) {
    return (cents / 100).toFixed(2);
}

function validateCart(data) {
    if (!data || typeof data !== 'object') {
        throw createError('Invalid checkout data');
    }

    const { tenantId, storeId, customerId, items } = data;

    if (![tenantId, storeId, customerId].every(validId)) {
        throw createError('Invalid customer or store identity');
    }

    if (!Array.isArray(items) || items.length === 0) {
        throw createError('Cart is empty');
    }

    if (items.length > 100) {
        throw createError('Too many cart items');
    }

    const productIds = new Set();

    for (const item of items) {
        if (
            !item ||
            !validId(item.productId) ||
            !validId(item.quantity) ||
            item.quantity > 65535
        ) {
            throw createError('Invalid cart item');
        }

        if (productIds.has(item.productId)) {
            throw createError('Duplicate product');
        }

        productIds.add(item.productId);
    }
}

function validateCheckout(data) {
    validateCart(data);
    validateShipping(data);
}

function validateShipping(data) {
    if (
        typeof data.shippingCity !== 'string' ||
        !data.shippingCity.trim() ||
        data.shippingCity.length > 80
    ) {
        throw createError('Invalid shipping city');
    }

    if (
        typeof data.shippingCountry !== 'string' ||
        !/^[A-Z]{2}$/.test(data.shippingCountry)
    ) {
        throw createError('Invalid shipping country');
    }
}

const LOCK_ERRORS = new Set(['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT']);
const MAX_ATTEMPTS = 3;

function cartFingerprint(items, revision = null) {
    const products = [...items].sort((a, b) => a.productId - b.productId)
        .map(({ productId, quantity }) => [productId, quantity]);
    return createHash('sha256').update(JSON.stringify([products, revision])).digest('hex');
}

function getRequest(data, key, fingerprint) {
    if (process.env.CHECKOUT_IDEMPOTENCY_ENABLED !== 'true') return null;
    if (typeof key !== 'string' || !/^[A-Za-z0-9._~-]{16,128}$/.test(key)) {
        throw createError('A valid Idempotency-Key header is required');
    }

    const payload = [data.shippingCity.trim(), data.shippingCountry, fingerprint];
    const method = getPaymentMethod(data.payment);
    if (method) payload.push(method);
    const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    return { key, hash };
}

async function placeOrder(data, idempotencyKey) {
    validateCheckout(data);
    if (getPaymentMethod(data.payment) && process.env.CHECKOUT_IDEMPOTENCY_ENABLED !== 'true') {
        throw createError('Payment checkout requires idempotency to be enabled', 503);
    }
    const request = getRequest(data, idempotencyKey, cartFingerprint(data.items, data.cartRevision));

    for (let attempt = 1; ; attempt++) {
        const state = { retryable: false };
        try {
            return await placeOrderAttempt(data, request, state);
        } catch (error) {
            if (!state.retryable || attempt === MAX_ATTEMPTS) throw error;
            await delay(10 * 2 ** (attempt - 1) + randomInt(10));
        }
    }
}

async function placeOrderAttempt(data, request, state) {

    const {
        tenantId,
        storeId,
        customerId,
        shippingCity,
        shippingCountry
    } = data;



    // Consistent lock order reduces deadlock risk
    const items = [...data.items].sort(
        (a, b) => a.productId - b.productId
    );

    const connection = await repository.getConnection();
    let connectionHealthy = true;
    let commitStarted = false;
    try {
        await connection.beginTransaction();

        const customer = await repository.getCustomer(
            connection, tenantId, storeId, customerId
        );

        if (!customer) {
            throw createError('Customer not found', 404);
        }

        if (request) {
            const saved = await repository.claimRequest(connection, data, request);
            if (saved.request_hash !== request.hash) {
                throw createError('This idempotency key was used for different checkout details', 409);
            }
            if (saved.response_json !== null) {
                commitStarted = true;
                await connection.commit();
                return typeof saved.response_json === 'string'
                    ? JSON.parse(saved.response_json)
                    : saved.response_json;
            }
        }

        const store = await repository.getStore(connection, tenantId, storeId);
        if (!store) throw createError('Store not found', 404);
        const { currency } = store;

        const payment = preparePayment(data.payment);
        let subtotalCents = 0;
        const orderItems = [];

        for (const item of items) {
            const product = await repository.lockProduct(
                connection,
                tenantId,
                storeId,
                item.productId
            );

            if (!product || Number(product.is_active) !== 1) {
                throw createError(
                    'Product is unavailable', 409
                );
            }

            if (product.stock_qty < item.quantity) {
                throw createError(
                    `Insufficient stock for ${product.title}`,
                    409
                );
            }

            const unitPriceCents = toCents(product.price);
            const lineTotalCents =
                unitPriceCents * item.quantity;

            if (
                !Number.isSafeInteger(lineTotalCents) ||
                lineTotalCents < 0 ||
                lineTotalCents > 999999999999
            ) {
                throw createError('Invalid item total');
            }

            subtotalCents += lineTotalCents;

            orderItems.push({
                tenantId,
                productId: item.productId,
                quantity: item.quantity,
                unitPrice: toMoney(unitPriceCents),
                lineTotal: toMoney(lineTotalCents)
            });
        }

        if (subtotalCents > 999999999999) {
            throw createError('Order total is too large');
        }

        const orderNumber =
            'MH-' + randomBytes(10).toString('hex').toUpperCase();

        const subtotal = toMoney(subtotalCents);

        const orderId = await repository.createOrder(
            connection,
            {
                tenantId,
                storeId,
                customerId,
                orderNumber,
                currency,
                subtotal,
                total: subtotal,
                itemCount: orderItems.length,
                shippingCity: shippingCity.trim(),
                shippingCountry
            }
        );

        for (const item of orderItems) {
            await repository.createOrderItem(
                connection,
                { ...item, orderId }
            );

            await mutateStock(connection, {
                tenantId,
                storeId,
                productId: item.productId,
                quantityChange: -item.quantity,
                reason: `Checkout order ${orderId}`,
                requireActive: true
            });
        }

        if (payment) {
            await payments.createCheckoutPayment(connection, { orderId, tenantId, currency, total: subtotal }, payment);
        }

        const result = {
            orderId,
            orderNumber,
            status: 'pending',
            currency,
            subtotal,
            total: subtotal,
            items: orderItems,
            ...(payment ? { payment: {
                method: getPaymentMethod(data.payment),
                status: payment.status === 'captured' ? 'paid' : payment.status,
                amount: subtotal,
                currency
            } } : {}),
            ...(data.cartRevision ? { cartRevision: data.cartRevision } : {})
        };

        if (request) await repository.completeRequest(connection, data, request, result);
        commitStarted = true;
        await connection.commit();
        return result;
    } catch (error) {
        try {
            await connection.rollback();
            state.retryable = !commitStarted && LOCK_ERRORS.has(error.code);
        } catch (rollbackError) {
            connectionHealthy = false;
            connection.destroy();
            console.error('Checkout rollback failed', rollbackError.code || rollbackError.name);
        }
        throw error;
    } finally {
        if (connectionHealthy) connection.release();
    }
}

async function getQuote(data) {
    validateCart(data);
    const { tenantId, storeId, customerId, items } = data;
    const connection = await repository.getConnection();
    try {
        const store = await repository.getStore(connection, tenantId, storeId);
        const customer = await repository.getCustomer(connection, tenantId, storeId, customerId);
        if (!store || !customer) throw createError('Customer or store not found', 404);

        const products = await repository.getProductsForQuote(connection, tenantId, storeId, items.map((item) => item.productId));
        const byId = new Map(products.map((product) => [product.id, product]));
        let subtotal = 0;
        const lines = items.map(({ productId, quantity }) => {
            const product = byId.get(productId);
            if (!product || Number(product.is_active) !== 1) throw createError('Product is unavailable', 409);
            if (product.stock_qty < quantity) throw createError(`Insufficient stock for ${product.title}`, 409);
            const unit = toCents(product.price);
            const line = unit * quantity;
            if (!Number.isSafeInteger(line) || line < 0 || line > 999999999999) {
                throw createError('Invalid item total');
            }
            subtotal += line;
            return { productId, title: product.title, quantity, unitPrice: toMoney(unit), lineTotal: toMoney(line) };
        });
        if (subtotal > 999999999999) throw createError('Order total is too large');
        return { currency: store.currency, subtotal: toMoney(subtotal), total: toMoney(subtotal), items: lines };
    } finally {
        connection.release();
    }
}

async function findCommittedOrder(data, key, fingerprint) {
    validateShipping(data);
    if (typeof fingerprint !== 'string' || !/^[a-f0-9]{64}$/.test(fingerprint)) {
        throw createError('A valid checkout quote is required');
    }
    const request = getRequest(data, key, fingerprint);
    if (!request) return null;
    const saved = await repository.findRequest(data, request.key);
    if (!saved) return null;
    if (saved.request_hash !== request.hash) throw createError('This idempotency key was used for different checkout details', 409);
    return typeof saved.response_json === 'string' ? JSON.parse(saved.response_json) : saved.response_json;
}

module.exports = { placeOrder, getQuote, cartFingerprint, findCommittedOrder };
