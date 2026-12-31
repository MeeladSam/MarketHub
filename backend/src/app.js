const express = require('express');
const cors = require('cors');
const { mountOrderIntegration } = require('./features/order-integration/order-integration');
const { mountMonitoring } = require('./features/monitoring/monitoring.routes');
const { monitoringMiddleware } = require('./features/monitoring/monitoring.middleware');
const { mountProducts } = require('./features/product-management/product.routes');
const { mountAnalyticsIntegration } = require('./features/analytics/analytics.routes');

function createApp(orderDependencies) {
    const app = express();
    app.use(cors({ origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173' }));
    app.use(monitoringMiddleware);
    if (process.env.MARKETHUB_ELASTIC_LOGGING === 'true') {
        const { loggingMiddleware } = require('./features/centralized-logging/log.middleware');
        app.use(loggingMiddleware);
    }
    app.use(express.json());
    app.use((error, req, res, next) => {
        if (error.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON body' });
        return next(error);
    });
    app.get('/api/health', (req, res) => res.json({ status: 'ok', message: 'MarketHub API is running' }));
    if (orderDependencies?.ready) {
        app.get('/api/ready', async (req, res) => {
            try {
                await orderDependencies.ready();
                res.json({ status: 'ready' });
            } catch {
                res.status(503).json({ status: 'unavailable' });
            }
        });
    }

    if (orderDependencies) {
        app.locals.sessionService = orderDependencies.sessionService;
        app.locals.sessionAccount = orderDependencies.sessionAccount;
        const catalog = express.Router();
        catalog.get('/stats', require('./controllers/storeController').getMarketplaceStats);
        catalog.use('/stores', require('./routes/storeRoutes'));
        catalog.use('/products', require('./routes/productRoutes'));
        catalog.use(require('./routes/searchRoutes'));
        const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
        catalog.use(notFoundHandler, errorHandler);
        app.use('/api/catalog', catalog);
        mountOrderIntegration(app, orderDependencies);
        mountAnalyticsIntegration(app, orderDependencies);
        mountProducts(app, orderDependencies);
        mountMonitoring(app, orderDependencies);
        const { createCartRouter } = require('./routes/cart.routes');
        app.use('/api/cart', createCartRouter(orderDependencies.cartService));
        if (orderDependencies.authService) {
            const { createAuthRouter } = require('./routes/auth.routes');
            app.use('/api/auth', createAuthRouter(orderDependencies.authService));
        }
        if (orderDependencies.profileService) {
            const { createProfileRouter } = require('./routes/profile.routes');
            app.use('/api/profile', createProfileRouter(orderDependencies.profileService));
        }
        if (orderDependencies.storeAccessService) {
            const { createStoreAccessRouter } = require('./routes/storeAccessRoutes');
            const { authenticate } = require('./middleware/auth.middleware');
            const { createAuthorization } = require('./middleware/authorization.middleware');
            const AppError = require('./utils/AppError');

            const router = createStoreAccessRouter({
                storeAccessService: orderDependencies.storeAccessService,
                authenticate,
                authorization: createAuthorization(orderDependencies.userRepository),
                administratorRoles: orderDependencies.administratorRoles
            });

            router.use((error, req, res, next) => {
                if (res.headersSent) return next(error);
                if (error instanceof AppError && error.statusCode >= 400 && error.statusCode < 500) {
                    return res.status(error.statusCode).json({
                        success: false, message: error.message
                    });
                }
                console.error('Store access operation failed', error.code || error.name);
                return res.status(500).json({
                    success: false, message: 'Internal server error'
                });
            });

            app.use('/api', (req, res, next) => {
                if (/^\/(store-access|merchant-access)(\/|$)/i.test(req.path)) {
                    return router(req, res, next);
                }
                return next();
            });
        }

        if (orderDependencies.accountService) {
            const { createAccountRouter } = require('./routes/account.routes');
            const { createAuthorization } = require('./middleware/authorization.middleware');
            app.use('/api/accounts', createAccountRouter(orderDependencies.accountService,
                createAuthorization(orderDependencies.userRepository), orderDependencies.administratorRoles));
        }
    } else if (process.env.NODE_ENV === 'development' && process.env.ORDERS_DEV_IDENTITY === 'true') {
        const loopback = (req, res, next) => {
            if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) return res.sendStatus(403);
            next();
        };
        app.use('/api/checkout', loopback, require('./features/checkout/checkout.routes'));
        app.use('/api/customer-orders', loopback, require('./features/customer-orders/orders.routes'));
        app.use('/api/merchant-orders', loopback, (req, res, next) => {
            req.orderActor = { role: 'merchant', tenantId: Number(req.get('X-Dev-Tenant-Id')), storeId: Number(req.get('X-Dev-Store-Id')) };
            next();
        }, require('./features/merchant-orders/merchant-orders.routes'));
    }

    return app;
}

module.exports = createApp();
module.exports.createApp = createApp;

