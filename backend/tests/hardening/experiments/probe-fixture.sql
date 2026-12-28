-- Only the guarded disposable fixture provisioner should apply this file.
CREATE TABLE hardening_probe (
    seed_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    id INT UNSIGNED NOT NULL,
    bucket INT UNSIGNED NOT NULL,
    quantity INT NOT NULL,
    PRIMARY KEY (seed_id, id),
    KEY idx_hardening_bucket (seed_id, bucket, id)
) ENGINE=InnoDB;

CREATE TABLE hardening_effects (
    seed_id CHAR(36) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    operation_id INT UNSIGNED NOT NULL,
    PRIMARY KEY (seed_id, operation_id)
) ENGINE=InnoDB;
