-- Requires migration 012 and the full application event schema.
-- Pause event writers and synchronization callers before deployment.
-- Verify no active synchronization call before replacing the procedure.
-- The scheduler remains disabled until explicitly approved.
-- Review and restore routine-specific EXECUTE grants if required.

ALTER EVENT events_partitioned_sync_job DISABLE;

DROP PROCEDURE sync_partitioned_events;

DELIMITER $$

CREATE PROCEDURE sync_partitioned_events()
SQL SECURITY DEFINER
BEGIN
    DECLARE v_locked INT DEFAULT 0;
    DECLARE v_rows INT DEFAULT 0;
    DECLARE v_copied INT DEFAULT 0;

    DECLARE EXIT HANDLER FOR SQLEXCEPTION
    BEGIN
        ROLLBACK;
        DROP TEMPORARY TABLE IF EXISTS sync_batch;
        IF v_locked = 1 THEN
            DO RELEASE_LOCK('markethub_events_sync');
        END IF;
        RESIGNAL;
    END;

    SELECT GET_LOCK('markethub_events_sync',0)
    INTO v_locked;

    IF v_locked = 1 THEN

        CREATE TEMPORARY TABLE sync_batch (
            event_id BIGINT UNSIGNED PRIMARY KEY
        ) ENGINE=InnoDB;

        SET TRANSACTION ISOLATION LEVEL READ COMMITTED;
        START TRANSACTION;

        INSERT INTO sync_batch
        SELECT event_id
        FROM events_sync_queue
        ORDER BY event_id
        LIMIT 5000;

        SET v_rows = ROW_COUNT();

        INSERT INTO events_partitioned
        SELECT e.*
        FROM events e
        JOIN sync_batch b ON b.event_id = e.id
        ON DUPLICATE KEY UPDATE
            id = events_partitioned.id;

        SELECT COUNT(*) INTO v_copied
        FROM sync_batch b
        JOIN events e ON e.id = b.event_id
        JOIN events_partitioned p
          ON p.id = e.id
         AND p.occurred_at = e.occurred_at
         AND p.tenant_id <=> e.tenant_id
         AND p.store_id <=> e.store_id
         AND p.customer_id <=> e.customer_id
         AND BINARY p.session_id <=> BINARY e.session_id
         AND p.event_type <=> e.event_type
         AND p.product_id <=> e.product_id
         AND p.order_id <=> e.order_id
         AND p.device <=> e.device
         AND BINARY p.country_code <=> BINARY e.country_code
         AND p.properties <=> e.properties;

        IF v_copied <> v_rows THEN
            SIGNAL SQLSTATE '45000'
            SET MESSAGE_TEXT = 'Event synchronization incomplete or payload mismatch';
        END IF;

        DELETE q
        FROM events_sync_queue q
        JOIN sync_batch b ON b.event_id = q.event_id;

        UPDATE events_sync_state
        SET processed_rows = processed_rows + v_rows,
            last_success_at = NOW(6),
            last_batch_rows = v_rows
        WHERE id = 1;

        COMMIT;

        DROP TEMPORARY TABLE sync_batch;
        DO RELEASE_LOCK('markethub_events_sync');

    END IF;
END$$

DELIMITER ;
