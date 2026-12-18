# Isolated database hardening lab

Use only fresh, disposable instances with synthetic data. The schema in this directory is a representative subset of the MarketHub tables. It uses the observed legacy status values, types required by the repositories and migrations, and the existing simple order indexes. The selected commerce domains match the pinned pre-final schema (6f0c886), with deliberate differences in indexes and objects installed by later migrations. It does not reproduce the live dataset, every column, or every constraint. Verify real schema definitions separately before deployment.

## Provision a new lab

Use an already available local Docker daemon with Linux containers and an unused pair of TCP ports. Confirm Docker points to the intended local daemon. Set an explicit image tag and capture the actual MySQL and Redis versions in the results. The upstream MySQL 8.0.46 image and Ubuntu 8.0.46 packages can differ in packaging and settings.

From the repository root, use a separate PowerShell session for each run:

```powershell
$labId = [Guid]::NewGuid().ToString('N')
$labProject = 'mh-hardening-' + $labId
$composeFile = (Resolve-Path 'backend/tests/hardening/environment/compose.lab.yaml').Path
$env:MARKETHUB_LAB_ID = $labId
$env:MARKETHUB_LAB_MYSQL_VERSION = '8.4.13.1' # Use 8.0.46 for the comparison run.
$env:MARKETHUB_LAB_MYSQL_ROOT_PASSWORD = [Guid]::NewGuid().ToString('N')
$env:MARKETHUB_LAB_REDIS_PASSWORD = [Guid]::NewGuid().ToString('N')
$env:MARKETHUB_LAB_REDIS_PORT = '26379'
$env:DB_HOST = '127.0.0.1'
$env:DB_PORT = '23346'
$env:DB_NAME = 'markethub_test_payment_' + $labId
$env:DB_USER = 'mh_test_' + $labId.Substring(0, 15)
$env:DB_PASSWORD = [Guid]::NewGuid().ToString('N')
$env:MARKETHUB_TEST_REDIS_URL = "redis://:$($env:MARKETHUB_LAB_REDIS_PASSWORD)@127.0.0.1:$($env:MARKETHUB_LAB_REDIS_PORT)/13"
docker compose -p $labProject -f $composeFile up -d
docker compose -p $labProject -f $composeFile ps
```

Check that both services belong to the newly named Compose project and are bound only to loopback. Wait for MySQL initialization. The following commands constrain root access to the named lab container. Keep admin credentials in that session.

```powershell
function Invoke-MarketHubLabSql {
    param([Parameter(Mandatory)][string]$Sql)
    $Sql | docker compose -p $labProject -f $composeFile exec -T mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" exec mysql --user=root --batch --skip-column-names'
    if ($LASTEXITCODE -ne 0) { throw 'Isolated MySQL bootstrap failed.' }
}

$env:MARKETHUB_LAB_SERVER_UUID = (Invoke-MarketHubLabSql 'SELECT @@server_uuid;').Trim()
Invoke-MarketHubLabSql @"
CREATE DATABASE $env:DB_NAME CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE $env:DB_NAME;
CREATE TABLE hardening_lab_marker (token CHAR(32) NOT NULL PRIMARY KEY) ENGINE=InnoDB;
INSERT INTO hardening_lab_marker VALUES ('$labId');
"@

foreach ($path in @(
    'backend/tests/hardening/environment/schema.sql',
    'backend/tests/integration/checkout-fixture.sql',
    'backend/tests/integration/payment-fixture.sql',
    'backend/migrations/001_inventory_movements.sql',
    'backend/migrations/002_product_sync_outbox.sql',
    'backend/migrations/proposed/003_checkout_requests.sql',
    'backend/migrations/proposed/004_payment_management.sql'
)) {
    $sql = [IO.File]::ReadAllText((Resolve-Path $path).Path)
    Invoke-MarketHubLabSql ("USE " + $env:DB_NAME + ";" + [Environment]::NewLine + $sql)
}

Invoke-MarketHubLabSql @"
CREATE USER '$env:DB_USER'@'%' IDENTIFIED BY '$env:DB_PASSWORD';
GRANT SELECT ON $($env:DB_NAME).hardening_lab_marker TO '$env:DB_USER'@'%';
GRANT SELECT ON $($env:DB_NAME).tenants TO '$env:DB_USER'@'%';
GRANT SELECT ON $($env:DB_NAME).stores TO '$env:DB_USER'@'%';
GRANT SELECT ON $($env:DB_NAME).customers TO '$env:DB_USER'@'%';
GRANT SELECT, INSERT, UPDATE ON $($env:DB_NAME).products TO '$env:DB_USER'@'%';
GRANT SELECT, INSERT, UPDATE ON $($env:DB_NAME).orders TO '$env:DB_USER'@'%';
GRANT SELECT, INSERT ON $($env:DB_NAME).order_items TO '$env:DB_USER'@'%';
GRANT SELECT, INSERT, UPDATE ON $($env:DB_NAME).payments TO '$env:DB_USER'@'%';
GRANT SELECT, INSERT ON $($env:DB_NAME).inventory_movements TO '$env:DB_USER'@'%';
GRANT SELECT, INSERT, UPDATE ON $($env:DB_NAME).checkout_requests TO '$env:DB_USER'@'%';
GRANT SELECT ON $($env:DB_NAME).product_sync_outbox TO '$env:DB_USER'@'%';
"@

docker compose -p $labProject -f $composeFile exec -T -e "MARKETHUB_LAB_ID=$labId" redis sh -c 'REDISCLI_AUTH="$MARKETHUB_LAB_REDIS_PASSWORD" exec redis-cli -n 13 SET "markethub:hardening:$MARKETHUB_LAB_ID:guard" "$MARKETHUB_LAB_ID"'
```

MySQL's default database-level grant matching can treat underscores as wildcards. Table-level grants give the exact scope, and the guard allows only SELECT on the marker. The guard also checks server UUID, schema, authenticated account, marker and effective grants before test work. Redis uses database 13 in a second dedicated instance. Its sentinel is checked through the test connection. The cart and session tests use their own UUID key prefixes in addition to the instance and logical database.

## Run and verify

Run the backend suites from repository root after installing dependencies in the test checkout:

```powershell
node --test backend/tests/hardening/environment/lab-guard.test.js
node backend/tests/hardening/environment/run-baseline.js
```

The runner requires Redis. It runs Checkout against pristine fixtures, loads the merchant fixture after Checkout, then runs Customer Orders, Merchant Orders, authenticated integration and payments in order. Start a fresh lab with an unused pair of ports when repeating the run. Node reports the six top-level suites and nested tests. Run frontend tests, lint and build from the same source checkout.

For migration verification on an already migrated lab, use the lab administrator to add `DELETE` on the exact lab's `products` table to the test account:

```powershell
node backend/tests/hardening/environment/validate-migrations.js --verify-existing
```

For timed DDL validation, start a fresh lab, bootstrap the schema and the first two fixtures, and leave 001–004 unapplied. Use a separate lab run and account for migration privileges. The administrator creates a second canary schema named `markethub_guard_<labId>` with `hardening_lab_marker` using the same token and grants the migration account only `SELECT` on that table. On the generated data schema, grant the operations needed for migrations and probes, including `CREATE`, `ALTER`, `INDEX`, `REFERENCES`, `TRIGGER`, `SELECT`, `INSERT`, `UPDATE` and `DELETE`. Escape each underscore in the generated schema name when granting on `schema.*` and verify the escaped grant using `SHOW GRANTS`. The trigger definer uses `SELECT` on `products` and `INSERT` on `product_sync_outbox`. The separate marker schema keeps the migration account's write privileges away from the marker. Its generated data schema contains only fixtures.

```powershell
$env:MARKETHUB_LAB_ALLOW_DDL = '1'
node backend/tests/hardening/environment/validate-migrations.js
```

The validator reports timing per statement, including the two independent ALTER statements in 004. It holds a short metadata-lock blocker on `orders`, reports the observed wait state, and releases it. This timing includes intentional blocking. An unblocked execution should be measured separately. The validator also checks the new indexes and statuses, the three outbox trigger operations, transactional rollback, FK/UNIQUE/CHECK behavior and preservation of the two historical payment attempts. Fixture timings do not estimate shared-schema migration time.

Additional workloads may require exact-table grants for the probe tables and narrowly scoped reads from `performance_schema`. Administrative verification of the team's trigger definitions and recovery plan takes place separately. Save sanitized evidence outside Git, and verify the exact generated project and volumes before retiring the disposable environment.
