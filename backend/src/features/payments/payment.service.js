const TEST_CARDS = new Map([
    ['4242424242424242', 'approved'],
    ['4000000000000002', 'declined']
]);

function paymentError(message, statusCode = 400) {
    return Object.assign(new Error(message), { statusCode });
}

function getPaymentMethod(payment) {
    if (payment === undefined) return undefined;
    if (payment?.method !== 'mock_card' && payment?.method !== 'cod') {
        throw paymentError('Choose Mock Online Payment or Cash on Delivery');
    }
    return payment.method;
}

function passesLuhn(number) {
    let sum = 0;
    let double = false;
    for (let index = number.length - 1; index >= 0; index--) {
        const digit = Number(number[index]) * (double ? 2 : 1);
        sum += digit > 9 ? digit - 9 : digit;
        double = !double;
    }
    return sum % 10 === 0;
}

function validateMockCard(card, now) {
    if (typeof card?.holder !== 'string' || !card.holder.trim() || card.holder.trim().length > 100) {
        throw paymentError('Enter a demo cardholder name');
    }

    const number = typeof card.number === 'string' && card.number.length <= 32
        ? card.number.replace(/[ -]/g, '') : '';
    if (!/^\d{13,19}$/.test(number) || !passesLuhn(number)) {
        throw paymentError('Enter a valid test card number');
    }
    if (!TEST_CARDS.has(number)) {
        throw paymentError('Only the documented demo cards are accepted');
    }

    const expiry = typeof card.expiration === 'string' ? /^(\d{2})\/(\d{2})$/.exec(card.expiration.trim()) : null;
    if (!expiry || Number(expiry[1]) < 1 || Number(expiry[1]) > 12) {
        throw paymentError('Enter a valid expiration date in MM/YY');
    }
    const expiration = (2000 + Number(expiry[2])) * 12 + Number(expiry[1]);
    const currentMonth = now.getUTCFullYear() * 12 + now.getUTCMonth() + 1;
    if (expiration < currentMonth) throw paymentError('The test card has expired');

    if (typeof card.cvv !== 'string' || !/^\d{3,4}$/.test(card.cvv)) {
        throw paymentError('Use a 3 or 4 digit demo CVV');
    }
    if (TEST_CARDS.get(number) === 'declined') {
        throw paymentError('Mock payment declined. Choose the approved demo card or Cash on Delivery.', 402);
    }
}

function preparePayment(payment, now = new Date()) {
    const method = getPaymentMethod(payment);
    if (method === 'cod') return { provider: 'cod', status: 'unpaid' };
    if (method === 'mock_card') {
        validateMockCard(payment.card, now);
        return { provider: 'card', status: 'captured' };
    }
    return null;
}

module.exports = { getPaymentMethod, preparePayment };
