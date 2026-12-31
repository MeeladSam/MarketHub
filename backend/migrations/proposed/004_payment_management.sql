-- Proposal only. Apply to an approved schema after testing and team review.
-- Appended ENUM values preserve the meanings and order of existing values.
ALTER TABLE orders
    MODIFY COLUMN status ENUM('pending','paid','fulfilled','shipped','delivered','cancelled','refunded','confirmed','processing') NOT NULL;

ALTER TABLE payments
    MODIFY COLUMN status ENUM('authorized','captured','failed','refunded','unpaid') NOT NULL,
    ADD COLUMN checkout_order_id BIGINT UNSIGNED NULL,
    ADD UNIQUE KEY uq_payments_checkout_order (checkout_order_id),
    ADD CONSTRAINT ck_payments_checkout_order CHECK (checkout_order_id IS NULL OR checkout_order_id = order_id);
