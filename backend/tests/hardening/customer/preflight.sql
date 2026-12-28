-- Review only on a separately authorized copy before migration 013.
SELECT VERSION(), @@foreign_key_checks, @@session.lock_wait_timeout;
SELECT table_name, engine, table_rows, data_length, index_length
FROM information_schema.tables WHERE table_schema=DATABASE()
AND table_name IN ('tenants','stores','customers','mh_store_access','mh_customer_links','mh_accounts');
SELECT table_name,column_name,column_type,is_nullable,collation_name
FROM information_schema.columns WHERE table_schema=DATABASE()
AND table_name IN ('stores','customers','mh_customer_links') ORDER BY table_name,ordinal_position;
SELECT table_name,index_name,non_unique,GROUP_CONCAT(column_name ORDER BY seq_in_index) AS columns_in_order
FROM information_schema.statistics WHERE table_schema=DATABASE()
AND table_name IN ('customers','stores','mh_customer_links') GROUP BY table_name,index_name,non_unique;
SELECT table_name,constraint_name,column_name,referenced_table_name,referenced_column_name
FROM information_schema.key_column_usage WHERE table_schema=DATABASE()
AND table_name IN ('customers','stores','mh_customer_links') AND referenced_table_name IS NOT NULL
ORDER BY table_name,constraint_name,ordinal_position;
SELECT COUNT(*) AS invalid_customers FROM customers c LEFT JOIN stores s ON s.id=c.store_id
WHERE s.id IS NULL OR s.tenant_id<>c.tenant_id;
SELECT COUNT(*) AS invalid_links FROM mh_customer_links l
LEFT JOIN stores s ON s.id=l.store_id LEFT JOIN mh_store_access x ON x.store_id=l.store_id
LEFT JOIN customers c ON c.id=l.customer_id LEFT JOIN mh_accounts a ON a.id=l.account_id
WHERE c.id IS NULL OR a.id IS NULL OR s.id IS NULL OR x.store_id IS NULL
OR c.store_id<>s.id OR c.tenant_id<>s.tenant_id;
SELECT COUNT(*) AS duplicate_accounts FROM
(SELECT account_id,store_id FROM mh_customer_links GROUP BY account_id,store_id HAVING COUNT(*)>1) d;
SELECT COUNT(*) AS duplicate_customers FROM
(SELECT store_id,customer_id FROM mh_customer_links GROUP BY store_id,customer_id HAVING COUNT(*)>1) d;
SELECT object_name,lock_type,lock_status,COUNT(*) AS locks_held_or_pending
FROM performance_schema.metadata_locks WHERE object_schema=DATABASE()
AND object_name IN ('customers','stores','mh_customer_links') GROUP BY object_name,lock_type,lock_status;