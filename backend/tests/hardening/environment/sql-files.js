const { readFile } = require('node:fs/promises');
const { performance } = require('node:perf_hooks');

async function runSqlFile(connection, path, onStatement = () => {}) {
    // The shipped fixtures and migrations delimit statements at the end of a line.
    // Their triggers each contain one INSERT, without a DELIMITER block.
    const contents = await readFile(path, 'utf8');
    const statements = contents.split(/;[ \t]*(?:\r?\n|$)/)
        .map((statement) => statement.replace(/^[ \t]*--[^\r\n]*(?:\r?\n|$)/gm, '').trim())
        .filter(Boolean);
    for (const [index, statement] of statements.entries()) {
        const start = performance.now();
        await connection.query(statement);
        onStatement({ statement: index + 1, milliseconds: Number((performance.now() - start).toFixed(3)) });
    }
}

module.exports = { runSqlFile };
