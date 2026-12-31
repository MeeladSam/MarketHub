-- Reference schema only. Apply solely on isolated fixtures until Bana and Sulieman approve.
CREATE TABLE mh_accounts (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    email VARCHAR(254) CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_as_cs NOT NULL UNIQUE,
    full_name VARCHAR(100) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('customer','merchant','admin') NOT NULL DEFAULT 'customer',
    is_active BOOLEAN NOT NULL DEFAULT TRUE
) ENGINE=InnoDB;

CREATE TABLE mh_store_access (
    store_id INT UNSIGNED NOT NULL PRIMARY KEY,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    FOREIGN KEY (store_id) REFERENCES stores(id)
) ENGINE=InnoDB;

CREATE TABLE mh_customer_links (
    account_id BIGINT UNSIGNED NOT NULL,
    store_id INT UNSIGNED NOT NULL,
    customer_id BIGINT UNSIGNED NOT NULL,
    PRIMARY KEY (account_id, store_id),
    UNIQUE KEY uq_mh_customer_store (store_id, customer_id),
    FOREIGN KEY (account_id) REFERENCES mh_accounts(id),
    FOREIGN KEY (store_id) REFERENCES mh_store_access(store_id),
    FOREIGN KEY (customer_id) REFERENCES customers(id)
) ENGINE=InnoDB;

CREATE TABLE mh_store_grants (
    account_id BIGINT UNSIGNED NOT NULL,
    store_id INT UNSIGNED NOT NULL,
    permission ENUM('orders:read','orders:fulfill') NOT NULL,
    PRIMARY KEY (account_id, store_id, permission),
    FOREIGN KEY (account_id) REFERENCES mh_accounts(id),
    FOREIGN KEY (store_id) REFERENCES mh_store_access(store_id)
) ENGINE=InnoDB;
