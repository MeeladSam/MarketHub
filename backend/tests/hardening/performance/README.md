# Order query and index benchmark

Run this benchmark on its own fresh disposable lab schema with `environment/schema.sql` and migrations 001–004. The schema must contain the lab marker and no order or tenant fixtures. The benchmark seed, test writes, statistics refresh, and temporary candidate indexes all belong to that lab. Use the exact lab account and connection values required by `environment/lab-guard.js`.

From the repository root, using the environment file for that dedicated lab:

```powershell
$env:MARKETHUB_PERF_ORDERS = '60000'
$env:MARKETHUB_PERF_REPETITIONS = '9'
$env:MARKETHUB_PERF_WRITES = '18'
node --env-file=$labEnvironment backend/tests/hardening/performance/benchmark.js > $privateEvidenceFile
```

The three stores contain approximately 82%, 15%, and 3% of the seeded orders. Each completed read query uses the same SQL and arguments for all index variants. The runner captures SQL from the application repositories before execution so it includes the payment lookup and scope predicates. The inventory movement query is copied from `83ba89e` because that listing is maintained on the separate inventory branch. The product, order, and payment locking reads use plain `EXPLAIN` only.

Each candidate index is added independently and dropped after that configuration. Initial and final baseline samples show drift. Read timings include the database call on an established loopback connection and exclude plan collection and assertions. `EXPLAIN ANALYZE` executes the tested read statements and records the actual iterator tree. Compare plain estimates, actual rows and loops, session handler/sort counters per execution, result equality, and latency together. Handler counters and iterator rows have different meanings from the Performance Schema `ROWS_EXAMINED`. The JSON explicitly records when statement-history or per-index page data is unavailable. Short write samples commit checkout-shaped repository transactions and scoped order-status updates, with cleanup outside the measured windows.

Use a fresh schema for each rerun. Keep raw JSON in the private evidence directory. Treat the dataset as a skewed synthetic subset. Its buffer, concurrency, and storage behavior do not establish execution times or index sizing for the shared MySQL server. Test combinations and production-shaped workloads separately if the independent candidates justify multiple indexes.
