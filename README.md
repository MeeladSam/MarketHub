# MarketHub | Release candidate

MarketHub is a multi-tenant marketplace for the Advanced Database Systems project. It connects a React storefront and Elasticsearch search to authenticated checkout, fulfillment and merchant analytics.

**Full-scale endpoint acceptance passed.** Shared deployment and the full browser demonstration remain pending. Start with the [release checklist](docs/release/FINAL_READINESS.md), [database evidence index](docs/database-evidence/README.md) or [local setup](#local-setup).

## Full-scale endpoint results

Sulieman Tantawi tested [93669fe](https://github.com/sulieman-tantawi/MarketHub/commit/93669fe9a778bbda49f688f70a843ef98b9c1096) on an isolated MySQL 8.0.46 restore with **71,937,558 rows** across eight base tables and migrations through 016. **All 350 requests succeeded** across ten scenarios, with five warmups and 30 measured requests each. All ten P95 targets passed.

| Endpoint | Median (ms) | P95 (ms) | Target (ms) |
|---|---:|---:|---:|
| Storefront Stores | 3.18 | 4.05 | 1000 |
| Storefront Products | 4.94 | 5.75 | 1000 |
| Elasticsearch Search | 7.71 | 11.99 | 2000 |
| Merchant Products | 2.64 | 3.10 | 1000 |
| Inventory Summary | 3.72 | 4.59 | 1000 |
| Inventory Movements | 2.17 | 3.16 | 1000 |
| Merchant Orders | 2.59 | 3.38 | 1000 |
| Analytics Dashboard | 652.49 | 696.53 | 2000 |
| Customer Order History | 1.81 | 2.68 | 1000 |
| Checkout COD | 15.15 | 33.72 | 1000 |

These sequential local API timings exclude browser rendering and concurrent load. Checkout excludes cart and quote preparation. Replica routing was disabled. The [financial checks](docs/database-evidence/final-release/final-financial-integrity.txt) recorded zero mismatches across 35 new COD orders. The [integrity record](docs/database-evidence/final-release/final-integrity.txt) shows stock moving from 612 to 577, 75 processed outbox events and zero pending.

Sulieman published the [report](docs/database-evidence/final-release/README.md) and [samples](docs/database-evidence/final-release/final-benchmark.jsonl) in [7237634](https://github.com/sulieman-tantawi/MarketHub/commit/7237634869491bbbb0a137a689a994d360adda52). The later [cold-login fix](https://github.com/sulieman-tantawi/MarketHub/commit/373664c8e96a34e303542ccddd7ecf33a20e5104) received separate regression checks. The performance figures apply to 93669fe only.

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

Choose one setup path before applying any SQL.

- **Empty application database.** Review the [schema instructions](docs/schema/README.md) before importing the [final DDL](docs/schema/markethub-final-ddl.sql). It includes objects through 016 and the event state row. Provision users, grants and data separately. Do not replay migrations over this export.
- **Disposable test fixture.** Follow the migration sequence below. The guarded installer expects lab markers and synthetic tables.
- **Existing database.** Compare the actual definitions, migration ledger and [001–016 checksums](docs/release/migrations.sha256) on an approved restore first. Never load fixtures into an existing marketplace. Follow the [deployment gates](#remaining-release-gates).

The physical model has 19 tables, 145 columns and 19 foreign keys. Open the [ERD PDF](docs/schema/markethub-final-erd.pdf) or [zoomable SVG](docs/schema/markethub-final-erd.svg) and use the [metadata](docs/schema/schema-metadata.json) for column details. The diagrams show physical references. Application authorization is enforced separately.

### Migrations 001–016

| Stage | Changes in order | Fixture instructions |
|---|---|---|
| 001–004 | Inventory movements, product outbox, checkout requests, payments | [Isolated bootstrap](backend/tests/hardening/environment/README.md) through the marker, schema, seeds and 004. Stop before test workloads. Keep administrator and application accounts separate. |
| 005–010 | Merchant order index, identities, analytics permission, product index, session generation, product permissions | Follow [team setup](backend/tests/hardening/team/README.md) for 005–010 only. |
| 011–014 | Events covering index, event synchronization, customer scope, unique checkout revision | Complete the [014 preflight](backend/migrations/proposed/014_checkout_cart_revision.md) first. The [guarded installer](backend/tests/hardening/pre-final/README.md) handles 011–016 together. |
| 015–016 | Inventory adjustment receipts and full event payload comparison | The same installer completes both steps. Verify grants, definer and [postflight checks](docs/release/postflight.sql) against the [015–016 runbook](docs/release/015-016.md). |

Files 001–002 are in [migrations](backend/migrations/) and 003–016 in [proposed](backend/migrations/proposed/). Before 014, verify the backup, ledger and 003, stop checkout writers and check for duplicate revisions within each tenant, store and customer. Stop for owner review on duplicates, partial DDL or drift. Never delete receipts to force success.

Load the events fixture only on a fresh lab. Use `clean` for that lab or `from-014` for a verified 014 lab ledger. Keep the scheduled job and scheduler disabled. Check the digest column, key order, receipt counts and order links. Startup checks 014 and 015. Grant the API SELECT, INSERT and UPDATE on `inventory_adjustment_requests`. The installer owner verifies 016 separately.

Verify grants, active stores, approved enrollment pairs and any merchant or admin accounts against the [customer policy](backend/tests/hardening/customer/README.md). Use the generated lab marker and Redis namespace for guarded runs. Only enable store 1 in `mh_store_access` for a manual fixture shopper on a fresh isolated lab. Leave it disabled for automated provisioning tests.

### Inventory and events

POST `/api/stores/:storeId/products/:productId/stock` requires a merchant with products:write and an Idempotency-Key of 16–128 letters, digits or `._~-`. Use one random UUID per intended adjustment. Retain the original key and payload on uncertain outcomes. A reused key with a changed delta, product or trimmed reason returns 409. Reauthenticate in the same tab to recover a pending adjustment. Do not issue a fresh key after losing a response. The checkout stock path is separate.

See [the deployment runbook](docs/release/015-016.md) for operator checks, queue reconciliation, rollback and privilege separation. Release readiness requires both the API readiness probe and the DBA postflight.

### Configure and start

Use [the backend template](backend/.env.example) to prepare a private backend/.env locally. Never commit configuration values. Set DB_HOST, DB_PORT, DB_NAME, DB_USER, DB_PASSWORD, REDIS_URL, a unique MARKETHUB_REDIS_PREFIX and a random JWT_SECRET of at least 32 bytes. Use a restricted account on the isolated primary.

#### MySQL authentication

The backend [manifest](backend/package.json) and [lockfile](backend/package-lock.json) pin `mysql2` **3.27.0**. A fresh `caching_sha2_password` login over plain TCP can fail with `PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED` even when a warm login succeeds.

For a trusted isolated connection, obtain the verified server **public** PEM from the database owner. Set `DB_SERVER_PUBLIC_KEY_FILE` to its absolute path in the backend environment and restart after key rotation. The [primary pool](backend/src/config/database.js) and [lab guard](backend/tests/hardening/environment/lab-guard.js) use the same [key loader](backend/src/config/mysql-auth.js). An empty setting leaves the driver defaults in place. Never enable unverified key retrieval. Pinning protects the password exchange only. Verify transport protection and each replica, monitoring or standalone client separately.

#### Local service settings

Required switches and example loopback values follow.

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

Use [guarded commerce tests](backend/tests/hardening/environment/README.md), [T04/T05 experiments](backend/tests/hardening/experiments/README.md), [plan measurement](backend/tests/hardening/performance/README.md), [013 checks](backend/tests/hardening/customer/README.md) and the [catalog fixture](backend/tests/hardening/team/catalog.md) on distinct fresh fixtures.

The [release record](docs/release/FINAL_READINESS.md) documents 290 passing runner entries, including parent tests and a focused MySQL 8.4 subset. The [historical database evidence](docs/database-evidence/README.md) separates Sulieman’s earlier experiments from the final endpoint results. Its archived scripts are for research on disposable copies only.

## Remaining release gates

- **Evidence sign-off.** The original `product-worker.log` is pending from Sulieman. The other 13 entries in the [final manifest](docs/database-evidence/final-release/SHA256SUMS) match. Preserve the missing file’s checksum until the original is recovered and verified.
- **Deployment.** Obtain owner approval and a tested restore point. Review capacity, locks, scope orphans and duplicate receipts. Reconcile event payloads with writers paused, verify the queue, definer and grants, then check API readiness and database postflight. Keep scheduling off. Test cold authentication before opening traffic. Live replica routing still requires separate validation.
- **Demonstration.** Capture full-copy browser timings, buyer and merchant journeys and a denied operation. Payment is simulated. Keep the development server local.
