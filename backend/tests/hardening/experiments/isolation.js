const assert = require('node:assert/strict');
const { rows, seed, stock, stockRead, stockWrite, withConnections } = require('./support');

async function begin(connection, isolation) {
    assert.ok(['READ COMMITTED', 'REPEATABLE READ'].includes(isolation));
    await connection.query('SET TRANSACTION ISOLATION LEVEL ' + isolation);
    await connection.beginTransaction();
}

const rangeRead = `SELECT id FROM hardening_probe
    WHERE seed_id = ? AND id BETWEEN 100 AND 199 ORDER BY id`;

async function nonRepeatable(pool, isolation) {
    const seedId = await seed(pool, [[1, 1, 10]]);
    return withConnections(pool, 2, async (reader, writer) => {
        const sessionIds = [reader.threadId, writer.threadId];
        await begin(reader, isolation);
        const first = await stock(reader, seedId, 1);
        await begin(writer, isolation);
        await rows(writer, stockWrite, [17, seedId, 1]);
        await writer.commit();
        const second = await stock(reader, seedId, 1);
        const current = await stock(reader, seedId, 1, true);
        await reader.commit();
        const after = await stock(pool, seedId, 1);
        assert.deepEqual([first, second, current, after], [10, isolation === 'READ COMMITTED' ? 17 : 10, 17, 17]);
        return { experiment: 'non-repeatable-read', isolation, sessionIds, seedId, initialQuantity: 10,
            sql: [stockRead, stockWrite, stockRead + ' FOR UPDATE'],
            schedule: ['A ordinary SELECT', 'B UPDATE and COMMIT', 'A ordinary SELECT', 'A SELECT FOR UPDATE', 'A COMMIT',
                'new autocommit read'], observed: { first, second, current, after } };
    });
}

async function phantom(pool, isolation) {
    const seedId = await seed(pool, [[110, 1, 1]]);
    const insert = 'INSERT INTO hardening_probe (seed_id, id, bucket, quantity) VALUES (?, 150, 1, 1)';
    const ids = async (connection, locking = false) =>
        (await rows(connection, locking ? rangeRead + ' FOR UPDATE' : rangeRead, [seedId])).map(({ id }) => id);
    return withConnections(pool, 2, async (reader, writer) => {
        await begin(reader, isolation);
        const first = await ids(reader);
        await begin(writer, isolation);
        await rows(writer, insert, [seedId]);
        await writer.commit();
        const second = await ids(reader);
        const current = await ids(reader, true);
        await reader.commit();
        const after = await ids(pool);
        assert.deepEqual(first, [110]);
        assert.deepEqual(second, isolation === 'READ COMMITTED' ? [110, 150] : [110]);
        assert.deepEqual(current, [110, 150]);
        assert.deepEqual(after, [110, 150]);
        return { experiment: 'phantom-read', isolation, sessionIds: [reader.threadId, writer.threadId], seedId,
            sql: [rangeRead, insert, rangeRead + ' FOR UPDATE'], schedule: ['A ordinary range SELECT', 'B INSERT within range and COMMIT',
                'A ordinary range SELECT', 'A locking range SELECT', 'A COMMIT', 'new autocommit range SELECT'],
            observed: { first, second, current, after } };
    });
}

const relativeWrite = 'UPDATE hardening_probe SET quantity = quantity - ? WHERE seed_id = ? AND id = ? AND quantity >= ?';

async function lostUpdate(pool, isolation, relative) {
    const seedId = await seed(pool, [[1, 1, 10]]);
    return withConnections(pool, 2, async (first, second) => {
        await begin(first, isolation);
        await begin(second, isolation);
        const firstRead = await stock(first, seedId, 1);
        const secondRead = await stock(second, seedId, 1);
        assert.deepEqual([firstRead, secondRead], [10, 10]);

        async function decrease(connection, observed, quantity) {
            const changed = relative ? await rows(connection, relativeWrite, [quantity, seedId, 1, quantity]) :
                await rows(connection, stockWrite, [observed - quantity, seedId, 1]);
            assert.equal(changed.affectedRows, 1);
            await connection.commit();
        }

        await decrease(first, firstRead, 2);
        await decrease(second, secondRead, 3);
        const final = await stock(pool, seedId, 1);
        assert.equal(final, relative ? 5 : 7);
        return { experiment: 'lost-update', isolation, strategy: relative ? 'atomic-relative-update' : 'stale-absolute-write',
            sessionIds: [first.threadId, second.threadId], seedId, initialQuantity: 10,
            sql: [stockRead, relative ? relativeWrite : stockWrite],
            schedule: ['A ordinary SELECT', 'B ordinary SELECT', 'A consumes 2 and COMMIT', 'B consumes 3 and COMMIT', 'new autocommit read'],
            observed: { firstRead, secondRead, correctFinal: 5, final } };
    });
}

async function isolation({ pool }, emit) {
    for (const level of ['READ COMMITTED', 'REPEATABLE READ']) {
        emit(await nonRepeatable(pool, level));
        emit(await phantom(pool, level));
        emit(await lostUpdate(pool, level, false));
        emit(await lostUpdate(pool, level, true));
    }
}

module.exports = { isolation, begin };
