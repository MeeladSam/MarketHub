const {
    ValidationError
} = require('./auth.validation');

const MAX_QUANTITY = 99;
const MAX_CART_LINES = 100;

function validateId(value, fieldName) {
    if (
        typeof value !== 'string' &&
        typeof value !== 'number'
    ) {
        throw new ValidationError(
            `${fieldName} is required`
        );
    }

    if (
        typeof value === 'number' &&
        !Number.isSafeInteger(value)
    ) {
        throw new ValidationError(
            `Invalid ${fieldName}`
        );
    }

    const id = String(value);

    if (!/^[1-9]\d{0,19}$/.test(id) || BigInt(id) > 18446744073709551615n) {
        throw new ValidationError(
            `Invalid ${fieldName}`
        );
    }

    return id;
}

// Commerce currently uses safe JS integers for product, customer and order IDs.
// Account IDs retain their full unsigned BIGINT string representation.
function validateCommerceId(value, fieldName) {
    const id = validateId(value, fieldName);
    if (BigInt(id) > BigInt(Number.MAX_SAFE_INTEGER)) {
        throw new ValidationError(`Unsupported ${fieldName}: exceeds the commerce identifier range`);
    }
    return id;
}

function validateQuantity(quantity) {
    if (
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > MAX_QUANTITY
    ) {
        throw new ValidationError(
            `Quantity must be between 1 and ${MAX_QUANTITY}`
        );
    }

    return quantity;
}

function validateFields(body, allowedFields) {
    if (
        !body ||
        typeof body !== 'object' ||
        Array.isArray(body)
    ) {
        throw new ValidationError(
            'Invalid request body'
        );
    }

    const invalidFields = Object.keys(body).filter(
        field => !allowedFields.includes(field)
    );

    if (invalidFields.length > 0) {
        throw new ValidationError(
            'Request contains unsupported fields'
        );
    }
}

function validateAddItem(body) {
    validateFields(body, ['productId', 'quantity']);

    return {
        productId: validateCommerceId(
            body.productId,
            'product ID'
        ),
        quantity: validateQuantity(body.quantity)
    };
}

function validateUpdateItem(body) {
    validateFields(body, ['quantity']);

    return {
        quantity: validateQuantity(body.quantity)
    };
}

module.exports = {
    MAX_QUANTITY,
    MAX_CART_LINES,
    validateId,
    validateCommerceId,
    validateAddItem,
    validateUpdateItem
};
