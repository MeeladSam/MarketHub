# Release candidate · deployment and submission checklist

**Evidence complete.** All 14 final-release files match. Full-copy browser validation is complete on the isolated restored dataset. Shared schema deployment through migration 016 and maintenance exit are complete. Shared runtime cutover remains a separate operation.

## Freeze the revision

| Revision | What was validated |
|---|---|
| `ec72bcd` | Phase 3 integration baseline. The candidate fast-forwarded by two commits with no divergent commits. |
| [93669fe](https://github.com/sulieman-tantawi/MarketHub/commit/93669fe9a778bbda49f688f70a843ef98b9c1096) | Sulieman Tantawi pinned mysql2 and executed the full restored-data benchmark here. |
| [7237634](https://github.com/sulieman-tantawi/MarketHub/commit/7237634869491bbbb0a137a689a994d360adda52) | Sulieman published the results and schema. Isolated Phase 3 rerun, browser and stress checks. |
| [373664c](https://github.com/sulieman-tantawi/MarketHub/commit/373664c8e96a34e303542ccddd7ecf33a20e5104) | Cold authentication correction. Fresh lab regression with an operator-supplied public key. No benchmark rerun. |
| [866bf93](https://github.com/sulieman-tantawi/MarketHub/commit/866bf934c0be9bcb179e5432462f80b34f9b4de6) | Release checklist and checksum rules. The subsequent [historical archive](../database-evidence/README.md) preserves earlier work separately. |

- [x] Preserve commit ancestry. The documentation cleanup leaves application code, migrations and final schema artifacts unchanged.
- [ ] Pin the exact submission SHA in the release record. From the checklist snapshot run `git rev-parse HEAD` and compare with `git ls-remote origin refs/heads/integration/release-candidate`. Use that SHA for review and packaging. Reassess changes if the branch advances.

## Acceptance evidence

Sulieman tested a restored MySQL 8.0.46 copy through 016. The [eight table counts](../database-evidence/final-release/final-financial-integrity.txt) sum to **71,937,558**. The [ten endpoint series](../database-evidence/final-release/final-benchmark.jsonl) each have five successful warmups and 30 measured successes, **350/350** in all. All ten met their targets. Sorted sample 29 of 30 gives checkout COD **33.72 ms**, search **11.99 ms** and dashboard **696.53 ms** at P95. These figures exclude browser rendering. They belong to 93669fe only.

- [x] Reconcile 35 additional COD orders, items and payments (1,835.40 in each group), zero recorded financial mismatches and 35 units deducted (612 → 577). [Integrity checks](../database-evidence/final-release/final-integrity.txt) show 71 completed receipts, 75 processed outbox events, zero pending and matching search stock.
- [x] Check the [DDL and physical ERD](../schema/README.md). PDF and SVG agree with 19 tables, 145 columns and 19 foreign keys (21 column pairs including two composite keys). The two pairs of parallel arrows are deliberate. Zoom to inspect the identity links where lines cross the heading. Use DDL for full enum values and key columns. Five triggers, one procedure and one disabled event are present. The owner recorded a clean DDL import.
- [x] Check canonical Git bytes. 9/9 F04–F05, 5/5 schema, 16/16 migration files and 14/14 final-release files match. Windows checkouts can convert LF to CRLF. Use a fresh checkout with the supplied attributes or a clean Git archive.
- [x] Verify [Sulieman’s original worker log](../database-evidence/final-release/product-worker.log) against the existing [manifest](../database-evidence/final-release/SHA256SUMS). The 932 bytes match SHA-256 `6e63f153dab6169339279e81884b81e182259634dd55bce52d46e93c5c6171a3`.

From a clean release tree, run each command independently. All five checks should pass.

```sh
sha256sum -c docs/release/migrations.sha256
(cd docs/schema && sha256sum -c SHA256SUMS)
(cd docs/database-evidence/F04-F05 && sha256sum -c SHA256SUMS)
(cd docs/database-evidence && sha256sum -c HISTORICAL_SHA256SUMS)
(cd docs/database-evidence/final-release && sha256sum -c SHA256SUMS)
```

## Regression record

Node 24.15.0, npm 11.12.1. Both clean installs passed. The backend manifest, lock root, locked package and installed mysql2 all report 3.27.0. npm verified the locked tarball during install. Both dependency audits returned zero vulnerabilities at review time. Frontend lint and production build passed.

| Scope | Passing entries | Coverage |
|---|---:|---|
| Common | 69 | Offline backend 40, unit 11, frontend 18 |
| MySQL 8.0.46 | 205 | Accounts and cart 132, access 7, sessions 6, operations 6, composition 7, checkout 1, provisioning 21, revision 1, Redis recovery 1, shutdown 1, catalog 6, market 10, events 5, history 1 |
| MySQL 8.4.13 | 16 | Focused market 10, events 5, history 1 |
| **Total** | **290** | Zero failed, cancelled, skipped or todo. Runner entries include parent tests. |

The first pass required a local TLS client login for fresh lab accounts. Following the correction, the database matrix used new guarded fixtures with a trusted key. Backend offline tests reran. The unchanged frontend results carry forward. Customer, staff and search worker checks passed again with the key configured. Do not add the two runs together.

- [x] Additional isolated checks at the integration snapshot. Headless customer and staff flows recorded zero page errors. COD, delivery, store denial and revocation passed. All five F04 checks passed. Search worker pending 4 → 0 and stock 8 → 6 matched SQL. Logging matched 200, 400 and 500. Forced shutdown rolled back blocked work and reported four undelivered logs. Restart replay committed once.
- [x] Three last-100 trials each committed 100 and rejected 28. Across 288 operations per configuration, opposing locks produced 144 deadlocks without retry. Ordered locks produced zero. Bounded retry restored 288 commits in the opposing case.
- [x] Record full-copy browser timings and demonstrate buyer, merchant and denial flows on the isolated restored dataset. See [final acceptance evidence](../database-evidence/final-acceptance/README.md). Shared schema deployment is documented separately.

## Final acceptance on the integrated application

The application snapshot at `ab1825b` was unchanged by the later documentation and worker evidence commits. The separate [Bana validation appendix](../bana-validation.md) describes `f9dbabd`. Its 175 checks and the prior 290 entries overlap subsequent coverage and must stay separate.

A targeted run with Node 24.15.0, MySQL 8.0.46, Redis 7.0.15 and Elasticsearch 8.15.0 on isolated loopback fixtures passed **233 runner entries**, including parents. The common suites contributed 40 backend offline, 11 unit and 18 frontend entries. Guarded suites contributed 132 account, auth, cart, profile and session entries, 7 access, 6 catalog, 10 market, 5 event, 1 history, 1 checkout, 1 revision and 1 Redis recovery. Zero failed, skipped or cancelled. Clean installs, lint, production build and two dependency audits passed.

Headless Chrome covered desktop and 390 px browsing, search, navigation, a two-unit COD order at 22.00, delivery with cash confirmation, grant, denial and revocation. The worker drained four pending updates and search matched SQL stock at six. The separate mock card replay produced one order and an empty cart. Logging matched 200, 400 and 500 by request ID. The clean and upgrade fixtures retained scheduling off. Readiness returned 503 without UPDATE and 200 after restoration.

Initial lab startup timed out and a restart lacked a historical fixture. Fresh initialization with a longer wait succeeded. The first F04 launch failed with a relative public-key path in a child working directory. All five F04 browser checks passed on a new fixture using an absolute path. No new full-scale, replica or Kibana run is claimed.

## Shared deployment gates

1. Obtain owner approval, freeze the SHA, confirm target identity, version, capacity and a tested backup and restore point. Rehearse on a restored copy. Never run disposable [lab provisioning](../../backend/tests/hardening/environment/README.md) against shared data.
2. Compare the ledger, definitions and hashes for 001–016. The standalone DDL initializes an empty schema. For upgrades verify 013 customer scope, 014 duplicate revisions, NULL legacy receipts and idempotency settings. Follow the [015–016 runbook](015-016.md) for receipt permissions, durable definer, EXECUTE grants, queue preservation, historical payload reconciliation and failure recovery. Leave scheduling disabled. Clean and from-014 paths passed nine [postflight](postflight.sql) flags each on both engines. Replay preserved state. Removing UPDATE caused readiness 503 and restoring it returned 200.
3. Test cold logins before opening traffic. With mysql2 3.27.0 an uncached caching_sha2_password account on plain TCP can reject untrusted key retrieval. For a trusted isolated path, set `DB_SERVER_PUBLIC_KEY_FILE` to an absolute path to the verified server **public** PEM from the DBA, readable by the process. Restart after rotation. The primary pool and lab guard read it. An empty setting preserves the driver default. Never enable unverified key retrieval. Pinning protects password exchange only. Require approved transport protection and check replica, monitoring and standalone clients separately. A warm authentication cache can mask failure.
4. Validate restricted grants, Redis sessions, search index, worker backlog, health and recovery with the owner. Keep credentials out of evidence. Confirm the final archive includes runnable instructions, DDL, both ERDs and reconciled evidence. A reviewed code merge does not authorize shared deployment.


## Shared database deployment — 2026-12-31

- [x] Verified pre-upgrade backup and complete isolated restore.
- [x] Rehearsed migrations through 016.
- [x] Applied migrations through 016 to the actual shared database.
- [x] Preserved original table counts and reconciled event payloads.
- [x] Verified all 19 table definitions and all nine postflight flags.
- [x] Verified replica GTID synchronization and zero final lag.
- [x] Validated shared application readiness with the non-root account.
- [x] Restored original account access and completed maintenance.
- [ ] Approve and provision shared runtime identities, store access,
  search and scheduled event synchronization before traffic cutover.

See the [shared deployment evidence](../database-evidence/shared-deployment/README.md).
