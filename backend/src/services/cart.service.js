const {
    validateId,
    validateAddItem,
    validateUpdateItem
} = require('../utils/cart.validation');

class CartError extends Error {
    constructor(message, statusCode = 400) {
        super(message);
        this.name = 'CartError';
        this.statusCode = statusCode;
    }
}

function createCartService(
    cartRepository,
    accessRepository
) {
    if (
        !accessRepository ||
        typeof accessRepository.canAccessStore !== 'function' ||
        typeof accessRepository.productExistsInStore !== 'function'
    ) {
        throw new Error('Invalid cart access repository');
    }

    async function requireAccess(userId, storeId, intent) {
        if (!userId) {
            throw new CartError(
                'Authentication required',
                401
            );
        }

        const user = validateId(userId, 'user ID');
        const store = validateId(storeId, 'store ID');

        const allowed =
            await accessRepository.canAccessStore(
                user,
                store
            );

        if (allowed !== true) {
            if (intent === 'read' && await accessRepository.canStart?.(user, store)) {
                return { storeId: store, empty: true };
            }
            if (intent === 'add' && accessRepository.provision) {
                return { storeId: store, userId: user, provision: true };
            }
            throw new CartError(
                'Store access denied',
                403
            );
        }

        return {
            userId: user,
            storeId: store
        };
    }

    async function requireProduct(storeId, productId) {
        const exists =
            await accessRepository.productExistsInStore(
                storeId,
                productId
            );

        if (exists !== true) {
            throw new CartError(
                'Product not found in this store',
                404
            );
        }
    }

    async function buildCart(storeId, userId) {
        const items = await cartRepository.getCart(
            storeId,
            userId
        );

        return {
            storeId,
            items,
            totalItems: items.reduce(
                (total, item) => total + item.quantity,
                0
            )
        };
    }

    async function getCart(userId, storeId) {
        const context = await requireAccess(userId, storeId, 'read');
        if (context.empty) return { storeId: context.storeId, items: [], totalItems: 0 };

        return buildCart(
            context.storeId,
            context.userId
        );
    }

    async function addItem(userId, storeId, body, generation, requestKey) {
        const context = await requireAccess(userId, storeId, 'add');
        const data = validateAddItem(body);
        if (requestKey !== undefined && !/^[a-zA-Z0-9_-]{16,100}$/.test(requestKey)) {
            throw new CartError('Invalid cart request key');
        }
        if (context.provision) {
            await accessRepository.provision(context.userId, context.storeId, data.productId, generation, data.quantity);
        } else {
            await requireProduct(context.storeId, data.productId);
        }

        // Provisioning has committed. Retrying with the same key covers an ambiguous Redis response.
        let result;
        try {
            result = await cartRepository.addItem(
                context.storeId, context.userId, data.productId, data.quantity, requestKey
            );
        } catch {
            throw new CartError('Cart unavailable. Retry the same request.', 503);
        }
        if (Number(result) === -2) throw new CartError('Cart request key already used', 409);
        if (Number(result) === -3) throw new CartError('Cart cannot contain more than 100 distinct products', 409);

        if (Number(result) === -1) {
            throw new CartError(
                'Maximum product quantity exceeded',
                409
            );
        }

        try {
            return {
                message: 'Product added to cart',
                cart: await buildCart(context.storeId, context.userId)
            };
        } catch {
            throw new CartError('Cart unavailable. Retry the same request.', 503);
        }
    }

    async function updateItem(
        userId,
        storeId,
        productId,
        body
    ) {
        const context = await requireAccess(
            userId,
            storeId
        );

        const product = validateId(
            productId,
            'product ID'
        );

        const data = validateUpdateItem(body);

        await requireProduct(
            context.storeId,
            product
        );

        const result = await cartRepository.updateItem(
            context.storeId,
            context.userId,
            product,
            data.quantity
        );

        if (Number(result) === 0) {
            throw new CartError(
                'Product not found in cart',
                404
            );
        }

        return {
            message: 'Cart quantity updated',
            cart: await buildCart(
                context.storeId,
                context.userId
            )
        };
    }

    async function removeItem(
        userId,
        storeId,
        productId
    ) {
        const context = await requireAccess(
            userId,
            storeId
        );

        const product = validateId(
            productId,
            'product ID'
        );

        const result = await cartRepository.removeItem(
            context.storeId,
            context.userId,
            product
        );

        if (Number(result) === 0) {
            throw new CartError(
                'Product not found in cart',
                404
            );
        }

        return {
            message: 'Product removed from cart',
            cart: await buildCart(
                context.storeId,
                context.userId
            )
        };
    }

    async function clearCart(userId, storeId) {
        const context = await requireAccess(
            userId,
            storeId
        );

        await cartRepository.clearCart(
            context.storeId,
            context.userId
        );

        return {
            message: 'Cart cleared successfully',
            cart: await buildCart(
                context.storeId,
                context.userId
            )
        };
    }

    return {
        getCart,
        addItem,
        updateItem,
        removeItem,
        clearCart
    };
}

module.exports = {
    CartError,
    createCartService
};