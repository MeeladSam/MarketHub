# Run from the repository root in a clean PowerShell session.
param(
    [Parameter(Mandatory)][string] $IntegrityEnv,
    [Parameter(Mandatory)][string] $ProvisionEnv,
    [string] $BrowserEnv
)
$ErrorActionPreference = 'Stop'
if (Get-ChildItem Env: | Where-Object Name -Match '^(DB_|REDIS_|JWT_|MONITOR_|REPLICA_|MARKETHUB_(?!BROWSER_PACKAGE)|NODE_OPTIONS)') {
    throw 'Start in a clean session without inherited service endpoints.'
}
$jobs = @(
    @($IntegrityEnv, 'backend/tests/hardening/customer/integrity.test.js'),
    @($ProvisionEnv, 'backend/tests/hardening/customer/provision.test.js')
)
if ($BrowserEnv) {
    $jobs += ,@($BrowserEnv, 'backend/tests/hardening/bana/browser-smoke.cjs')
}
$paths = @()
foreach ($job in $jobs) {
    $file = (Resolve-Path -LiteralPath $job[0]).Path
    if ($paths -contains $file) { throw 'Use fresh, distinct disposable fixtures.' }
    $paths += $file
    $entries = Get-Content -LiteralPath $file
    if ($entries | Where-Object { $_ -notmatch '^(DB_(HOST|PORT|USER|PASSWORD|NAME)|MARKETHUB_(LAB_ID|LAB_SERVER_UUID|TEST_REDIS_URL)|JWT_SECRET)=[^\s]+$' }) {
        throw 'Unexpected lab configuration. Use only the nine documented settings.'
    }
    if ($entries.Count -ne 9) { throw 'Incomplete lab configuration.' }
    node "--env-file=$file" -e "const g=require('./backend/tests/hardening/environment/lab-guard'); (async()=>{await g.assertLabRedis(); const db=await g.openLab(); console.log((await db.query('SELECT VERSION() AS engine'))[0]); await db.end()})().catch(()=>process.exit(1))"
    if ($LASTEXITCODE) { throw 'Lab identity verification failed.' }
}
$env:NODE_ENV = 'test'
for ($i=0; $i -lt $jobs.Count; $i++) {
    $script = $jobs[$i][1]
    if ($script.EndsWith('.test.js')) {
        node "--env-file=$($paths[$i])" --test --test-reporter=tap $script
    } else {
        node "--env-file=$($paths[$i])" $script
    }
    if ($LASTEXITCODE) { throw "Demo failed in $script" }
}