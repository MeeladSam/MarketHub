const service = require('./merchant-orders.service');

function handle(action) {
    return async (req, res) => {
        try {
            res.json(await action(req));
        } catch (error) {
            if (!error.statusCode) console.error(error);
            res.status(error.statusCode || 500).json({
                message: error.statusCode ? error.message : 'Internal server error'
            });
        }
    };
}

module.exports = {
    list: handle((req) => service.list(req.orderActor, req.query)),
    details: handle((req) => service.details(req.orderActor, Number(req.params.orderId))),
    changeStatus: handle((req) => service.changeStatus(req.orderActor, Number(req.params.orderId), req.body || {}))
};
