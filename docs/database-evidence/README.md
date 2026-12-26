# Database evidence

Use the [release checklist](../release/FINAL_READINESS.md) for current deployment decisions. Historical reports below retain the conclusions, commands and limitations of their own revisions.

## Release evidence

| Record | Scope |
|---|---|
| [Final endpoint acceptance](final-release/README.md) · [raw samples](final-release/final-benchmark.jsonl) · [scenarios](final-release/benchmark-manifest.json) | Sulieman Tantawi ran the ten scenarios at [93669fe](https://github.com/sulieman-tantawi/MarketHub/commit/93669fe9a778bbda49f688f70a843ef98b9c1096). The 300 measured calls and 50 warmups all succeeded. [7237634](https://github.com/sulieman-tantawi/MarketHub/commit/7237634869491bbbb0a137a689a994d360adda52) published the results. |
| [Financial reconciliation and counts](final-release/final-financial-integrity.txt) · [stock, receipts and outbox](final-release/final-integrity.txt) | 71,937,558 rows across eight tables. The 35 additional COD orders had zero recorded financial mismatches. All 75 outbox events were processed. |
| [F04 and F05](F04-F05/README.md) · [deployment runbook](../release/015-016.md) | Inventory adjustment replay and event payload integrity. Use the runbook for 015 and 016. |
| [Final schema](../schema/README.md) · [DDL](../schema/markethub-final-ddl.sql) · [ERD PDF](../schema/markethub-final-erd.pdf) · [ERD SVG](../schema/markethub-final-erd.svg) | Current schema through 016. Use the [migration manifest](../release/migrations.sha256) for file identity. |

**Pending original file.** The [final manifest](final-release/SHA256SUMS) contains 14 entries. All 13 available files match. Sulieman has been asked for the original `product-worker.log` with SHA-256 `6e63f153dab6169339279e81884b81e182259634dd55bce52d46e93c5c6171a3`. Keep the entry intact and verify the original privately before inclusion. A later run cannot supply this record.

## Historical experiments

Sulieman Tantawi published these records on `feature/database-operations`. [6f0c886](https://github.com/sulieman-tantawi/MarketHub/tree/6f0c886fba2570cb8ad0f383c9fd1c6874c4d0f5/docs/database-evidence) identifies the source snapshot. Each row below identifies the tested revision where the record supplies one. Earlier figures describe different workloads and data snapshots. Keep them separate from release acceptance.

| Topic | Evidence and interpretation |
|---|---|
| T01 · Query processing | [Reference workload](T01/final-workload.sql) and [ranking](T01/final-workload-ranking.tsv). The [pre-final report](T01/pre-final/README.md) covers seven scenarios at [85cdc0c](https://github.com/sulieman-tantawi/MarketHub/commit/85cdc0c79db74ca67d63c7738a966704f7a789ee). Compare [baseline](T01/pre-final/execution-plans/baseline-plans.txt) and [optimized plans](T01/pre-final/execution-plans/optimized-plans.txt). Use the verified rankings for Q05. |
| T02 · Indexing | Compare [product reads](T02/product-index-comparison.tsv), [write cost](T02/product-index-write-cost.tsv) and [Q08 repository validation](T02/q08-repository-validation.csv). Query times and endpoint times have different scopes. |
| T06 · Partitioning and synchronization | [Partition study](T06/T06-FINAL-REPORT.md), [pruning](T06/full-pruning.txt), [011 and 012](T06/events-sync-validation.md) and [reconciliation at 85cdc0c](T06/pre-final/README.md). The isolated scheduler trial ended with the job disabled. Keep scheduling off for release. |
| T07 · Recovery | [Backup and recovery experiments](T07/T07-FINAL-REPORT.md), [recovery procedure](T07/T07-RECOVERY-RUNBOOK.md) and [verification](T07/final-verification.tsv). The lab results cover specific restores and repairs. Full host loss remains untested. |
| T08 · Replication | [Experiment report](T08/T08-FINAL-REPORT.md) and [routing review](T08/pre-final/README.md) at [f9dbabd](https://github.com/sulieman-tantawi/MarketHub/commit/f9dbabd9b1a02aac2081a422340e2bf53dd606fd), referencing the original [e31bab2](https://github.com/sulieman-tantawi/MarketHub/commit/e31bab275f9bf09564e099a3ff60cdd4a70f5197) implementation. The same-host snapshot cannot establish live storefront failover. |
| T09 · Monitoring and operations | [Historical operations report](historical/operations/README.md) and [alert runbooks](historical/operations/ALERT-RUNBOOKS.md). Its Basic authentication, environment settings and migration-ledger example are historical. Use [current configuration](../../README.md#configure-and-start) for the authenticated admin API. |
| T13 · Customer integrity | [Migration 013 validation](T13/README.md) at 85cdc0c and [corrected integrity tests](T13/integrity-tests-v2.txt). The [recorded digest](T13/migration-checksum.txt) names a temporary SQL file and matches [release 013](../../backend/migrations/proposed/013_customer_scope_integrity.sql). |
| Search and logs | [Elasticsearch, outbox and Kibana validation](elastic-logging/pre-final/README.md) at f9dbabd. Its recovery observations belong to this earlier run. |
| Earlier integration | [49 checks](integration/full-scale-validation.md) at [a9f4373](https://github.com/sulieman-tantawi/MarketHub/commit/a9f43733ec82b7796c95e7a26226557ffc2f6e58). These checks are separate from the release regression matrix. |

## Reproduce the saved rankings offline

From this directory, Python 3 can compute the digest deltas from the archived TSVs without a server. The commands print the rankings and leave the snapshots unchanged.

~~~sh
cd T01/pre-final
python3 rank-deltas.py read-before.tsv read-after.tsv
python3 rank-deltas.py checkout-before.tsv checkout-after.tsv
~~~

Compare the output with the [seven read rows](T01/pre-final/read-verified-ranking.tsv) and [three checkout rows](T01/pre-final/checkout-verified-ranking.tsv). Compare the two windows independently. The [ranking script](T01/pre-final/rank-deltas.py) calculates changes in cumulative counters between each pair of snapshots.

## Reproduction scripts and safety

The [experiment scripts](historical/scripts/README.md) preserve the original lab assumptions. Inspect them before planning a separate reproduction on an approved, disposable restore. Keep them out of deployment automation.

- [T01](historical/scripts/T01/) and [T02](historical/scripts/T02/) execute measured workloads. The forced Q01 plan requires `idx_products_tenant_store_id`. The [pre-final HTTP runner](T01/pre-final/benchmark.cjs) requires a local app and explicit restore approval. Checkout replaces cart contents, creates orders and consumes stock even during warmups.
- [T06 scripts](historical/scripts/T06/) select a fixed lab schema. Some change session binary logging, create or load the partitioned table, or add an index already covered by 011. The [reconciliation query](T06/pre-final/reconciliation.sql) scans the historical dataset. [T13](T13/full-integrity-tests.sql) creates a procedure and writes test rows.
- The [T07 backup script](historical/scripts/T07/backup-shopdb.sh) assumes a particular MySQL login path, server and home directory. Its retention step deletes qualifying backups older than seven days. The archived file has no executable bit. Do not install it as a scheduled job.

## Provenance and checksums

The [archive manifest](HISTORICAL_SHA256SUMS) covers 140 source files. Its paths are relative to this directory. It supplements the original manifests without modifying them.

| Source at 6f0c886 | Location here | Files |
|---|---|---:|
| `docs/database-evidence/` | Original paths, except the earlier README preserved as the [historical overview](historical/overview.md). Nine T06 files already matched the release. | 113 |
| `backend/scripts/database/` | [historical/scripts/](historical/scripts/) | 21 |
| `docs/operations/` | [historical/operations/](historical/operations/) | 6 |

The [pre-final schema and its checksums](https://github.com/sulieman-tantawi/MarketHub/tree/6f0c886fba2570cb8ad0f383c9fd1c6874c4d0f5/docs/schema) remain in the pinned source revision. Only the final schema is distributed here.

Run the following from `docs/database-evidence` in a fresh checkout with LF line endings. The four nested manifests check 67 files already covered by the archive manifest. The [release checklist](../release/FINAL_READINESS.md) lists separate checks for current artifacts and the expected missing log.

~~~sh
sha256sum -c HISTORICAL_SHA256SUMS
(cd T01/pre-final && sha256sum -c SHA256SUMS)
(cd T06/pre-final && sha256sum -c SHA256SUMS)
(cd T08/pre-final && sha256sum -c SHA256SUMS)
(cd elastic-logging/pre-final && sha256sum -c SHA256SUMS)
~~~
