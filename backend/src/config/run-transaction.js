const { randomInt } = require('node:crypto');
const { setTimeout: delay } = require('node:timers/promises');

const LOCK_ERRORS = new Set(['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT']);
const MAX_ATTEMPTS = 3;

async function runTransaction(getConnection, work) {
    for (let attempt = 1; ; attempt++) {
        const connection = await getConnection();
        let healthy = true;
        let commitStarted = false;
        try {
            await connection.beginTransaction();
            const result = await work(connection);
            commitStarted = true;
            await connection.commit();
            return result;
        } catch (error) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                healthy = false;
                connection.destroy();
                console.error('Transaction rollback failed', rollbackError.code || rollbackError.name);
            }
            if (!healthy || commitStarted || !LOCK_ERRORS.has(error.code) || attempt === MAX_ATTEMPTS) throw error;
        } finally {
            if (healthy) connection.release();
        }
        await delay(10 * 2 ** (attempt - 1) + randomInt(10));
    }
}

module.exports = { runTransaction };
