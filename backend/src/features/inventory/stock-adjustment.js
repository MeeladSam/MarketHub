const { createHash } = require('node:crypto');
const { mutateStock } = require('./stock-mutation');

function requestError(message, statusCode) {
    return Object.assign(new Error(message), { statusCode });
}

async function adjustStock(connection, data, accountId, key) {
    if (
        typeof key !== 'string' ||
        !/^[A-Za-z0-9._~-]{16,128}$/.test(key)
    ) {
        throw requestError('A valid Idempotency-Key header is required', 400);
    }

    if (
        typeof accountId !== 'string' ||
        !/^[1-9]\d{0,19}$/.test(accountId) ||
        BigInt(accountId) > 18446744073709551615n
    ) {
        throw requestError('Invalid account identity', 403);
    }

    const {
        tenantId, storeId, productId, quantityChange, reason
    } = data;

    if (
        ![tenantId, storeId, productId].every(
            id => Number.isSafeInteger(id) && id > 0
        ) ||
        !Number.isSafeInteger(quantityChange) ||
        quantityChange === 0 ||
        Math.abs(quantityChange) > 2147483647 ||
        typeof reason !== 'string' ||
        !reason.trim() ||
        reason.trim().length > 255
    ) {
        throw requestError('Invalid inventory adjustment', 400);
    }

    const hash = createHash('sha256')
        .update(JSON.stringify([
            productId, quantityChange, reason.trim()
        ]))
        .digest('hex');

    const scope = [tenantId, storeId, accountId, key];

    await connection.execute(
        `INSERT INTO inventory_adjustment_requests
         (tenant_id, store_id, account_id, request_key, request_hash)
         VALUES (?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE
             request_key = inventory_adjustment_requests.request_key`,
        [...scope, hash]
    );

    const [[saved]] = await connection.execute(
        `SELECT request_hash, response_json
         FROM inventory_adjustment_requests
         WHERE tenant_id = ? AND store_id = ?
           AND account_id = ? AND request_key = ?
         FOR UPDATE`,
        scope
    );

    if (!saved) {
        throw new Error('Inventory adjustment receipt missing');
    }

    if (saved.request_hash !== hash) {
        throw requestError(
            'Idempotency key already used for a different adjustment',
            409
        );
    }

    if (saved.response_json !== null) {
        return typeof saved.response_json === 'string'
            ? JSON.parse(saved.response_json)
            : saved.response_json;
    }

    let result;

    try {
        result = await mutateStock(connection, {
            ...data,
            requireActive: true
        });
    } catch (error) {
        if ([400, 404, 409].includes(error.statusCode)) {
            error.adjustmentCode = 'ADJUSTMENT_REJECTED';
        }
        throw error;
    }

    const [updated] = await connection.execute(
        `UPDATE inventory_adjustment_requests
         SET response_json = ?
         WHERE tenant_id = ? AND store_id = ?
           AND account_id = ? AND request_key = ?
           AND response_json IS NULL`,
        [JSON.stringify(result), ...scope]
    );

    if (updated.affectedRows !== 1) {
        throw new Error('Inventory adjustment receipt update failed');
    }

    return result;
}

module.exports = { adjustStock };
