# First-cart enrollment and customer integrity · 013

## Activation and policy

Keep MARKETHUB_CUSTOMER_PROVISIONING_STORES unset by default. Set it on the **server** to a comma-separated list of approved tenant:store pairs (example for this lab only: 1:1,2:2). This is a public enrollment policy for authenticated active customers in those specific stores. Never opt a restricted or invitation-only store in. The primary store must match the configured tenant and mh_store_access must also be active. Existing valid links keep their prior access. No merchant rights change. Verify the pair list, profile defaults, and rollout with the team.

GET returns an empty cart for an eligible newcomer without writing a customer. Only POST /api/cart/:storeId/items can provision. Supply productId and integer quantity 1–99. A new customer requires an active scoped product with sufficient stock at the check. No reservation occurs. Checkout rechecks price and stock. A current account lock serializes enrollment. Store and product shared locks cover the SQL decision. A competing valid link is reused. A new customer and its link commit on the same connection. The account name is split at the first word, with the rest used as surname and an empty surname for single names. Oversized components require profile correction. Tenant country is an initial default, not a verified delivery address. A store email conflict returns 409 for verified support. Never infer ownership from an email.

Redis updates follow SQL commit. A failure can leave a valid link with an empty cart. Repeat the same logical operation with the same Idempotency-Key (16–100 alphanumerics, underscores or hyphens). A Lua receipt scoped to account/store/key for up to 600 seconds or the shorter cart TTL prevents a repeated increment and rejects a changed payload. The UI reuses the key after transient errors while the form remains mounted. Without a key each add still increments. Check the cart after a reload, eviction or expiry. Existing cart revisions, checkout receipts and cleanup are independent.

## Fresh disposable demo

Use a clean PowerShell session, Node 24 and npm ci in backend and frontend. Generate three **different** disposable fixtures via ../environment/README.md, stopping after the Redis sentinel and the initial 001–004 grants. Use distinct lab IDs, isolated loopback ports, random strong credentials and DB 13 on a dedicated Redis. Never use existing marketplace data. For each new fixture, have its lab owner apply proposed 005 through 010 in order, then 013 and 014. Leave the independent events scripts 011/012 alone. Do not enable scheduled jobs.

For the integrity fixture only, insert this historical link **before** applying 013:

    INSERT INTO mh_store_access(store_id) VALUES (1),(2);
    INSERT INTO mh_accounts(id,email,full_name,password_hash)
      VALUES (1,'existing@example.invalid','Fixture','not-a-login');
    INSERT INTO mh_customer_links VALUES (1,1,1);

The enrollment and browser fixtures start with zero links and zero access rows. Keep customer 1, customer 2, order 241 and the fixture products. The SQL integrity demo rolls back all test DML. The other two consume their fixtures. For a separate negative migration rehearsal, use a fourth disposable fixture with (1,1,2) instead of (1,1,1). Expect error 3819 on the preflight table and no new permanent indexes or constraints.

Grant the restricted fixture account SELECT, INSERT, UPDATE, DELETE on the four mh_ tables, stores, customers, products, orders, order_items, payments, inventory_movements, checkout_requests and product_sync_outbox, using exact table grants only. Retain SELECT on tenants and the guard marker. Grant only SELECT on performance_schema.data_locks and performance_schema.data_lock_waits for the concurrency demonstration. Keep credentials outside source control. Runtime deployment needs no lab grant escalation. Browser testing requires MARKETHUB_BROWSER_PACKAGE pointing to playwright-core and CHROME_EXECUTABLE pointing to a local browser.

Use one private env file per fixture, with exactly these nine NAME=value lines and no quotes, blank lines, comments or shell syntax. Generate JWT_SECRET as a fresh 64-character random hex value. The other values come from the bootstrap.

    DB_HOST=127.0.0.1
    DB_PORT=<lab-port>
    DB_NAME=<generated-schema>
    DB_USER=<generated-user>
    DB_PASSWORD=<generated-password>
    MARKETHUB_LAB_ID=<lab-id>
    MARKETHUB_LAB_SERVER_UUID=<server-uuid>
    JWT_SECRET=<random-hex>
    MARKETHUB_TEST_REDIS_URL=<authenticated-loopback-url-ending-in-/13>

From the repository root with no inherited service settings, replace paths with your own private fixture files:

    powershell -NoProfile -ExecutionPolicy Bypass -File backend/tests/hardening/customer/demo.ps1 -IntegrityEnv C:\Lab\fk.env -ProvisionEnv C:\Lab\new.env -BrowserEnv C:\Lab\web.env

Omit BrowserEnv for SQL and HTTP only. The runner verifies endpoints, UUID, account grants and both markers. Each new component uses a unique key prefix. Expected results per engine are 11 passing entries in each suite (one parent and ten children), error codes 1452 and 1451, eight waiting threads, eight HTTP 200s, one valid link, quantity eight, and no orphans. The SQL failure injection intentionally prints a generic cart error. Browser output confirms two orders and history. Product IDs come from the fixture until real storefront integration.

After the run, stop only your generated lab project using the cleanup step in ../environment/README.md. For native installations stop only the dedicated instances and retire their data directories and private files according to your lab process. Never clear a shared Redis or reuse a consumed fixture.

## Deployment review

Review preflight.sql on an authorized copy. Compare types, collations, all foreign keys and unique keys, duplicate and orphan counts, existing equivalent indexes, open metadata locks, free space and replication capacity. Confirm customers supports the supplied profile columns and unique (store_id,email). Check the 006 link keys (account_id,store_id) and (store_id,customer_id). Stop on schema drift, duplicates or scope errors. Do not automatically fix historical records.

Apply 013 with a fail-fast mysql batch session and checks enabled. Plan a controlled writer pause, backup, test restore and metadata-lock window. Expect full validation of customers and new indexes. The three ALTER statements commit separately. On interruption, leave automatic enrollment off, compare actual definitions and tracking with preflight.sql, and have the DBA approve only missing steps. Never blindly replay or renumber deployed files. Record 013 with its reviewed checksum after all post-checks. If an earlier lab prototype already created equivalent constraints, reconcile its history separately or provision a fresh lab. Disable automatic enrollment for application rollback and preserve links. Do not drop constraints or reassign customers to suppress errors.
