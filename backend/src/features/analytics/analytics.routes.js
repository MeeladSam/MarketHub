const { authenticate } = require('../../middleware/auth.middleware');
const { createAuthorization } = require('../../middleware/authorization.middleware');
const { createTenantMiddleware } = require('../../middleware/tenant.middleware');
const service = require('./analytics.service');
const pool = require('../../config/database');

function mountAnalyticsIntegration(app, dependencies) {
    const { requireActiveAccount, requireRoles } =
        createAuthorization(dependencies.userRepository);

    const { requireTenantPermission } =
        createTenantMiddleware(dependencies.tenantService);

    app.get(
        '/api/stores/:storeId/analytics/dashboard',
        authenticate,
        requireActiveAccount,
        requireRoles('merchant'),
        requireTenantPermission('analytics:read'),
        async (req, res) => {
            try {
                const storeId = Number(req.tenant.storeId);

                if (!Number.isSafeInteger(storeId) ||
                    storeId <= 0 ||
                    storeId > 4294967295) {
                    return res.status(400).json({
                        success: false,
                        message: 'Invalid store ID'
                    });
                }

                const [rows] = await pool.execute(
                    'SELECT id, tenant_id AS tenantId FROM stores WHERE id = ?',
                    [storeId]
                );

                if (!rows.length) {
                    return res.status(403).json({
                        success: false,
                        message: 'Store access denied'
                    });
                }

                const data = await service.getDashboard({
                    tenantId: rows[0].tenantId,
                    storeId,
                    startDate: req.query.startDate,
                    endDate: req.query.endDate
                });

                res.set('Cache-Control', 'no-store');
                return res.json({ success: true, data });
            } catch (error) {
                if (!error.status) {
                    console.error('Analytics integration failed');
                }

                return res.status(error.status || 500).json({
                    success: false,
                    message: error.status
                        ? error.message
                        : 'Internal server error'
                });
            }
        }
    );
}

module.exports = { mountAnalyticsIntegration };
