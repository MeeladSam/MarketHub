const express = require('express');
const cors = require('cors');
const { mountOrderIntegration } = require('./features/order-integration/order-integration');

function createApp(orderDependencies) {
    const app = express();
    app.use(cors({ origin: process.env.FRONTEND_ORIGIN || 'http://localhost:5173' }));
    app.use(express.json());
    app.use((error, req, res, next) => {
        if (error.type === 'entity.parse.failed') return res.status(400).json({ message: 'Invalid JSON body' });
        return next(error);
    });
    app.get('/api/health', (req, res) => res.json({ status: 'ok', message: 'MarketHub API is running' }));

    if (orderDependencies) {
        app.locals.sessionService = orderDependencies.sessionService;
        mountOrderIntegration(app, orderDependencies);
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
