const { authenticate } = require('../../middleware/auth.middleware');
const { createAuthorization } = require('../../middleware/authorization.middleware');
const { getDashboard } = require('./monitoring.controller');

function mountMonitoring(app, { userRepository }) {
    const { requireActiveAccount, requireRoles } = createAuthorization(userRepository);
    app.get('/api/monitoring/dashboard', authenticate, requireActiveAccount, requireRoles('admin'), getDashboard);
}

module.exports = { mountMonitoring };
