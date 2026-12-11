# Database hardening experiments

Use the dedicated guarded fixture documented in `../environment/`. Provision `probe-fixture.sql` as the isolated bootstrap administrator after applying `001` through `004`. Do not give the ordinary runtime account DDL. The experiment account needs fixture DML privileges and `SELECT` on `performance_schema.data_locks`, `performance_schema.data_lock_waits`, and `performance_schema.threads`. `SHOW ENGINE INNODB STATUS` is optional when the verified lab account does not have `PROCESS`.

From the repository root, run one mode at a time against the same disposable instance. The guard validates transport, database account and identity marker before creating the application pool. The runner does not accept host or database arguments. It deliberately creates synthetic data in that fixture. Recreate the lab fixture when reusing storage matters. Use a fresh isolated fixture to compare versions. Redis and Elasticsearch are not used in these database-only experiments.

```powershell
node --env-file=<dedicated-fixture-env> backend/tests/hardening/experiments/run.js oversell
node --env-file=<dedicated-fixture-env> backend/tests/hardening/experiments/run.js isolation
node --env-file=<dedicated-fixture-env> backend/tests/hardening/experiments/run.js deadlocks
node --env-file=<dedicated-fixture-env> backend/tests/hardening/experiments/run.js locks
```

The runner emits JSON Lines for private evidence capture. Nonzero exit means a setup, SQL or assertion failure. Results show the version and fixture schema. Record the exact Git commit and local machine conditions alongside the evidence.

| Command | Design | Assertions |
| --- | --- | --- |
| `oversell` | Three single-unit trials and three mixed-quantity trials begin with 100 units. Eight workers launch together, using distinct idempotency keys for ordinary purchases. A multi-product, multi-tenant trial adds a genuinely overlapping `mutateStock` adjustment and same-key retries. | Orders, items, COD payments and idempotency receipts reconcile with SQL. Every inventory movement matches a real order line or the authorized adjustment. The committed stock chain remains nonnegative and outbox updates match movement rows. |
| `isolation` | Two independent connections run deterministic schedules at `READ COMMITTED` and `REPEATABLE READ`. An ordinary point or range read occurs before and after another committed write. A separate stock schedule compares stale absolute updates with atomic conditional relative updates. | Identify non-repeatable and phantom observations at RC, existing snapshots at RR, and current reads with `FOR UPDATE`. A stale update loses an effect at both levels in this schedule. The relative update preserves both effects. |
| `deadlocks` | Four configurations cross opposite/ascending row-lock order and off/on production retry. For each trial, eight dedicated connections share four contended row pairs, hold the first lock for 20 ms, and run 12 start-gated rounds. A final probe uses actual Checkout and InnoDB victim selection after the payment insert. | Distinguish logical operations from transaction attempts, engine error 1213 from 1205, successful rollback calls and exhausted retries. A unique write before the locks provides an independent per-operation commit marker. The Checkout probe confirms one committed order, line, movement, outbox update, payment and receipt after the victim retry. |
| `locks` | Pin actual product and probe rows, observe MySQL wait edges with a third session and exercise a lock timeout after an earlier write. Compare RR range locks and RC, then inspect the lock footprint of the same SQL using two access paths. | Verify blocker/waiter session identity and index, timeout code, explicit rollback, and range-insert observations. Forced index plans are diagnostics. Compare result equality, lock records and plans before drawing conclusions. |

The deadlock workload intentionally creates one specific cycle. Ascending locks address that cycle. Different indexes, foreign keys, gaps, row combinations and workflow paths can still introduce contention or a different cycle. Quantiles cover in-process SQL service time including waits and retries, excluding fixture setup and post-run reads. The hot-product experiment reports observation and release times, without interpreting the observer's polling delay as the full engine wait time.
