'use strict';

const { randomUUID } = require('node:crypto');

const SAFE_ID = /^[A-Za-z0-9_-]{8,64}$/;

/**
 * One log line per request: METHOD path status duration id.
 * The query string is not logged. The id is also returned in the X-Request-Id header
 * and appears in error logs, so a failing response can be matched to its stack trace.
 */
function requestLogger(req, res, next) {
  const incoming = req.get('x-request-id');
  req.id = incoming && SAFE_ID.test(incoming) ? incoming : randomUUID();
  res.setHeader('X-Request-Id', req.id);

  const start = process.hrtime.bigint();
  res.on('finish', () => {
    const ms = Number(process.hrtime.bigint() - start) / 1e6;
    const path = req.originalUrl.split('?')[0];
    const line = `${req.method} ${path} ${res.statusCode} ${ms.toFixed(1)}ms id=${req.id}`;
    if (res.statusCode >= 500) console.error(line);
    else console.log(line);
  });

  next();
}

module.exports = requestLogger;