const express = require('express');
const cors = require('cors');

const checkoutRoutes = require(
    './features/checkout/checkout.routes'
);

const app = express();

app.use(cors({
    origin: 'http://localhost:5173'
}));

app.use(express.json());

app.get('/api/health', (req, res) => {
    res.status(200).json({
        status: 'ok',
        message: 'MarketHub API is running'
    });
});

// Temporary local testing only
if (process.env.NODE_ENV === 'development') {
    app.use('/api/checkout', (req, res, next) => {
        const localAddresses = [
            '127.0.0.1',
            '::1',
            '::ffff:127.0.0.1'
        ];

        if (!localAddresses.includes(req.socket.remoteAddress)) {
            return res.sendStatus(403);
        }

        next();
    }, checkoutRoutes);
}


// Enable only for loopback development until trusted merchant middleware is wired.
if (process.env.NODE_ENV === 'development' && process.env.ORDERS_DEV_IDENTITY === 'true') {
    const merchantRoutes = require('./features/merchant-orders/merchant-orders.routes');
    app.use('/api/merchant-orders', (req, res, next) => {
        if (!['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(req.socket.remoteAddress)) {
            return res.sendStatus(403);
        }
        req.orderActor = {
            role: 'merchant',
            tenantId: Number(req.get('X-Dev-Tenant-Id')),
            storeId: Number(req.get('X-Dev-Store-Id'))
        };
        next();
    }, merchantRoutes);
}

module.exports = app;
