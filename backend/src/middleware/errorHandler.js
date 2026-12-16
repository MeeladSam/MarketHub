'use strict';

const AppError = require('../utils/AppError');

/** Unknown route -> 404 in the standard error shape. */
function notFoundHandler(req, res, next) {
  next(new AppError(404, 'Route not found'));
}

/** Central error handler. Must be registered after all routes. */
// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, next) {
  const isProduction = process.env.NODE_ENV === 'production';
  const isClientError =
    err instanceof AppError || (Number.isInteger(err.status) && err.status >= 400 && err.status < 500);

  if (isClientError) {
    const statusCode = err.statusCode || err.status;
    return res.status(statusCode).json({ success: false, message: err.message });
  }

  // Unexpected error (database failure, bug). Log it fully, expose nothing in production.
  console.error(`[${req.id ?? '-'}] ${req.method} ${req.originalUrl}`, err);

  const body = { success: false, message: 'Internal server error' };
  if (!isProduction) body.error = err.message;
  return res.status(500).json(body);
}

module.exports = { notFoundHandler, errorHandler };