const { authenticate } = require('../../middleware/auth.middleware');
const { createAuthorization } = require('../../middleware/authorization.middleware');
const { createTenantMiddleware } = require('../../middleware/tenant.middleware');
const pool = require('../../config/database');
const { runTransaction } = require('../../config/run-transaction');
const { adjustStock } = require('../inventory/stock-adjustment');
const service = require('./product.service');
const repository = require('./product.repository');

function mountProducts(app, { userRepository, tenantService }) {
    const { requireActiveAccount, requireRoles } = createAuthorization(userRepository);
    const { requireTenantPermission } = createTenantMiddleware(tenantService);
    const merchant = [authenticate, requireActiveAccount, requireRoles('merchant')];
    const products = '/api/stores/:storeId/products';

    function endpoint(permission, operation, status = 200) {
        return [...merchant, requireTenantPermission(permission), async (req, res) => {
            res.set('Cache-Control', 'no-store');
            try {
                const storeId = Number(req.tenant.storeId);
                if (!Number.isSafeInteger(storeId) || storeId > 4294967295) {
                    return res.status(400).json({ message: 'Invalid store ID' });
                }
                const [[scope]] = await pool.execute(
                    'SELECT tenant_id AS tenantId, id AS storeId FROM stores WHERE id = ?', [storeId]);
                if (!scope) return res.status(403).json({ message: 'Store access denied' });
                // Store is already verified by the grant. Never accept a caller-supplied tenant.
                const id = req.params.productId;
                if (id !== undefined && (!/^[1-9]\d*$/.test(id) || !Number.isSafeInteger(Number(id)))) {
                    return res.status(400).json({ message: 'Invalid product ID' });
                }
                const data = await operation(scope, Number(id), req.body || {}, req.query, req);
                return res.status(status).json({ success: true, data });
            } catch (error) {
                const known = [400, 403, 404, 409].includes(error.statusCode);
                return res.status(known ? error.statusCode : 500).json({
                    success: false,
                    message: known ? error.message : 'Product request failed',
                    ...(known && error.adjustmentCode
                        ? { code: error.adjustmentCode }
                        : {})
                });
            }
        }];
    }

    app.get(products, ...endpoint('products:read', ({ tenantId, storeId }, id, input, query) =>
        service.getProducts(tenantId, storeId, query.before)));
    app.get(products + '/summary', ...endpoint('products:read', repository.inventorySummary));
    app.get(products + '/movements', ...endpoint('products:read', repository.recentMovements));
    app.post(products, ...endpoint('products:write', (scope, id, input) =>
        service.createProduct({ ...input, ...scope }), 201));
    app.put(products + '/:productId', ...endpoint('products:write', (scope, id, input) => {
        if (Object.hasOwn(input, 'stockQty')) {
            throw Object.assign(new Error('Use an inventory adjustment'), { statusCode: 400 });
        }
        return service.updateProduct(id, { ...input, ...scope });
    }));
    app.delete(products + '/:productId', ...endpoint('products:write', ({ tenantId, storeId }, id) =>
        service.deleteProduct(id, tenantId, storeId)));
    app.post(products + '/:productId/stock', ...endpoint('products:write', (scope, productId, input, query, req) =>
        runTransaction(() => pool.getConnection(), connection => adjustStock(connection, {
            ...scope, productId, quantityChange: input.quantityChange, reason: input.reason
        }, req.account.id, req.get('Idempotency-Key')))));
}

module.exports = { mountProducts };
