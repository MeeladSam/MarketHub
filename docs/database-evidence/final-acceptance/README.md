# MarketHub Final Acceptance

- Operator: Sulieman Tantawi
- Validation date: 2026-12-31
- Integrated baseline: 379ca5895891445b1f618649b9fa06c368974c0f
- Authentication fix branch: fix/replica-monitor-auth

## Validation environment

Browser and checkout validation used the full restored
markethub_test_restore database.

Live repository routing used shopdb_full on the primary
and its matching read-only replica.

The monitoring collector observed the primary MySQL server,
with statement digests scoped to markethub_test_restore,
and independently monitored the shopdb_full replica.

No shared application-data mutations were performed during
routing and monitoring validation.

The local replica reader password was rotated. Replica
read-only protection was restored and verified.

## Full-scale browser performance

Five measured samples per scenario, following warmup.

| Scenario | Median (ms) |
|---|---:|
| Store Directory | 133.40 |
| Store Products | 133.10 |
| Search Organic | 333.82 |
| Product Details | 99.60 |
| Inventory Management | 150.15 |
| Merchant Products | 117.42 |

30/30 measured read operations passed.

Cross-store access was denied with HTTP 403.
Zero unexpected browser or API errors were recorded.

## Checkout and order lifecycle

One complete COD order was validated against the restored database.

- Order ID: 6000072
- Amount: 52.44
- Product ID: 2
- Quantity: 1
- Stock: 577 to 576
- Exactly one checkout receipt
- Exactly one order item
- Exactly one inventory movement
- Payment amount matched the order amount
- Delivered status and captured COD payment verified
- Checkout browser duration: 165.05 ms

## Live replication

- Primary server ID: 1
- Replica server ID: 2
- IO thread: Running
- SQL thread: Running
- Replication lag: 0 seconds
- IO and SQL errors: 0
- GTID auto-position: Enabled

Repository routing successfully returned 20 products from the
replica and 20 matching products from the primary for fresh reads.

Actual connection refusal against a deliberately unreachable
endpoint successfully triggered primary fallback.

The running replica was not interrupted during that fallback test.

Single observed repository timings:

- Replica browse: 32.52 ms
- Primary fresh browse: 8.70 ms

These are individual observations, not a statistical comparison.

## Monitoring

Live collector validation passed with three samples:

- Database status: healthy
- Performance Schema: enabled
- Query P95: 16.596 ms
- Buffer pool hit ratio: 99.7258%
- Active lock waits: 0
- Replica status: healthy
- Replica lag: 0 seconds
- Top query digests: 10

The administrator dashboard was subsequently verified manually
in the browser, with healthy database and replication status
and zero active, pending or unknown alert measurements.

## Authentication correction

Added independent trusted server public-key configuration for:

- Replica connection pool
- Database monitoring pool
- Replica monitoring pool

The existing primary mysqlAuth helper is reused.
Unverified public-key retrieval is not enabled.

Actual replica authentication and monitoring succeeded.

Offline backend regression: 40/40 passed.
Routing regression: 6/6 runner entries passed.

## Limitations and outstanding deployment gates

- The repository read router is not wired to storefront HTTP routes.
- The demo application's replica routing remains disabled because
  its restored database differs from the replicated schema.
- RSA public-key pinning protects password exchange, not all traffic.
- Monitoring measurements are live observations, not stress results.
- Shared database deployment requires separate approval and backup.
- Final main-branch merge requires review.
- Historical and final acceptance test totals must not be added
  together because their coverage overlaps.
