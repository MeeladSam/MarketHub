# 014 — scoped checkout revision uniqueness (D01)

Proposed for team review. Requires 003 and the authenticated checkout schema.
Stop checkout writers before deployment. Keep a verified backup and migration
ledger. Older receipts without a revision remain valid and retain same-key
replay protection. Historical nonempty revision strings are indexed automatically.

Preflight in the authorized target schema (read only):

```sql
SELECT tenant_id, store_id, customer_id,
       JSON_UNQUOTE(JSON_EXTRACT(response_json,'$.cartRevision')) AS revision,
       COUNT(*) AS receipts
FROM checkout_requests
WHERE JSON_TYPE(JSON_EXTRACT(response_json,'$.cartRevision'))='STRING'
GROUP BY tenant_id, store_id, customer_id, revision
HAVING COUNT(*) > 1;
SHOW CREATE TABLE checkout_requests;
```

Review any duplicate receipts and their order effects with the owner before
applying. Do not delete receipts to force migration success. Check that 014
is unused and that the index and generated column do not exist, or reconcile
their exact definitions and ledger entry if already installed. The single
ALTER computes digests from historical response JSON and builds a unique
index atomically on InnoDB. Null digests allow legacy receipts without revisions.
Use a fail-fast client. Measure DDL duration and storage on an approved copy
before deployment. A failed ALTER must be investigated before retry.

After application verify SHOW CREATE TABLE, the unique key column order,
historical receipt counts and order links. Start the new backend only after
the migration succeeds. A different request key cannot commit a second
receipt for the same scoped revision. The loser encounters a duplicate key
when completing its receipt, and the full SQL transaction rolls back.
A fresh revision can commit. Retain the index and receipt history on application
rollback. Older application versions may report a generic conflict/error;
quiesce checkout during any rollback. Redis cleanup remains post-commit.
