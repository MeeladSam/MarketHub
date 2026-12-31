const { authenticate } = require('../../middleware/auth.middleware');
const { createAuthorization } = require('../../middleware/authorization.middleware');
const { createTenantMiddleware } = require('../../middleware/tenant.middleware');
const checkout = require('../checkout/checkout.service');
const customers = require('../customer-orders/orders.service');
const merchant = require('../merchant-orders/merchant-orders.controller');
const pool = require('../../config/database');
const { validateCommerceId } = require('../../utils/cart.validation');

function apiError(message, statusCode) {
    return Object.assign(new Error(message), { statusCode });
}

function endpoint(handler, status = 200) {
    return async (req, res) => {
        try {
            res.status(status).json(await handler(req));
        } catch (error) {
            if (!error.statusCode) console.error('Order integration request failed', error.code || error.name);
            res.status(error.statusCode || 500).json({
                message: error.statusCode ? error.message : 'Internal server error',
                ...(error.code === 'STALE_QUOTE' ? { code: error.code } : {})
            });
        }
    };
}

async function findStoreScope(storeId) {
    const [rows] = await pool.execute('SELECT id AS storeId, tenant_id AS tenantId FROM stores WHERE id = ?', [storeId]);
    return rows[0] || null;
}

function safeId(value) {
    return Number.isSafeInteger(value) && value > 0;
}

function orderScope(scope, storeId) {
    if (!scope || scope.storeId !== storeId || !safeId(scope.tenantId)) throw apiError('Store access denied', 403);
    return scope;
}

function selectedStore(req) {
    const raw = req.params.storeId;
    const id = Number(raw);
    if (!/^[1-9]\d*$/.test(raw) || !safeId(id) || id > 4294967295) throw apiError('Invalid store ID', 400);
    return id;
}

function requireOrderKey(req) {
    if (process.env.CHECKOUT_IDEMPOTENCY_ENABLED !== 'true') throw apiError('Checkout is temporarily unavailable', 503);
    return req.get('Idempotency-Key');
}

function cleanUpCartIfSafe(cartCleanup, scope, accountId, result) {
    if (!cartCleanup || typeof result.cartRevision !== 'string' || !result.cartRevision) {
        return Promise.resolve('pending');
    }
    return Promise.resolve().then(() => cartCleanup.removePurchasedIfUnchanged({
        storeId: scope.storeId,
        accountId,
        orderId: result.orderId,
        revision: result.cartRevision,
        items: result.items.map(({ productId, quantity }) => ({ productId, quantity }))
    })).then((removed) => removed === true ? 'complete' : 'pending').catch(() => {
        console.error('Order committed; safe cart cleanup could not be confirmed');
        return 'pending';
    });
}

function mountOrderIntegration(app, dependencies) {
    const { userRepository, tenantService, customerIdentityRepository, cartService, cartCleanup } = dependencies;
    if (typeof customerIdentityRepository?.findCustomerScope !== 'function' ||
        typeof cartService?.getCart !== 'function' ||
        (cartCleanup && (typeof cartCleanup.getSnapshot !== 'function' ||
            typeof cartCleanup.removePurchasedIfUnchanged !== 'function'))) {
        throw new TypeError('Order integration requires customer identity and cart providers');
    }

    const { requireActiveAccount, requireRoles } = createAuthorization(userRepository);
    const { requireTenantPermission } = createTenantMiddleware(tenantService);
    const auth = [authenticate, requireActiveAccount];
    const customerAuth = [...auth, requireRoles('customer')];

    async function customerScope(req) {
        const storeId = selectedStore(req);
        const scope = orderScope(await customerIdentityRepository.findCustomerScope(req.account.id, storeId), storeId);
        if (!safeId(scope.customerId)) throw apiError('Customer access denied', 403);
        return scope;
    }

    async function getCart(req, scope) {
        let cart;
        try {
            // The team cart service enforces scoped access and supplies the canonical items.
            cart = cartCleanup
                ? await cartCleanup.getSnapshot(req.account.id, scope.storeId)
                : await cartService.getCart(req.account.id, scope.storeId);
        } catch (error) {
            if (error.statusCode >= 400 && error.statusCode < 500) throw error;
            throw apiError('Cart service unavailable', 503);
        }
        if (String(cart?.storeId) !== String(scope.storeId) || !Array.isArray(cart.items)) {
            throw apiError('Cart service returned an invalid store', 503);
        }
        if (cartCleanup && cart.items.length > 0 && (typeof cart.revision !== 'string' || !cart.revision)) {
            throw apiError('Cart service returned an invalid revision', 503);
        }
        return {
            items: cart.items.map(({ productId, quantity }) => ({ productId: Number(validateCommerceId(productId, 'product ID')), quantity })),
            cartRevision: cartCleanup ? cart.revision : null
        };
    }

    const prefix = '/api/stores/:storeId';
    app.post(prefix + '/checkout/quote', ...customerAuth, endpoint(async (req) => {
        const scope = await customerScope(req);
        const cart = await getCart(req, scope);
        return checkout.getQuote({ ...scope, ...cart }, { bindQuote: true });
    }));

    app.post(prefix + '/checkout', ...customerAuth, endpoint(async (req) => {
        const key = requireOrderKey(req);
        const scope = await customerScope(req);
        const data = {
            ...scope,
            shippingCity: req.body?.shippingCity,
            shippingCountry: req.body?.shippingCountry,
            payment: req.body?.payment
        };
        const fingerprint = req.body?.cartFingerprint;
        let result = await checkout.findCommittedOrder(data, key, fingerprint);

        if (!result) {
            if (data.payment === undefined) throw apiError('Choose a payment method', 400);
            try {
                const cart = await getCart(req, scope);
                result = await checkout.placeOrder({ ...data, ...cart, acceptedQuote: fingerprint }, key);
            } catch (error) {
                result = await checkout.findCommittedOrder(data, key, fingerprint);
                if (!result) throw error;
            }
        }

        const cartCleanupStatus = await cleanUpCartIfSafe(cartCleanup, scope, req.account.id, result);
        const { cartRevision, ...order } = result;
        return { ...order, cartCleanup: cartCleanupStatus };
    }, 201));

    app.get(prefix + '/customer-orders', ...customerAuth, endpoint(async (req) => {
        const scope = await customerScope(req);
        return customers.getCustomerOrders(scope.tenantId, scope.storeId, scope.customerId,
            Number(req.query.page ?? 1), Number(req.query.limit ?? 20), req.query.status);
    }));
    app.get(prefix + '/customer-orders/:orderId', ...customerAuth, endpoint(async (req) => {
        const scope = await customerScope(req);
        return customers.getOrderDetails(scope.tenantId, scope.storeId, scope.customerId, Number(validateCommerceId(req.params.orderId, 'order ID')));
    }));

    async function setMerchantScope(req, res, next) {
        try {
            const storeId = selectedStore(req);
            const scope = orderScope(await findStoreScope(storeId), storeId);
            let fulfillmentAllowed = req.tenant.permission === 'orders:fulfill';
            if (!fulfillmentAllowed && req.method === 'GET' && req.params.orderId) {
                try {
                    const grant = await tenantService.authorize(req.account.id, String(storeId), 'orders:fulfill');
                    fulfillmentAllowed = grant.permission === 'orders:fulfill';
                } catch (error) {
                    if (error.statusCode !== 401 && error.statusCode !== 403) throw error;
                }
            }
            let readAllowed = req.tenant.permission === 'orders:read';
            if (!readAllowed) {
                try {
                    const grant = await tenantService.authorize(req.account.id, String(storeId), 'orders:read');
                    readAllowed = grant.permission === 'orders:read';
                } catch (error) {
                    if (error.statusCode !== 401 && error.statusCode !== 403) throw error;
                }
            }
            req.orderActor = { ...scope, role: 'merchant', fulfillmentAllowed, readAllowed };
            return next();
        } catch (error) {
            return res.status(error.statusCode || 500).json({ message: error.statusCode ? error.message : 'Internal server error' });
        }
    }

    const merchantAuth = [...auth, requireRoles('merchant')];
    const read = [...merchantAuth, requireTenantPermission('orders:read'), setMerchantScope];
    const fulfill = [...merchantAuth, requireTenantPermission('orders:fulfill'), setMerchantScope];
    app.get(prefix + '/merchant-orders', ...read, merchant.list);
    app.get(prefix + '/merchant-orders/:orderId', ...read, merchant.details);
    app.patch(prefix + '/merchant-orders/:orderId/status', ...fulfill, merchant.changeStatus);
}

module.exports = { mountOrderIntegration };
