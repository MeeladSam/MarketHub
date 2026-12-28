# Controlled log delivery and shutdown

Run on Linux or WSL with Node 24 and backend dependencies installed. Use a fresh [guarded integration fixture](../pre-final/README.md) with dedicated loopback MySQL, standalone Redis and matching lab markers. The restricted user needs the composed server's schema probes. Keep the private fixture file outside Git. Use a clean shell and a **disposable** local Elasticsearch 8.15.0 instance on a five-digit loopback port. Set its cluster name to a unique mh-logging- prefix plus lowercase alphanumerics or hyphens. This test installs the real log template and writes a daily index. Never target a shared cluster.

From the repository root, set LAB_ENV to the fixture file path and the two variables below to the matching dedicated cluster. Example values assume an already provisioned private instance.

~~~bash
export MARKETHUB_LOG_LAB_URL=http://127.0.0.1:19271
export MARKETHUB_LOG_LAB_NAME=mh-logging-local
node --env-file="$LAB_ENV" backend/tests/hardening/logging/verify.cjs available
node --env-file="$LAB_ENV" backend/tests/hardening/logging/verify.cjs stalled
~~~

The parent checks MySQL and Redis identity first. A child running the real server injects a single synthetic login lookup failure in memory. The harness checks the generic HTTP 500, rejects leaked canaries and stack traces, and signals SIGTERM with one log outstanding. The available case requires the indexed ERROR document by request ID, timestamp, timing and matching fields, zero remaining and child exit 0.

The stalled case substitutes a private TCP listener that never answers. Expect one undelivered record, child exit 1 and termination within the 15-second drain budget plus a two-second teardown allowance. Both parent commands must exit 0. Driver socket opens and closes must balance, close notifications must arrive and the listener must refuse connections. The child uses strict unhandled rejection handling. This measures a completed HTTP request and a single queued log. It does not bound unfinished incoming requests or provide persistent log storage.
