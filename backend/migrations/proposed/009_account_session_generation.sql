-- Proposal. Requires 006 and DBA approval for the trigger. Apply before new app writers.
ALTER TABLE mh_accounts ADD COLUMN session_generation BIGINT UNSIGNED NOT NULL DEFAULT 0;

CREATE TRIGGER mh_accounts_revoke BEFORE UPDATE ON mh_accounts
FOR EACH ROW SET NEW.session_generation = OLD.session_generation +
    IF(OLD.is_active <> NEW.is_active OR OLD.role <> NEW.role OR
       BINARY OLD.password_hash <> BINARY NEW.password_hash, 1, 0);
