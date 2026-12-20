# Pre-final integration lab

Use a dedicated MySQL instance and standalone Redis on unused loopback ports. Start with the [guarded lab bootstrap](../environment/README.md) for synthetic tables, markers and 001–004, then use the DBA steps in [team setup](../team/README.md) for 005–010. Defer 011–016 to this installer. On a fresh synthetic schema load [events-fixture.sql](events-fixture.sql) as the isolated owner and leave 013 to the installer. Never use fixture DDL to create or replace an existing marketplace events table.

Authenticated checkout requires 014 after 003. Complete the [014 preflight](../../../migrations/proposed/014_checkout_cart_revision.md) before installation. Stop writers, verify backup and ledger, and resolve duplicate revisions or existing untracked objects with the owner before proceeding. Keep historical receipts.

Run the isolated owner command from a WSL/Linux checkout with LF line endings. Use a private MySQL option file, generated schema name, marker token and matching server UUID. Invoke a single installer at a time. The option file must target the verified disposable instance.

    bash backend/tests/hardening/pre-final/apply-lab.sh /path/to/private.cnf "$DB_NAME" "$MARKETHUB_LAB_ID" "$MARKETHUB_LAB_SERVER_UUID" clean

Use `clean` for 011–016. For a populated lab with a verified 011–014 ledger, use `from-014`. It requires recorded checksums, the composite references and the 014 index before adding 015 and 016. The older `upgrade` mode handles externally installed 013 by inspecting its references and processing the remaining steps. Local ledgers from the former five-column event fixture need a fresh lab with full event columns. Never change shared tables to fit a test. Require global scheduling OFF for the lab and leave the job DISABLED. Verify the digest column, unique key order, receipt counts and order links before startup.

For new changes the installer records the exact file hash and incomplete status before starting DDL, refuses a partial or changed migration and skips verified applied entries. The ledger is for the lab only. Never replace a deployment ledger. After a partial migration inspect actual DDL and either repair deliberately with the DBA or recreate the disposable fixture. Do not blindly replay 012. Confirm the job status is DISABLED.

The app uses SELECT on events_partitioned and SELECT, INSERT, UPDATE on inventory_adjustment_requests. The focused SQL regression additionally needs SELECT, INSERT and DELETE on events, SELECT, INSERT, UPDATE and DELETE on events_partitioned, SELECT and DELETE on events_sync_queue, SELECT on events_sync_state and EXECUTE on this schema's sync_partitioned_events procedure. These test grants are not for application deployment. The installer owner, not the test account, verifies scheduler metadata. The market regression uses MARKETHUB_TEST_EVENT_SYNC=1 to insert source rows and check the scoped dashboard and pruning after a manual sync.

## Application startup and shutdown

Run npm ci in backend and frontend. From the checkout root, with a fresh guarded env file containing the database connection, lab marker, UUID, private Redis URL and JWT secret:

    node --env-file=PATH_TO_PRIVATE_LAB_ENV backend/tests/hardening/pre-final/start-lab.cjs 15400 15401

In PowerShell use --env-file="C:\path\lab.env". In Bash use --env-file="/path/lab.env". Verify the shell has no inherited DB_ or MARKETHUB_ overrides. Use a local admin to enable store 1 in mh_store_access for fixture shopping. The launcher checks MySQL and Redis, selects fixture enrollment scope 1:1, starts the backend, waits for readiness and starts Vite. Press Ctrl+C to stop its two children, then stop only the dedicated MySQL and Redis instances using the bootstrap's cleanup instructions. MARKETHUB_STARTUP_CHECK=1 starts, verifies and stops both child processes. Serving an unlinked shopper with the production server requires an explicit approved tenant:store list and migration 013.

## Shared deployment review

Use the independently approved release process with your own migrations ledger. Review source and target events IDs, DDL, column order and types, constraints, initial row parity, writer pause, trigger and procedure definer, EVENT grants, metadata locks, disk and replica lag. Stop on drift. Confirm 011's additional index and 013's checksum and constraints. Reconcile source and target under a controlled writer pause before installing 012. Verify by stable ID and occurred_at and compare payloads. Install the trigger, run manual bounded batches, check parity and queue/state on primary, and keep scheduling off. See the [015–016 runbook](../../../../docs/release/015-016.md). CALL uses a standalone autocommit session and a server-wide named lock. Do not call inside an application transaction. Require append-only source semantics.

## Evidence and optional services

Pinned evidence from 2ccda7e is in docs/database-evidence/T06. The focused events.test.js checks an independent guarded MySQL/Redis fixture via node --env-file=PATH --test backend/tests/hardening/pre-final/events.test.js. It consumes events. Use a fresh schema and run history.test.js separately on the drained disposable fixture to check historical drift. See the customer demo for browser and SQL examples. Replica browsing remains optional and authoritative reads use primary.

The optional worker and logging middleware were integrated in f9dbabd. See the [root setup](../../../../README.md) for the explicit logging switch and separate worker commands. The launcher does not provision Elasticsearch or Kibana.
