-- Read-only. Use a fresh disposable application schema with no other workload.
-- For long-lived staging, subtract per-digest snapshots covering only the workload.
-- This ranks cumulative database time. Use application traces to confirm attribution.
SELECT DIGEST AS digest, DIGEST_TEXT AS shape, COUNT_STAR AS executions,
       ROUND(SUM_TIMER_WAIT / 1e9, 4) AS total_ms,
       ROUND(AVG_TIMER_WAIT / 1e9, 4) AS mean_ms,
       SUM_ROWS_EXAMINED AS rows_examined, SUM_ROWS_SENT AS rows_sent,
       SUM_CREATED_TMP_TABLES AS temporary_tables,
       SUM_CREATED_TMP_DISK_TABLES AS disk_tables, SUM_SORT_ROWS AS sort_rows,
       SUM_SORT_MERGE_PASSES AS merge_passes
FROM performance_schema.events_statements_summary_by_digest
WHERE SCHEMA_NAME = DATABASE() AND DIGEST IS NOT NULL
  AND DIGEST_TEXT REGEXP '^(SELECT|WITH|INSERT|UPDATE|DELETE) '
  AND DIGEST_TEXT NOT REGEXP 'hardening_lab_marker|performance_schema|information_schema|^SELECT (VERSION|DATABASE)'
ORDER BY SUM_TIMER_WAIT DESC, DIGEST
LIMIT 10;
