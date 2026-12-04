const repository = require('./checkout.repository');
const { mutateStock } = require('../inventory/stock-mutation');
const { randomBytes } = require('node:crypto');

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

function validateCheckout(data) {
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

async function placeOrder(data) {
    validateCheckout(data);

    const {
        tenantId,
        storeId,
        customerId,
        shippingCity,
        shippingCountry
    } = data;

    // Temporary currency for local testing
    const currency = 'SAR';

    // Consistent lock order reduces deadlock risk
    const items = [...data.items].sort(
        (a, b) => a.productId - b.productId
    );

    const connection = await repository.getConnection();

    try {
        await connection.beginTransaction();

        const customer = await repository.getCustomer(
            connection, tenantId, storeId, customerId
        );

        if (!customer) {
            throw createError('Customer not found', 404);
        }

        let subtotalCents = 0;
        const orderItems = [];

        for (const item of items) {
            const product = await repository.lockProduct(
                connection,
                tenantId,
                storeId,
                item.productId
            );

            if (!product || !product.is_active) {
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

        await connection.commit();

        return {
            orderId,
            orderNumber,
            status: 'pending',
            currency,
            subtotal,
            total: subtotal,
            items: orderItems
        };

    } catch (error) {
        await connection.rollback();
        throw error;

    } finally {
        connection.release();
    }
}

module.exports = {
    placeOrder
};
