# Composed integration checks

Use a separate disposable MySQL instance and standalone Redis instance per operator.
No default credentials, shared data, external replicas or search services are required.
Use Node 24 with npm ci in each package. Start from ../environment/README.md and
schema.sql. Keep secrets outside Git. Verify the instance UUID, loopback port, generated
schema, restricted account and matching SQL and Redis markers with ../environment/lab-guard.js.
Use an empty process environment for service settings before loading the private file.
Never point these tests at staging. The suites insert data and deliberately inject failures.

On a fresh synthetic fixture apply 001 and 002 then proposed
003 through 010 in numeric order as the isolated owner.
Keep two historical payment attempts for order 241.

Install ../pre-final/events-fixture.sql and use
../pre-final/apply-lab.sh in clean mode to apply 011-016.
Keep the event scheduler disabled.

Give the application restricted DML on the fixture tables,
including the four mh_ identity tables and
SELECT, INSERT, UPDATE on inventory_adjustment_requests.

For the event regression grant SELECT, INSERT, DELETE on events;
SELECT, INSERT, UPDATE, DELETE on events_partitioned;
SELECT, DELETE on events_sync_queue; SELECT on events_sync_state;
and EXECUTE on sync_partitioned_events.

These additional event mutation grants are for disposable
regression fixtures, not production application accounts.

Use MARKETHUB_TEST_REDIS_URL with the guarded isolated DB 13.
Set MARKETHUB_TEST_EVENT_SYNC=1 for the event synchronization
checks.

For the positive collector test set MONITOR_DB_ENABLED=true and MONITOR_DB_HOST,
MONITOR_DB_PORT, MONITOR_DB_SCHEMA to the same verified instance. Use a separate
MONITOR_DB_USER and MONITOR_DB_PASSWORD. Only on a single-purpose lab grant PROCESS
and SELECT on performance_schema.global_status, data_lock_waits,
events_statements_summary_by_digest, events_statements_histogram_global and
events_transactions_summary_global_by_event_name. Never give PROCESS to the app user.

Run separately from repository root with NODE_ENV=test. Use fresh fixtures per run.
The browser check now requires migration 013 and INSERT on customers. See ../customer/README.md. It also requires MARKETHUB_BROWSER_PACKAGE pointing to playwright-core,
CHROME_EXECUTABLE, the frontend dependencies and a separate schema.

    node --env-file=<private-file> --test backend/tests/hardening/team/operations.test.js
    node --env-file=<private-file> --test backend/tests/hardening/team/sessions.test.js
    node --env-file=<private-file> --test backend/tests/hardening/team/market.test.js
    node --env-file=<browser-file> backend/tests/hardening/bana/browser-smoke.cjs

## Store Access and Merchant Orders

For the combined HTTP test, follow the [full lab setup](../../../../README.md#prepare-one-database)
through 016 on a fresh synthetic schema with the checkout and payment seeds. Use the
[pre-final installer](../pre-final/README.md) in `clean` mode with an LF checkout,
the pre-final event fixture and the event job disabled. Do not pre-load merchant orders, accounts, access rows or grants.
Give the restricted lab account the fixture DML described above. Use a private
environment file with the loopback connection, lab identity, matching Redis DB 13
sentinel, `MARKETHUB_TEST_REDIS_URL` and a disposable JWT secret. From the repository
root in Linux with the backend dependencies installed and `LAB_ENV` set to its path, run the following command.

    env -i HOME="$HOME" PATH="$PATH" NODE_ENV=test node --env-file="$LAB_ENV" --test backend/tests/hardening/team/store-access.test.js

The test inserts synthetic data and uses real login, admin and merchant routes.
The authoritative permission rows are in `mh_store_grants`. Admin grants add to the
selected merchant/store pair. Revocation removes that pair's permissions only.
The next authorization check uses the current grants, even on an existing session.
A request already admitted before revocation may finish.

| Store grants | List and details | Valid status change |
| --- | --- | --- |
| None | 403 | 403 |
| `orders:read` | 200 | 403 |
| `orders:fulfill` | 403 | 200, only `id` and `status` |
| Both | 200 | 200 with details |

The test checks unchanged commerce state on denied writes and accepts either valid
serial outcome of a grant racing a revoke. It is separate from the offline `npm test` suite and
the Store Access repository tests, which recreate their own dedicated test tables.
Never run those DDL fixtures on the combined schema.

## Merchant index cost

Use a new guarded lab with 005. As lab owner prepare empty copies:

    CREATE TABLE mh_write_base LIKE orders;
    ALTER TABLE mh_write_base DROP INDEX idx_orders_merchant_recent;
    CREATE TABLE mh_write_candidate LIKE orders;

Grant CRUD on both copies and read access to mysql.innodb_index_stats only in that lab.
Run node --env-file=<private-file> backend/tests/hardening/team/write-cost.js.
The harness alternates order and records four trials of 16 autocommit statements of
50 rows per operation. Compute median and nearest-rank p95 per engine, operation and
table, plus 1000 * samples / summed milliseconds for serial statements per second.
Storage is allocated secondary index pages before writes. Clones omit triggers and FKs.

For each copy substitute the table identifier from the fixed pair. Capture one EXPLAIN
ANALYZE of this read, then run it seven times and compare digest deltas:

    SELECT id,order_number,total,status,created_at FROM mh_write_base
    WHERE tenant_id=1 AND store_id=1 ORDER BY created_at DESC,id DESC LIMIT 21;

This isolates first-page access. It excludes payment joins, authentication and HTTP.
Use rank.sql for exploratory cumulative time only. For final rankings take snapshots
of all digests before and after representative application traffic, dropping LIMIT first.
Subtract counters by schema and digest, recalculate means and remove instrumentation,
setup and direct test assertions. Validate against route traces including prepared calls.
Never feed captured SQL blindly into EXPLAIN ANALYZE. Reconstruct and review SELECTs
without locks or side effects. Use static EXPLAIN for writes.


## F04 browser regression

Use a guarded disposable lab with migrations 001-016,
frontend dependencies, and an external Playwright installation.

Set MARKETHUB_BROWSER_PACKAGE to the playwright-core directory.
Install its compatible Chromium or set CHROME_EXECUTABLE.

Set MARKETHUB_BROWSER_EVIDENCE to a private evidence directory.

    node backend/tests/hardening/bana/f04-inventory-browser.cjs

The test uses unique synthetic merchant and product fixtures.
It intentionally simulates a lost HTTP response after commit.
It checks same-tab refresh, idempotent replay and definitive
business rejection against actual database state.

Expected final output: ALL 5 F04 BROWSER CHECKS PASSED.

See docs/database-evidence/F04-F05/README.md for results
and deployment limitations.
