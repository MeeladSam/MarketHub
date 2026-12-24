# MarketHub Final Release Validation

Date: 2026-12-24

## Validated revision

- Integration base: ec72bcd520ffd653d7b242794a80325dcfafbd3f
- Validated revision: 93669fe9a778bbda49f688f70a843ef98b9c1096
- MySQL: 8.0.46
- Dataset: isolated full restored marketplace database.
- Migrations through 016.
- mysql2 pinned to 3.27.0.
- Shared team database was not modified.

## Performance acceptance

| Scenario | Median (ms) | P95 (ms) | Target (ms) | Result |
|---|---:|---:|---:|---|
| Storefront Stores | 3.18 | 4.05 | 1000 | PASS |
| Storefront Products | 4.94 | 5.75 | 1000 | PASS |
| Elasticsearch Search | 7.71 | 11.99 | 2000 | PASS |
| Merchant Products | 2.64 | 3.10 | 1000 | PASS |
| Inventory Summary | 3.72 | 4.59 | 1000 | PASS |
| Inventory Movements | 2.17 | 3.16 | 1000 | PASS |
| Merchant Orders | 2.59 | 3.38 | 1000 | PASS |
| Analytics Dashboard | 652.49 | 696.53 | 2000 | PASS |
| Customer Order History | 1.81 | 2.68 | 1000 | PASS |
| Checkout COD | 15.15 | 33.72 | 1000 | PASS |

- 300 measured iterations and 50 warmup iterations.
- 350/350 successful benchmark iterations.
- All 10 performance targets passed.
- Cross-store merchant request: HTTP 403.
- Unauthenticated merchant request: HTTP 401.

## Database and search integrity

- 35 additional COD checkout orders.
- Product 2 stock decreased from 612 to 577.
- 71 distinct completed checkout receipts.
- No orphan checkout receipts.
- All receipt orders have items and payments.
- Financial and inventory checks passed.
- Outbox: 75 processed, zero unprocessed.
- MySQL and Elasticsearch product stock match.
- Event synchronization queue empty.
- Scheduled event remains disabled.

## Final schema

- 19 application tables and 145 columns.
- 19 physical foreign key constraints.
- Five triggers, one procedure and one scheduled event.
- Fresh DDL import validated successfully.
- 81 index metadata entries matched.
- 22 partition metadata entries matched.
- Required synchronization state initialized.
- Restored procedure executed on an empty queue.
- Benchmark-only tables excluded.

See ../../schema/ for final DDL, ERD and metadata.

## Dataset counts and financial evidence

```text
┌─────────┬───────┬──────────────┬────────────┐
│ (index) │ total │ total_amount │ mismatches │
├─────────┼───────┼──────────────┼────────────┤
│ 0       │ 35    │ '1835.40'    │ '0'        │
└─────────┴───────┴──────────────┴────────────┘
┌─────────┬───────┬──────────┬───────────┬────────────┐
│ (index) │ total │ quantity │ amount    │ mismatches │
├─────────┼───────┼──────────┼───────────┼────────────┤
│ 0       │ 35    │ '35'     │ '1835.40' │ '0'        │
└─────────┴───────┴──────────┴───────────┴────────────┘
┌─────────┬───────┬─────────────────┬───────────┬────────────┐
│ (index) │ total │ distinct_orders │ amount    │ mismatches │
├─────────┼───────┼─────────────────┼───────────┼────────────┤
│ 0       │ 35    │ 35              │ '1835.40' │ '0'        │
└─────────┴───────┴─────────────────┴───────────┴────────────┘
┌─────────┬───────┬────────────┬────────────┐
│ (index) │ total │ net_change │ mismatches │
├─────────┼───────┼────────────┼────────────┤
│ 0       │ 35    │ '-35'      │ '0'        │
└─────────┴───────┴────────────┴────────────┘
PASS: Final financial integrity
===== EXACT BASE DATASET COUNTS =====
tenants: 180
stores: 200
products: 60001
customers: 1500002
orders: 6000071
order_items: 14395993
payments: 5976011
events: 44005100
Base dataset total rows: 71937558
```

## Limitations

- Sequential local API benchmark, not a concurrent load test.
- API latency does not include browser rendering.
- Checkout setup requests are excluded from measured checkout latency.
- Backend 40-test regression is not a rerun of the team's entire suite.
- Final dependency audit is not a comprehensive security assessment.
- Search parity was checked for the tested product.
- Replication routing was disabled during this benchmark.
- DDL restoration was validated on MySQL 8.0.46.
- ERD visual readability still requires manual inspection.
- Shared database deployment remains pending team coordination.
