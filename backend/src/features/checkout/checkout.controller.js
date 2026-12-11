const service = require('./checkout.service');

async function placeOrder(req, res) {
    try {
        const result = await service.placeOrder(req.body, req.get('Idempotency-Key'));

        res.status(201).json({
            message: 'Order created successfully',
            ...result
        });

    } catch (error) {
        if (!error.statusCode) {
            console.error('Checkout request failed', error.code || error.name);
        }

        res.status(error.statusCode || 500).json({
            message: error.statusCode
                ? error.message
                : 'Internal server error'
        });
    }
}

async function getQuote(req, res) {
    try {
        res.json(await service.getQuote(req.body));
    } catch (error) {
        if (!error.statusCode) console.error('Checkout quote failed', error.code || error.name);
        res.status(error.statusCode || 500).json({
            message: error.statusCode ? error.message : 'Internal server error'
        });
    }
}

module.exports = { placeOrder, getQuote };
