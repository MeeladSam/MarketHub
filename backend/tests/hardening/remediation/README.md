# Personal audit remediation verification

Use Node 24. Backend npm test is an offline allowlist containing the lab guard,
commerce identifier, fixture schema, alerts, history and runbook unit checks.

All database or Redis tests in this directory require a new disposable
loopback-only MySQL and Redis laboratory. Use the environment, team, customer
and pre-final setup READMEs. Apply 001–010, install the event fixture, apply
011–014 through the guarded pre-final helper. For the historical FK fixture,
seed the historical actor and link before 013 as described in the customer
README. Keep the event scheduler disabled. Never run against shared data.

With the generated private environment file (and no inherited service settings):

- node --env-file=PATH --test backend/tests/hardening/remediation/checkout-revision.test.js
- node --env-file=PATH --test backend/tests/hardening/bana/composition.test.js
- node --env-file=PATH --test backend/tests/hardening/remediation/cart-limit.test.js
- node --env-file=PATH --test backend/tests/hardening/remediation/identifier-sql.test.js
- node --env-file=PATH --test backend/tests/hardening/remediation/redis-recovery.test.js
- node --env-file=PATH --test backend/tests/hardening/remediation/shutdown.test.js (Linux Node only)
- node --env-file=PATH --test backend/tests/hardening/remediation/schema-sql.test.js
- node --env-file=PATH --test backend/tests/hardening/remediation/locking-cost.test.js
- node --env-file=PATH --test backend/tests/hardening/pre-final/events.test.js
- node --env-file=PATH backend/tests/hardening/environment/run-baseline.js
- node --env-file=PATH --test backend/tests/hardening/customer/provision.test.js
- node --env-file=PATH --test backend/tests/hardening/customer/integrity.test.js
- node --env-file=PATH --test backend/tests/hardening/team/market.test.js
- node --env-file=PATH --test backend/tests/hardening/team/sessions.test.js

Use independent fresh fixtures for each state-changing suite if needed.
The D01 and C02 historical reproduction flags are for the original implementation
only. C03 requires Linux signals and uses a local test-only TCP stall and actual
SQL row locks. D04 identifier-sql deliberately advances the synthetic order and
product auto-increment counters beyond the JavaScript safe range. Retire that
fixture afterward. The T03 drift characterization deliberately inserts a
mismatched shadow row and reports parity failure; it does not repair it.

Scope: product/customer/order IDs at commerce boundaries must be positive safe
integers. Account IDs remain exact unsigned BIGINT strings. Existing cart entries
outside the commerce range can be removed or cleared. A generated unsafe order
ID aborts the SQL transaction. Larger commerce identifiers need coordinated work.

The fixture mirrors the pinned 6f0c886 release domains for its commerce subset,
including utf8mb4_0900_ai_ci, global slug uniqueness, customer widths, amounts
and representative FKs. It intentionally omits unrelated full-scale tables,
distribution, some secondary indexes and constraints until migrations install
them. Status enums initially model the pre-004 schema. No release dump is loaded.

Shutdown closes HTTP admission at signal receipt, allows a four-second drain
and has a twenty-second global process deadline. If interrupted, use the
original checkout key and inspect its receipt to distinguish committed from
uncommitted work. A lost COMMIT acknowledgment has uncertain outcome.
An enforced process exit closes remaining sockets via the OS; InnoDB rolls
back unfinished transactions. Completed SQL remains committed. Request logs
have a best-effort in-memory queue and may be undelivered. A hard deadline
reports the remaining queue and dropped counts. An external supervisor should
restart the process after a nonzero exit.
