# MarketHub | Release candidate

MarketHub is a multi-tenant marketplace for the Advanced Database Systems project. This integration candidate connects Lujain’s storefront and Elasticsearch search to Store Access and authenticated commerce. Full-copy acceptance is pending.

## Request and data flow

React and Vite call an Express API on Node.js. Authenticated requests resolve the active account, role, store access and customer link or merchant grant on the server. MySQL InnoDB holds identities, products, stock, orders and payments. Standalone Redis holds carts. An approved first add can create a customer and a scoped link. Adding an item reserves no stock.

Checkout checks the accepted quote against locked products in ascending ID order. One connection commits the order, lines, stock movements, mock card or cash-on-delivery payment and idempotency receipt. Product triggers enqueue index changes in that transaction. Redis cleanup happens separately. Keep the same key for a retry of the same request. Customer history and merchant fulfillment use scoped identities. Composite references bind customer to store and tenant, and link to customer and store. They complement authorization.

## Local setup

Use Node 24 and npm, MySQL 8 with InnoDB and utf8mb4 (labs used 8.0.46 and 8.4.13), standalone Redis 7 and dedicated loopback services. Storefront search uses Elasticsearch 8.15.0. Optional logging uses Elasticsearch and Kibana. Use a clean shell without inherited service variables. From repository root in PowerShell, install both locked dependency trees.

~~~powershell
npm --prefix backend ci
npm --prefix frontend ci
~~~

### Prepare one database

Use a dedicated disposable lab for the fixture steps below. For an independently approved clone, compare existing objects against the migration ledger first. A schema export can already contain migrated objects. Never run fixture scripts against an existing marketplace.

1. Follow the [isolated bootstrap](backend/tests/hardening/environment/README.md) through marker, synthetic schema, checkout and payment seeds, 001 inventory, 002 outbox, 003 checkout requests and 004 payments. Stop before test workloads. Use separate admin and restricted application accounts.
2. Follow [team setup](backend/tests/hardening/team/README.md) for **005–010 only** (merchant order index, identity, analytics grant, product index, session generation and product permissions). Use the guarded installer for 011–016. Files from 003 onward are under [proposed](backend/migrations/proposed/).
3. Before running the installer, follow the [014 checkout preflight](backend/migrations/proposed/014_checkout_cart_revision.md). Confirm 003 is installed, stop checkout writers, verify the backup and ledger, and check for duplicate revisions within each tenant, store and customer. Stop for owner review on duplicates or schema drift. Never delete receipts to force success.
4. Follow the [pre-final lab guide](backend/tests/hardening/pre-final/README.md). On the fresh lab load its events fixture, then run the installer once in `clean` mode for 011 covering index, 012 event synchronization, 013 customer scope, 014 checkout revision uniqueness, 015 inventory adjustment receipts and 016 full event payload comparison. For a verified 014 lab ledger, use `from-014`. Keep the event job and scheduler disabled. Authenticated startup checks 014 and 015. Grant the API SELECT, INSERT and UPDATE on inventory_adjustment_requests. The installer owner must verify 016 separately. Verify the generated digest column, unique key order, receipt counts and order links before startup.
5. Verify constraints and grants, active store, approved enrollment pairs and any merchant/admin accounts. See [customer policy](backend/tests/hardening/customer/README.md). Use the generated lab marker and Redis namespace for guarded runs. For a manual fixture shopper enable store 1 in mh_store_access on a fresh isolated fixture only. Do not pre-enable it for automated provisioning tests.
6. Never use the lab installer on shared data. For shared rollout require owner review, verified backup and restore plan, DDL checksums, orphan and duplicate checks, capacity and lock review, event parity under a writer pause, definer and grant checks, and postflight verification. Stop on partial DDL. Never replay triggers blindly or activate scheduling by default.

### Inventory and events

POST `/api/stores/:storeId/products/:productId/stock` requires a merchant with products:write and an Idempotency-Key of 16–128 letters, digits or `._~-`. Use one random UUID per intended adjustment. Retain the original key and payload on uncertain outcomes. A reused key with a changed delta, product or trimmed reason returns 409. Reauthenticate in the same tab to recover a pending adjustment. Do not issue a fresh key after losing a response. The checkout stock path is separate.

See [the deployment runbook](docs/release/015-016.md) for operator checks, queue reconciliation, rollback and privilege separation. Release readiness requires both the API readiness probe and the DBA postflight.

### Configure and start

Use [the backend template](backend/.env.example) to prepare a private backend/.env locally. Never commit configuration values. Set DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, REDIS_URL, a unique MARKETHUB_REDIS_PREFIX and a random JWT_SECRET of at least 32 bytes. Use a restricted account on the isolated primary. Required switches and example loopback values follow.

~~~dotenv
BIND_HOST=127.0.0.1
PORT=5000
FRONTEND_ORIGIN=http://127.0.0.1:5173
MARKETHUB_IDENTITY_SCHEMA=proposed-v1
CHECKOUT_IDEMPOTENCY_ENABLED=true
~~~

Leave MARKETHUB_CUSTOMER_PROVISIONING_STORES empty unless 013 is verified and enrollment authorized. For the public lab pair only use 1:1. Keep PRODUCT_INDEX_ENABLED, PARTITIONED_EVENTS_ENABLED, REPLICA_ENABLED, MONITOR_DB_ENABLED and MONITOR_REPLICA_ENABLED false until their objects, topology and grants are verified. The browser receives only public configuration. VITE_ENABLE_ACCOUNT_MANAGEMENT is opt-in.

~~~powershell
# Terminal A, repository root
npm --prefix backend start
~~~

~~~powershell
# Terminal B, repository root
$env:VITE_API_URL='http://127.0.0.1:5000'
npm --prefix frontend run dev -- --host 127.0.0.1 --port 5173 --strictPort
~~~

Open http://127.0.0.1:5173. Verify the API in another terminal.

~~~powershell
Invoke-RestMethod http://127.0.0.1:5000/api/health
Invoke-RestMethod http://127.0.0.1:5000/api/ready
~~~

Health checks the process. Readiness probes MySQL identity access and Redis. GET /api/monitoring/dashboard requires an authenticated active admin. Configure separate MONITOR_DB_* access for database metrics. Optional replica browsing needs topology and lag checks. Keep identity, checkout and other authoritative operations on primary.

## Marketplace and search

Use one browser API origin in `VITE_API_URL` (scheme, host and port only). Configure the actual browser origin in `FRONTEND_ORIGIN`. Serve the SPA entry point for direct visits to store, product and account URLs. The directory searches stores. Open a store to search its products. Search needs an explicitly configured Elasticsearch endpoint, an initialized product index and a running synchronization worker. Request logging is optional.

Public reads use `/api/catalog`, including `GET /api/catalog/stores/:storeId/products` for a page and its `/search` suffix for hits and facets. Product management remains under `/api/stores/:storeId/products` with merchant grants. Only active stores with enabled Store Access rows appear. Buyers sign in, return to their product and confirm Add. The backend owns cart state, provisioning, stock checks and checkout totals. Product IDs outside the safe integer range are browse-only.

### Product indexing and optional logs

On a private local cluster set ELASTICSEARCH_URL to http://127.0.0.1:9200 and ELASTICSEARCH_PRODUCT_INDEX to a fresh lowercase lab index in backend/.env. Set MARKETHUB_ELASTIC_LOGGING=true and restart the API for request logs. These optional keys are additional to the template. The client assumes a compatible local endpoint. Keep unauthenticated services isolated. External use requires a security review and authenticated transport.

Verify migration 002, pause product writes during initial load and compare counts. From the repository root run the following in a dedicated terminal. Start the second command only after successful indexing. Use one worker per database.

~~~powershell
Set-Location backend
node scripts/sync-products.js
node scripts/start-product-sync.js
~~~

The outbox survives worker downtime. A fresh rebuild avoids stale documents. Search must filter tenant, store and active products. Logging uses a separate bounded memory queue and may lose records on crash or overflow. In Kibana open Stack Management → Saved Objects → Import and select [the dashboard export](backend/kibana/markethub-logs-dashboard.ndjson). Open MarketHub - System Logs Dashboard, adjust time range and correlate X-Request-ID with request_id in markethub-logs-*.

## Verification and evidence

After installing the locked backend dependencies, run `npm test` inside `backend` or use the root command below. This offline suite covers lab guards, identifiers, fixture contracts and monitoring. It needs no credentials or running services. Database experiments and integration suites require explicit, separate commands on guarded disposable fixtures.

~~~powershell
# From repository root, no service fixtures required
node --test 'frontend/tests/*.test.js'
node --test backend/src/tests/unit.test.js
npm --prefix backend test
npm --prefix frontend run lint
npm --prefix frontend run build
~~~

Use [guarded commerce tests](backend/tests/hardening/environment/README.md), [T04/T05 experiments](backend/tests/hardening/experiments/README.md), [plan measurement](backend/tests/hardening/performance/README.md) and [013 checks](backend/tests/hardening/customer/README.md) on distinct fresh fixtures. The [event evidence](docs/database-evidence/T06/) and [restored-copy measurements](https://github.com/sulieman-tantawi/MarketHub/tree/6f0c886fba2570cb8ad0f383c9fd1c6874c4d0f5/docs/database-evidence) cover specific earlier builds. See the [schema and ERD](https://github.com/sulieman-tantawi/MarketHub/tree/6f0c886fba2570cb8ad0f383c9fd1c6874c4d0f5/docs/schema).

See [the guarded catalog fixture](backend/tests/hardening/team/catalog.md) for live contract checks. Payment is simulated. Live replica routing, shared deployment and final-scale acceptance remain open. Keep the development server local.
