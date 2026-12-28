# MarketHub - Authentication, Redis and Security Validation

## 1. Implemented Features

- User registration, login and logout.
- JWT authentication and Redis-backed sessions.
- Customer profile management.
- Administrative account management.
- Redis-based shopping cart.
- Atomic cart operations and expiration policies.
- Tenant isolation and store-level authorization.
- Integration with checkout, payment and order management.

## 2. Integration Review

Review date: December 15, 2026

Original feature branch: feature/cart
Integration source: integration/bana-hardening
Review branch: integration/bana-review
Security fix commit: 1db8e30

The integration was validated using an isolated MySQL and Redis
environment without modifying the shared team database.

Environment:
- MySQL 8.4.13.1
- Redis 7.4
- Docker Compose
- Node.js and Express
- React and Vite
- Playwright and Google Chrome

## 3. Test Results

| Test suite | Passed | Failed |
|---|---:|---:|
| Backend regression tests | 131 | 0 |
| Backend composition tests | 6 | 0 |
| Browser smoke checks | 11 | 0 |

Total backend tests passed: 137.

The browser smoke test validated:

- Customer registration.
- Session validity after backend restart.
- Persistent customer identity.
- Store selection and shopping cart.
- Mock online payment.
- Cash on delivery.
- Order confirmation after page refresh.
- Customer order history.
- Incorrect role access rejection.
- Merchant order fulfillment.
- Logout interface.

Browser viewport: 390 x 844 pixels.

Frontend production build completed successfully in 253 ms.

## 4. Redis Performance Benchmark

Benchmark configuration:

- Requests per operation: 100,000
- Concurrent clients: 50
- Payload size: 256 bytes
- Random key range: 10,000
- Benchmark database: DB 14
- Application test database: DB 13

| Operation | Requests per second | Median latency |
|---|---:|---:|
| SET | 145348.83 | 0.191 ms |
| GET | 150602.42 | 0.191 ms |

Total benchmark requests: 200,000.

These results measure local Redis performance, not full
application response time or shared database performance.

## 5. Redis Memory Monitoring

| Metric | Observed value |
|---|---:|
| Used memory | 5.26 MiB |
| Peak memory | 7.05 MiB |
| Resident memory (RSS) | 14.86 MiB |
| Dataset memory | 4032352 bytes |
| Allocator fragmentation ratio | 1.04 |
| Maximum memory configuration | Unlimited |
| Eviction policy | noeviction |

The measurements include synthetic benchmark data.

## 6. Redis Operational Statistics

| Metric | Observed value |
|---|---:|
| Total commands processed | 200675 |
| Total connections received | 115 |
| Rejected connections | 0 |
| Keyspace hits | 100211 |
| Keyspace misses | 40 |
| Observed hit rate | 99.96% |
| Expired keys | 6 |
| Evicted keys | 0 |
| Unexpected error replies | 0 |
| Total error replies | 12 |

The observed hit rate includes synthetic benchmark operations
and must not be interpreted as a production cache hit rate.

## 7. Redis Authentication and Expiration

Authentication checks:

- Unauthenticated PING: NOAUTH Authentication required.
- Authenticated PING: PONG.

Keyspace observations:

| Database | Keys | Keys with expiration |
|---|---:|---:|
| DB 13 | 7 | 6 |
| DB 14 | 10000 | 0 |

DB 14 contains synthetic benchmark keys.

Session expiration and cart expiration behavior were also
validated through automated integration tests.

## 8. Dependency Security Audit

Frontend audit before remediation:
- 1 critical vulnerability.
- 3 moderate vulnerabilities.

Frontend audit after remediation:
- 0 reported vulnerabilities.

Updated dependencies included cross-spawn, minimatch,
eslint and @eslint/config-array.

The remediation changed frontend/package-lock.json only.
The frontend build and browser smoke test passed afterward.

Backend production dependency audit:
- 0 reported vulnerabilities.

Backend development dependency audit:
- 2 moderate vulnerabilities related to nodemon and minimatch.

Forced dependency changes were deferred to avoid introducing
unverified compatibility changes.

Audit results represent known dependency advisories at the
time of testing, not a guarantee of complete application security.

## 9. Tenant Isolation and Data Integrity

The executed tests covered:

- Store-scoped customer identity.
- Separate customer identities for different stores.
- Unauthorized store access rejection.
- Store-specific merchant permissions.
- Merchant permission revocation.
- Concurrent cart modifications.
- Cart revision tracking.
- Safe cart cleanup after checkout.
- Session expiration and revocation.
- Recovery from post-commit Redis cleanup failure.

Migration 006 was applied and tested in the isolated environment.
It has not been approved for deployment to the shared database.

## 10. Reproduction Commands

Run from the MarketHub repository root after configuring
the isolated test environment and its required credentials.

Backend regression tests:

    $testFiles = Get-ChildItem backend/tests -Filter *.integration.test.js | Select-Object -ExpandProperty FullName
    node --test $testFiles

Composition tests:

    node --test backend/tests/hardening/bana/composition.test.js

Browser smoke test:

    node backend/tests/hardening/bana/browser-smoke.cjs

Frontend build:

    npm.cmd --prefix frontend run build

Dependency audits:

    npm.cmd --prefix frontend audit
    npm.cmd --prefix backend audit
    npm.cmd --prefix backend audit --omit=dev

Redis monitoring:

    redis-cli INFO memory
    redis-cli INFO stats
    redis-cli INFO keyspace

Redis benchmark:

    redis-benchmark -n 100000 -c 50 -t set,get -r 10000 -d 256 --dbnum 14 -q

Redis commands require authenticated access to the isolated
Redis instance. Credentials are intentionally excluded.

The browser test requires Playwright Core and a compatible
Chrome installation. Tests that modify data must be executed
against suitable isolated fixtures.

## 11. Remaining Work and Limitations

- Obtain team approval for Migration 006.
- Finalize historical customer linking and new customer provisioning.
- Agree on session invalidation during account deactivation
  and reactivation.
- Resolve remaining development dependency vulnerabilities.
- Configure production Redis memory limits and access policies.
- Validate integration against the shared database.
- Measure application response times using the full dataset.
- Complete final group integration and demonstration.

All results documented here were obtained in the local
isolated environment. Production-scale performance and final
shared database integration remain to be validated.

## Analytics Security Integration - 2026-12-15

Integrated the analytics dashboard with the existing authentication,
Redis sessions, active account checks and store-level authorization.

- Protected endpoint: GET /api/stores/:storeId/analytics/dashboard
- Merchant role and explicit analytics:read permission required.
- Tenant identity is resolved from the database.
- Proposed migration 007 adds analytics:read permission.
- Frontend sends the authenticated Bearer token.
- Analytics responses use Cache-Control: no-store.

### Validation results

- Analytics security: 10/10 passed (9 cases and parent test).
- Existing integration regression: 131/131 passed.
- Real application composition: 6/6 passed.
- Combined regression: 147/147 passed, zero failures.
- Combined test duration: 6722.4288 ms.
- Frontend production build: passed.

### Limitations

Validation used isolated local MySQL and Redis instances.
Analytics browser validation and full-scale performance testing
remain pending. Migration 007 requires team approval before
deployment to the shared database.


### Analytics browser validation - 2026-12-15

- Browser integration: PASSED.
- Mobile viewport: 390x844.
- Authenticated merchant analytics request returned HTTP 200.
- All 11 previous browser smoke checks passed.
- Full-scale performance and visual chart accuracy remain unverified.

## Final integration validation - 2026-12-17

Validated integration commit f9dbabd on Windows using Node.js 24,
MySQL 8.4.13.1, Redis 7.4 and isolated Docker environments.

| Test suite | Passed | Failed |
|---|---:|---:|
| Regression | 131 | 0 |
| Composition | 6 | 0 |
| Session security | 6 | 0 |
| Analytics security | 10 | 0 |
| Customer integrity | 11 | 0 |
| Customer provisioning | 11 | 0 |
| Total | 175 | 0 |

### Customer integrity and provisioning

- Migration 013 rejected invalid cross-store and cross-tenant links.
- Foreign key enforcement returned expected MySQL errors 1452 and 1451.
- Eight concurrent first-cart requests returned HTTP 200.
- Exactly one customer and one customer link were created.
- Final cart quantity was eight.
- Concurrent request elapsed time was 158.37 ms.
- No orphan records were detected.
- SQL rollback, Redis recovery, historical email collision protection
  and session revocation checks passed.
- Ten paired HTTP measurements showed lower repeat-add latency.
- Repeat adds required no provisioning transaction statements.

### Browser integration

Chrome smoke testing passed at a 390x844 viewport.

Validated registration without customer links, automatic provisioning,
mock and COD checkout, order history, profile management, merchant
fulfillment, product editing, stock, archive, analytics, account
management, monitoring, logout and mobile layout.

### Scope and limitations

These results apply to integration commit f9dbabd and local test
fixtures, not the shared full-scale dataset.

Focused customer fixtures used migrations 001-010 and 013.
Migrations 011-012 were outside this focused validation.

The browser test ran on loopback only. The reported Vite security
advisory remains assigned to the integration maintainer.

Final storefront merge and post-merge validation remain pending.
No production data or shared database was modified.

