// src/services/access/accessTypes.js

export const ACCESS_STATUS = Object.freeze({ ACTIVE: 'active', REVOKED: 'revoked' });
export const MERCHANT_STATUS = Object.freeze({ ACTIVE: 'active', SUSPENDED: 'suspended' });

/**
 * Error codes returned by the service. With a real API these map to HTTP responses:
 *   INVALID_REQUEST 400/422 | MERCHANT_NOT_FOUND, STORE_NOT_FOUND, ASSIGNMENT_NOT_FOUND 404
 *   MERCHANT_SUSPENDED 422  | DUPLICATE_ASSIGNMENT, ALREADY_REVOKED 409
 */
export const ACCESS_ERROR = Object.freeze({
  INVALID_REQUEST: 'INVALID_REQUEST',
  MERCHANT_NOT_FOUND: 'MERCHANT_NOT_FOUND',
  STORE_NOT_FOUND: 'STORE_NOT_FOUND',
  MERCHANT_SUSPENDED: 'MERCHANT_SUSPENDED',
  DUPLICATE_ASSIGNMENT: 'DUPLICATE_ASSIGNMENT',
  ASSIGNMENT_NOT_FOUND: 'ASSIGNMENT_NOT_FOUND',
  ALREADY_REVOKED: 'ALREADY_REVOKED',
});

export class AccessError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'AccessError';
    this.code = code;
  }
}

/** Safe, user-facing message for any thrown value. */
export function getErrorMessage(error) {
  if (error instanceof AccessError) return error.message;
  return 'Something went wrong. Please try again.';
}