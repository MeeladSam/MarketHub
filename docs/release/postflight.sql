-- Read-only owner checks for 014-016. All flags must be 1.
-- Run on the selected schema under a writer pause. Also review grants and definers.
SELECT
    @@global.event_scheduler IN ('OFF','DISABLED') AS scheduler_off,
    EXISTS (SELECT 1 FROM information_schema.events
            WHERE event_schema=DATABASE() AND event_name='events_partitioned_sync_job'
              AND status='DISABLED') AS job_disabled,
    IS_FREE_LOCK('markethub_events_sync') AS sync_idle,
    EXISTS (SELECT 1 FROM information_schema.triggers
            WHERE trigger_schema=DATABASE() AND trigger_name='events_sync_enqueue'
              AND event_object_table='events' AND action_timing='AFTER'
              AND event_manipulation='INSERT') AS trigger_present,
    EXISTS (SELECT 1 FROM information_schema.routines
            WHERE routine_schema=DATABASE() AND routine_name='sync_partitioned_events'
              AND routine_type='PROCEDURE' AND security_type='DEFINER'
              -- SHA-256 of the LF-normalized 016 BEGIN through END body.
              AND SHA2(REPLACE(routine_definition,CHAR(13),''),256)=
              '2fc5618f225b616a5700c21ac21260a8fb0848ab8f50e544c387e160a72a4108') AS procedure_016,
    EXISTS (SELECT 1 FROM events_sync_state WHERE id=1) AS checkpoint_present,
    EXISTS (SELECT 1 FROM information_schema.tables
            WHERE table_schema=DATABASE() AND table_name='inventory_adjustment_requests'
              AND engine='InnoDB') AS transactional_receipts,
    (SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index)
     FROM information_schema.statistics WHERE table_schema=DATABASE()
       AND table_name='inventory_adjustment_requests' AND index_name='PRIMARY' AND sub_part IS NULL)
       = 'tenant_id,store_id,account_id,request_key' AS receipt_key,
    (SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index)
     FROM information_schema.statistics WHERE table_schema=DATABASE()
       AND table_name='checkout_requests' AND index_name='uq_checkout_cart_revision' AND non_unique=0)
       = 'tenant_id,store_id,customer_id,cart_revision_digest' AS checkout_guard;
