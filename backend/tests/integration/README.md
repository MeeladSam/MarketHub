# Checkout database integration test

Run against a disposable local schema whose name starts with `markethub_test_`. Copy the definitions of `tenants`, `stores`, `customers`, `products`, `orders`, and `order_items` from the course database using a schema-only dump. Load `checkout-fixture.sql` before the inventory and outbox migrations so setup inserts do not appear in the test outbox.

Apply `001_inventory_movements.sql`, `002_product_sync_outbox.sql` and `proposed/003_checkout_requests.sql` to the disposable schema. Connect with a test-only account that can read that schema, insert orders, lines and inventory movements, update product stock, and read, insert and update checkout requests. Recreate fresh fixtures between runs.

```powershell
node --env-file=backend/.env --test --test-timeout=12000 backend/tests/integration/checkout-inventory.test.js
```

The tests exercise real MySQL transactions. Failure injection exists in the test file, including a simulated deadlock and lost commit acknowledgement. The last-unit contention and the inventory adjustment use separate connections.

`CHECKOUT_IDEMPOTENCY_ENABLED=true` requires clients to send an `Idempotency-Key` of 16–128 URL-safe ASCII characters for each new logical checkout. Replays with the same authenticated scope and normalized payload return the stored result. A changed payload using that key returns 409. Keep the key when retrying an uncertain result. The SQL migration is proposed for team review. Apply it before enabling the flag on an approved deployment. The flag is off by default.
