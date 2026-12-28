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
- `POST /api/stores/:storeId/checkout` requires `Idempotency-Key` and `{ shippingCity, shippingCountry, cartFingerprint, payment }`. The API field `cartFingerprint` is the opaque signed quote returned by the quote endpoint. It binds the customer/store scope, canonical cart contents and revision, authoritative prices, currency and payable total. Send it back unchanged. A current store locking read and product locks protect the comparisons through commit. The server uses the existing JWT secret for a domain-separated signature. All API instances should use the same secret.
- A `409` with `code: "STALE_QUOTE"` means no purchase was saved. Fetch a new quote, show it and wait for explicit submission. Availability and idempotency conflicts have their own messages. A replay of an already committed request uses its original fingerprint, payment method, shipping and key. The server returns its receipt before reading the cart or repricing the order, also for a committed receipt from the previous quote format. Enable `CHECKOUT_IDEMPOTENCY_ENABLED=true` after approvals and the required migrations.
- `GET /api/stores/:storeId/customer-orders[/:orderId]`.
- `GET /api/stores/:storeId/merchant-orders[/:orderId]` and `PATCH /api/stores/:storeId/merchant-orders/:orderId/status` with `{ expectedStatus, status }`.

Redis and MySQL are separate. Cleanup runs only after MySQL commit and a failure leaves the order saved. Unconfigured application instances expose no authenticated order routes.

Payment checkout requires proposed migrations 003 and 004 plus the existing inventory/outbox migrations. For COD, send `payment: { method: "cod" }`. For the mock card path send `payment: { method: "mock_card", card: { holder, number, expiration, cvv } }` using demo data only. The approved fixture is `4242424242424242` and the declined fixture is `4000000000000002`. The expiry is MM/YY in a current or future month and the demo CVV is 3 or 4 digits. An initial checkout returns a payment summary and keeps order status pending. The scoped receipt supports replay without charging again.

New orders progress pending → confirmed → processing → shipped → delivered. The existing `orders:fulfill` grant controls status changes. For COD delivery, send `{ expectedStatus: "shipped", status: "delivered", cashCollected: true }` only after actual collection. Order and payment are updated in the same MySQL transaction. Legacy orders retain their existing workflow and payment records.
