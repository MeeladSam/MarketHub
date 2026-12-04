async function createCheckoutPayment(connection, { orderId, tenantId, currency, total }, payment) {
    await connection.execute(
        `INSERT INTO payments (
            tenant_id, order_id, provider, status, amount, currency, created_at, checkout_order_id
         ) VALUES (?, ?, ?, ?, ?, ?, NOW(), ?)`,
        [tenantId, orderId, payment.provider, payment.status, total, currency, orderId]
    );
}

function displayPayment(row) {
    if (!row.payment_provider) return null;
    return {
        method: row.payment_provider === 'card' && row.managed_checkout ? 'mock_card' : row.payment_provider,
        status: row.payment_status === 'captured' ? 'paid' : row.payment_status,
        amount: row.payment_amount,
        currency: row.payment_currency,
        managedCheckout: Boolean(row.managed_checkout)
    };
}

module.exports = { createCheckoutPayment, displayPayment };
