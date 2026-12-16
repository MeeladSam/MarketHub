const {
    verifyToken
} = require('../utils/token');

const {
    SessionError
} = require('../services/session.service');

async function authenticate(req, res, next) {

    const authHeader = req.headers.authorization;

    if (typeof authHeader !== 'string') {
        return res.status(401).json({
            message: 'Authentication required'
        });
    }

    const match = authHeader.match(/^Bearer\s+(\S+)$/i);

    if (!match) {
        return res.status(401).json({
            message: 'Invalid authorization format'
        });
    }

    let decoded;

    try {

        decoded = verifyToken(match[1]);

    } catch (error) {

        return res.status(401).json({
            message: 'Invalid or expired token'
        });
    }

    try {

        const sessionService =
            req.app.locals.sessionService;

        if (
            !sessionService ||
            typeof sessionService.validateSession !== 'function'
        ) {
            throw new Error('Session service unavailable');
        }

        await sessionService.validateSession(
            decoded.sid,
            decoded.sub
        );

        const sessionAccount = req.app.locals.sessionAccount;
        if (sessionAccount) {
            const account = await sessionAccount(decoded.sub);
            if (!account?.isActive) {
                return res.status(403).json({ message: 'Account is unavailable' });
            }
            if (typeof decoded.generation !== 'string' || decoded.generation !== account.sessionGeneration) {
                return res.status(401).json({ message: 'Sign in again' });
            }
            req.account = { id: String(account.id), role: account.role, isActive: true };
        }

        req.user = {
            id: decoded.sub,
            sessionId: decoded.sid,
            generation: decoded.generation
        };

        return next();

    } catch (error) {

        if (error instanceof SessionError) {

            return res.status(error.statusCode).json({
                message: error.message
            });
        }

        console.error('Session verification failed');

        return res.status(503).json({
            message: 'Authentication service unavailable'
        });
    }
}

module.exports = {
    authenticate
};