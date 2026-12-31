'use strict';

/**
 * Error with an HTTP status. Anything thrown that is NOT an AppError is treated as an
 * unexpected server error and answered with a generic 500 message.
 */
class AppError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.isOperational = true;
    Error.captureStackTrace?.(this, this.constructor);
  }
}

module.exports = AppError;