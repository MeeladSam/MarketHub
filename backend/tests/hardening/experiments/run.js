const { assertLabEnvironment, openLab } = require('../environment/lab-guard');

const commands = ['oversell', 'isolation', 'deadlocks', 'locks'];

function emit(result) {
    process.stdout.write(JSON.stringify(result) + '\n');
}

async function main() {
    const command = process.argv[2] ?? 'all';
    if (process.argv.length > 3 || ![...commands, 'all'].includes(command)) {
        throw new TypeError('Usage: node --env-file=<dedicated fixture env> run.js [all|oversell|isolation|deadlocks|locks]');
    }
    assertLabEnvironment();
    const verified = await openLab();
    try {
        const [[metadata]] = await verified.query(`SELECT VERSION() AS mysqlVersion, DATABASE() AS fixtureSchema,
            @@transaction_isolation AS sessionIsolation, @@autocommit AS autocommit, @@port AS internalPort,
            @@innodb_deadlock_detect AS deadlockDetection`);
        emit({ experiment: 'environment', mode: command, nodeVersion: process.version, ...metadata });
    } finally {
        await verified.end();
    }

    process.env.CHECKOUT_IDEMPOTENCY_ENABLED = 'true';
    // Load the real pool only after the fixture-specific marker, transport and grants are validated.
    const pool = require('../../../src/config/database');
    const checkout = require('../../../src/features/checkout/checkout.service');
    const repository = require('../../../src/features/checkout/checkout.repository');
    const payments = require('../../../src/features/payments/payment.repository');
    const contexts = { pool, checkout, repository, payments };
    try {
        for (const selected of command === 'all' ? commands : [command]) {
            const { [selected]: execute } = require('./' + selected);
            await execute(contexts, emit);
        }
    } finally {
        await pool.end();
    }
}

main().catch((error) => {
    // Run output contains only synthetic fixture information. Driver SQL and credentials are omitted.
    console.error(error.stack ?? error.message);
    process.exitCode = 1;
});
