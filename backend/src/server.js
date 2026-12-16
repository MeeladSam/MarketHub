require('dotenv').config();
const { composeApplication } = require('./composition');

async function startServer() {
    const port = Number(process.env.PORT || 5000);
    const host = process.env.BIND_HOST || '127.0.0.1';
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('Invalid PORT');
    const logging = process.env.MARKETHUB_ELASTIC_LOGGING === 'true'
        ? require('./features/centralized-logging/log.service')
        : null;
    const { app, close } = await composeApplication();
    try {
        const server = await new Promise((resolve, reject) => {
            const listener = app.listen(port, host, () => resolve(listener));
            listener.once('error', reject);
        });
        if (logging) logging.startLogging();
        console.log('MarketHub listening on', server.address().port);
        let shuttingDown = false;
        const shutdown = () => {
            if (shuttingDown) return;
            shuttingDown = true;
            server.close(async () => {
                const tasks = [Promise.resolve().then(close)];
                if (logging) tasks.push(logging.stopLogging());
                const results = await Promise.allSettled(tasks);
                if (results.some(r => r.status === 'rejected' || r.value === false)) {
                    process.exitCode = 1;
                }
                if (logging) {
                    await require('./config/elasticsearch').close().catch(() => {
                        process.exitCode = 1;
                    });
                }
            });
        };
        process.once('SIGINT', shutdown);
        process.once('SIGTERM', shutdown);
    } catch (error) {
        await close();
        throw error;
    }
}

startServer().catch(error => {
    console.error('MarketHub startup failed:', error.code || error.name);
    process.exitCode = 1;
});
