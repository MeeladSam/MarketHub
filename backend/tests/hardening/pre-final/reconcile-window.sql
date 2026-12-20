-- Read-only. Run in an explicit, consistent snapshot of a quiescent copy.
-- Supply inclusive UTC lower and exclusive upper bounds as @start_utc and @end_utc.
-- Reject a NULL count. Check every interval on both sides, including the tail.
SELECT IF(@start_utc < @end_utc, COUNT(*), NULL) AS missing_or_different
FROM events e
LEFT JOIN events_partitioned p ON p.id=e.id AND p.occurred_at=e.occurred_at
WHERE e.occurred_at >= @start_utc AND e.occurred_at < @end_utc
  AND (p.id IS NULL OR NOT (
    p.tenant_id <=> e.tenant_id AND p.store_id <=> e.store_id
    AND p.customer_id <=> e.customer_id AND BINARY p.session_id <=> BINARY e.session_id
    AND BINARY p.event_type <=> BINARY e.event_type AND p.product_id <=> e.product_id
    AND p.order_id <=> e.order_id AND BINARY p.device <=> BINARY e.device
    AND BINARY p.country_code <=> BINARY e.country_code AND p.properties <=> e.properties
  ));

SELECT IF(@start_utc < @end_utc, COUNT(*), NULL) AS target_only
FROM events_partitioned p
LEFT JOIN events e ON e.id=p.id AND e.occurred_at=p.occurred_at
WHERE p.occurred_at >= @start_utc AND p.occurred_at < @end_utc
  AND e.id IS NULL;
