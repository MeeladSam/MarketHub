'use strict';

const AppError = require('../utils/AppError');

/** Unknown route -> 404 in the standard error shape. */
function notFoundHandler(req, res, next) {
  next(new AppError(404, 'Route not found'));
}

/** Central error handler. Must be registered after all routes. */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const isClientError =
    err instanceof AppError && err.statusCode >= 400 && err.statusCode < 500;

  if (isClientError) {
    const statusCode = err.statusCode || err.status;
    return res.status(statusCode).json({ success: false, message: err.message });
  }

  // Unexpected error (database failure, bug). Log it fully, expose nothing in production.
  if (err instanceof URIError && err.status === 400) {
    return res.status(400).json({ success: false, message: 'Invalid catalog path' });
  }
  console.error('Catalog request failed', err.name);

  const body = { success: false, message: 'Internal server error' };

  return res.status(500).json(body);
}

module.exports = { notFoundHandler, errorHandler };
