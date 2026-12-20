#!/usr/bin/env bash
# Disposable fixtures only. Use a private mysql option file for the lab owner.
set -euo pipefail
[[ $# = 5 ]] || { echo "Usage: bash apply-lab.sh owner.cnf schema marker uuid clean|upgrade" >&2; exit 2; }
config=$1
schema=$2
marker=$3
uuid=$4
mode=$5
[[ $marker =~ ^[a-f0-9]{20,32}$ && $schema = "markethub_test_payment_$marker" ]]
[[ $uuid =~ ^[a-f0-9-]{36}$ && ( $mode = clean || $mode = upgrade ) ]]
config=$(realpath -- "$config")
cd -- "$(dirname -- "$0")/../../../.."
mysql_lab() { mysql --defaults-file="$config" --batch --skip-column-names "$schema" "$@"; }
test "$(mysql_lab -e 'SELECT @@server_uuid')" = "$uuid"
test "$(mysql_lab -e 'SELECT token FROM hardening_lab_marker')" = "$marker"
test "$(mysql_lab -e 'SELECT @@foreign_key_checks')" = 1
mysql_lab -e "CREATE TABLE IF NOT EXISTS lab_operations_history (
  version CHAR(3) PRIMARY KEY, checksum CHAR(64) NOT NULL, applied BOOLEAN NOT NULL DEFAULT FALSE
)"
steps=(011 012 013 014 015 016)
if [[ $mode = upgrade ]]; then
    steps=(011 012 014 015 016)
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
    mysql_lab -e "INSERT INTO lab_operations_history(version,checksum) VALUES ('$version','$checksum')"
    { echo 'SET SESSION lock_wait_timeout=10;'; cat -- "${files[0]}"; } | mysql_lab
    mysql_lab -e "UPDATE lab_operations_history SET applied=1 WHERE version='$version'"
done
test "$(mysql_lab -e "SELECT STATUS FROM information_schema.events WHERE EVENT_SCHEMA=DATABASE()
    AND EVENT_NAME='events_partitioned_sync_job'")" = DISABLED
mysql_lab -e 'SELECT version,applied FROM lab_operations_history ORDER BY version'
