# F04 and F05 Integrity Remediation

## Scope

Base integration commit:
c37a2cac0c5575cb4b9e84333032df3d1fab3517

Branch: fix/f04-f05-integrity

Validation date: 2026-12-20.

## F04 - Inventory adjustment idempotency

Migration 015 creates inventory_adjustment_requests.

Stock adjustment requests require an Idempotency-Key.
Receipts are scoped to tenant, store, account and key.
A canonical payload hash prevents reuse with changed input.

Receipt creation, stock mutation, inventory movement,
outbox trigger effects and response persistence share
one database transaction.

Identical retries replay the stored response.
Changed payloads return HTTP 409.

Definitive business rejection returns ADJUSTMENT_REJECTED
after the receipt claim and payload checks.

The frontend retains unresolved requests in sessionStorage
and prevents duplicate submissions.

## F05 - Event synchronization integrity

Migration 016 replaces sync_partitioned_events.

Synchronization checks the complete source payload,
including nullable fields and JSON properties.

A mismatch rolls back the batch and checkpoint changes.
The queue remains available for recovery.

The advisory lock is released after failure.
The event scheduler remains disabled.

## Validation results

| Suite | MySQL 8.0.46 | MySQL 8.4.11 |
|---|---:|---:|
| Market regression | 9/9 | 9/9 |
| Event integrity | 5/5 | 5/5 |
| Focused rejection and rollback | 5/5 | 5/5 |
| Browser regression | 5/5 | Not run |

Total: 28 test-runner entries and 15 focused/browser checks.

The MySQL 8.4 market run preceded the final rejection-code
refinement. The focused rejection checks subsequently
passed against the refined implementation on both engines.

Browser: Chromium 161.0.8219.4.

Browser checks include duplicate submission, committed
adjustment with lost response, same-tab refresh recovery,
same-key replay and corrected input after definitive rejection.

HTTP 409 in the browser evidence is intentional.

## Deployment requirements

- Review migrations 015 and 016 with the integration owner.
- Back up the target database and verify its schema.
- Apply 015 before deploying the new stock adjustment API.
- Deploy compatible frontend and backend together.
- Grant SELECT, INSERT and UPDATE on the receipt table
  to the authorized application account.
- Pause event synchronization callers before applying 016.
- Verify that no synchronization procedure is executing.
- Review routine definer and EXECUTE grants after recreation.
- Keep the event scheduler disabled until separately approved.
- Preserve receipt history during application rollback.

## Limitations

Validation used isolated synthetic MySQL and Redis labs.
The shared database was not modified.

Browser recovery covers refresh and reauthentication in
the same tab, not tab closure or cross-device recovery.

Receipt retention and long-term storage growth require
an operational policy.

Event synchronization assumes an append-only source.
Periodic full reconciliation remains necessary to detect
historical discrepancies outside queued event keys.

The browser regression consumes synthetic fixture data.
Use a disposable guarded environment only.

Full-scale deployment and final integration validation
remain separate release activities.
