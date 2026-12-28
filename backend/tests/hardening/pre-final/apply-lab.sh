#!/usr/bin/env bash
# Disposable fixtures only. Use a private mysql option file for the lab owner.
set -euo pipefail
[[ $# = 5 ]] || { echo "Usage: bash apply-lab.sh owner.cnf schema marker uuid clean|upgrade|from-014" >&2; exit 2; }
config=$1
schema=$2
marker=$3
uuid=$4
mode=$5
[[ $marker =~ ^[a-f0-9]{20,32}$ && $schema = "markethub_test_payment_$marker" ]]
[[ $uuid =~ ^[a-f0-9-]{36}$ && ( $mode = clean || $mode = upgrade || $mode = from-014 ) ]]
config=$(realpath -- "$config")
cd -- "$(dirname -- "$0")/../../../.."
mysql_lab() { mysql --defaults-file="$config" --batch --skip-column-names "$schema" "$@"; }
test "$(mysql_lab -e 'SELECT @@server_uuid')" = "$uuid"
test "$(mysql_lab -e 'SELECT token FROM hardening_lab_marker')" = "$marker"
test "$(mysql_lab -e 'SELECT @@foreign_key_checks')" = 1
test "$(mysql_lab -e 'SELECT @@global.event_scheduler')" = OFF
# 016 uses SELECT e.*. Refuse the old five-column fixture before any DDL.
test "$(mysql_lab -e "SELECT COUNT(*) FROM information_schema.columns e
    JOIN information_schema.columns p ON p.table_schema=e.table_schema AND p.table_name='events_partitioned'
      AND p.ordinal_position=e.ordinal_position AND p.column_name=e.column_name
      AND p.column_type=e.column_type AND p.collation_name <=> e.collation_name
      AND p.is_nullable=e.is_nullable
    WHERE e.table_schema=DATABASE() AND e.table_name='events' AND e.column_name IN
    ('id','tenant_id','store_id','customer_id','session_id','event_type','product_id','order_id','device','country_code','properties','occurred_at')")" = 12
test "$(mysql_lab -e "SELECT COUNT(*) FROM information_schema.columns WHERE table_schema=DATABASE()
    AND table_name IN ('events','events_partitioned')")" = 24
if [[ $mode = from-014 ]]; then
    test "$(mysql_lab -e "SELECT GROUP_CONCAT(version ORDER BY version) FROM lab_operations_history
        WHERE version BETWEEN '011' AND '014' AND applied=1")" = '011,012,013,014'
    test "$(mysql_lab -e "SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index)
        FROM information_schema.statistics WHERE table_schema=DATABASE() AND table_name='checkout_requests'
        AND index_name='uq_checkout_cart_revision' AND non_unique=0")" = 'tenant_id,store_id,customer_id,cart_revision_digest'
fi
mysql_lab -e "CREATE TABLE IF NOT EXISTS lab_operations_history (
  version CHAR(3) PRIMARY KEY, checksum CHAR(64) NOT NULL, applied BOOLEAN NOT NULL DEFAULT FALSE
)"
steps=(011 012 013 014 015 016)
if [[ $mode != clean ]]; then
    if [[ $mode = upgrade && $(mysql_lab -e "SELECT COUNT(*) FROM lab_operations_history WHERE version='013'") = 0 ]]; then
        steps=(011 012 014 015 016)
    fi
    # 013 was applied by the previous release. Verify the actual relationships.
    test "$(mysql_lab -e "SELECT COUNT(*) FROM information_schema.key_column_usage
      WHERE table_schema=DATABASE() AND referenced_table_schema=DATABASE()
      AND ((table_name='mh_customer_links' AND constraint_name='fk_link_store_customer' AND referenced_table_name='customers'
      AND ((ordinal_position=1 AND column_name='store_id' AND referenced_column_name='store_id')
        OR (ordinal_position=2 AND column_name='customer_id' AND referenced_column_name='id')))
      OR (table_name='customers' AND constraint_name='fk_customer_store_tenant' AND referenced_table_name='stores'
      AND ((ordinal_position=1 AND column_name='store_id' AND referenced_column_name='id')
        OR (ordinal_position=2 AND column_name='tenant_id' AND referenced_column_name='tenant_id'))))")" = 4
fi
for version in "${steps[@]}"; do
    files=(backend/migrations/proposed/"${version}"_*.sql)
    [[ ${#files[@]} = 1 && -f ${files[0]} ]]
    checksum=$(sha256sum "${files[0]}" | cut -d ' ' -f 1)
    record=$(mysql_lab -e "SELECT CONCAT(checksum,':',applied) FROM lab_operations_history WHERE version='$version'")
    if [[ -n $record ]]; then
        [[ $record = "$checksum:1" ]] || { echo "Review partial or changed migration $version" >&2; exit 3; }
        continue
    fi
    if [[ $version = 016 ]]; then
        test "$(mysql_lab -e "SELECT IS_FREE_LOCK('markethub_events_sync')")" = 1
        test "$(mysql_lab -e "SELECT STATUS FROM information_schema.events WHERE EVENT_SCHEMA=DATABASE()
            AND EVENT_NAME='events_partitioned_sync_job'")" = DISABLED
    fi
    mysql_lab -e "INSERT INTO lab_operations_history(version,checksum) VALUES ('$version','$checksum')"
    { echo 'SET SESSION lock_wait_timeout=10;'; cat -- "${files[0]}"; } | mysql_lab
    mysql_lab -e "UPDATE lab_operations_history SET applied=1 WHERE version='$version'"
done
test "$(mysql_lab -e "SELECT STATUS FROM information_schema.events WHERE EVENT_SCHEMA=DATABASE()
    AND EVENT_NAME='events_partitioned_sync_job'")" = DISABLED
# Procedure metadata is checked by the owner. HTTP application accounts need no EXECUTE.
test "$(mysql_lab -e "SELECT COUNT(*) FROM information_schema.routines WHERE routine_schema=DATABASE()
    AND routine_name='sync_partitioned_events' AND routine_type='PROCEDURE' AND security_type='DEFINER'
    AND routine_definition LIKE '%Event synchronization incomplete or payload mismatch%'")" = 1
mysql_lab -e 'SELECT version,applied FROM lab_operations_history ORDER BY version'
