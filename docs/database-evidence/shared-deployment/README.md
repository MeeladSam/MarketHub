# MarketHub — Shared Database Deployment

- Operator: Sulieman Tantawi
- Deployment date: 2026-12-31
- Validated revision: a29dc313704527553a62baa5c9a541286154fe32
- Target database: shopdb_full
- Primary: MySQL 8.0.46
- Replica: MySQL 8.4.11
- Status: Schema migration and maintenance completed

## Backup and recovery rehearsal

- Pre-upgrade logical backup: approximately 2.2 GiB compressed.
- Backup creation: 65 seconds.
- Gzip and SHA-256 integrity verified.
- Full isolated restore: 1606 seconds.
- All ten original table counts matched.
- Migrations rehearsed on a network-isolated MySQL 8.0.46 server.
- All 19 table definitions matched after correcting the client
  character set to utf8mb4.
- All nine rehearsal postflight checks passed.

## Actual shared deployment

Existing migrations 001 and 002 were verified and preserved.
Migrations 003 through 016 were applied in numeric order.

Shared writer accounts were temporarily locked.
The original backup binlog position was verified unchanged before
migration. Binary logging and GTID replication remained enabled.

The partitioned events table was backfilled in 88 batches:

- Source events: 43,999,992
- Partitioned events: 43,999,992
- Replica partitioned events: 43,999,992
- Backfill duration: 943 seconds
- Missing or differing payloads: 0
- Target-only events: 0

All four historical reconciliation windows passed in both directions.

## Final schema

| Object | Count |
|---|---:|
| Tables | 19 |
| Columns | 145 |
| Foreign keys | 19 |
| Triggers | 5 |
| Stored procedures | 1 |
| Scheduled events | 1 |

All 19 table definitions matched the canonical final DDL, ignoring
only AUTO_INCREMENT counter values. All nine migration postflight
flags passed.

## Original dataset

| Table | Exact rows |
|---|---:|
| tenants | 180 |
| stores | 200 |
| products | 60001 |
| customers | 1500001 |
| orders | 6000000 |
| order_items | 14395922 |
| payments | 5975940 |
| events | 43999992 |
| inventory_movements | 0 |
| product_sync_outbox | 2 |

All original table counts were preserved at the deployment checkpoint.
The eight core dataset tables contained 71,932,236 rows.

## Replication

- Primary GTID set successfully executed by the replica.
- Replica IO thread: running.
- Replica SQL thread: running.
- Final replication lag: zero seconds.
- IO and SQL errors: zero.
- Replica super-read-only protection retained.

## Application readiness

The integrated application was temporarily composed on a loopback
ephemeral port using the existing non-root team database account.

- Health: HTTP 200.
- Readiness: HTTP 200.
- Store directory: HTTP 200, no unprovisioned stores exposed.
- Unprovisioned store products: HTTP 404, as required by access policy.
- All 60,001 products remained queryable through SQL.
- No new binlogged changes during the read-only smoke test.

The four shared writer accounts were unlocked after operator
confirmation. The original global event scheduler setting was
restored. The partitioned event synchronization job remains disabled.

## Scope and remaining runtime configuration

This record confirms the shared schema upgrade, application readiness,
replication and maintenance exit. It does not claim a full shared
application traffic cutover.

Store enrollment, application identities, merchant grants, Redis
namespace, search indexing and scheduled synchronization require
separate approved runtime configuration.

The shared database contains no copied demo identities or demo orders.
Full browser and transactional acceptance evidence belongs to the
separate isolated restored dataset.

The MySQL BINARY expression deprecation warnings were non-fatal.
Applied migrations were not modified.

Backups, passwords and private connection configuration remain
outside Git. Published evidence is restricted to selected validation
outputs. The primary server UUID is redacted from copied logs.
