# Authenticated order endpoints

The application composition root can install the routes using the existing dependency-injected session/cart design. Use `app.createApp(orderDependencies)`. The dependencies must include:

- `sessionService` from Bana’s `createSessionService`, using the same live session repository as login.
- `userRepository.findById(userId)` for Bana’s active account and role middleware.
- `tenantService` from `createTenantService(tenantRepository)`. Merchant reads use `orders:read` and state changes require the proposed explicit `orders:fulfill` grant.
- `customerIdentityRepository.findCustomerScope(accountId, storeId)`. Return `{ tenantId, storeId, customerId }` with numeric IDs from a persisted, authorized account-to-course-customer mapping, or null. A login account ID is not assumed to be a course customer ID.
- `cartService` from Bana’s `createCartService`. Checkout uses `getCart(accountId, storeId)`. The production composition must also mount Bana’s existing login and cart routers for the browser workflow.
- Optional `cartCleanup.getSnapshot(accountId, storeId)` returns `{ storeId, items, revision }` from one atomic Redis snapshot. `cartCleanup.removePurchasedIfUnchanged({storeId, accountId, orderId, revision, items})` must be atomic, verify the revision, and be idempotent per order. Every cart mutation must advance the revision, including remove/re-add of the same quantity. The adapter must perform equivalent store access checks to the existing cart service. Until it is supplied, checkout keeps the cart and returns `cartCleanup: "pending"`.

All routes require the existing Bearer token. The store route parameter is a selection checked by the trusted service. Scope and prices are server-side.

- `POST /api/stores/:storeId/checkout/quote` requires no checkout body. It returns current server prices and a cart fingerprint.
- `POST /api/stores/:storeId/checkout` requires `Idempotency-Key` and `{ shippingCity, shippingCountry, cartFingerprint }`. It books the quoted product set once per key, and an already committed result can be replayed without reading the cart. Refresh the quote on a stale-cart 409. Enable `CHECKOUT_IDEMPOTENCY_ENABLED=true` only after approving and applying the proposed migration.
- `GET /api/stores/:storeId/customer-orders[/:orderId]`.
- `GET /api/stores/:storeId/merchant-orders[/:orderId]` and `PATCH /api/stores/:storeId/merchant-orders/:orderId/status` with `{ expectedStatus, status }`.

Redis and MySQL are separate. Cleanup runs only after MySQL commit and a failure leaves the order saved. Unconfigured application instances expose no authenticated order routes.
