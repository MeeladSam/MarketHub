'use strict';

const AppError = require('./AppError');

// Column ranges: stores.id is INT UNSIGNED, products.id is BIGINT UNSIGNED.
const MAX_INT_UNSIGNED = 4294967295n;
const MAX_BIGINT_UNSIGNED = 18446744073709551615n;

const MAX_PAGE = 100000;
const DEFAULT_LIMIT = 12;
const MAX_LIMIT = 50;
const MAX_SEARCH_LENGTH = 100;

/**
 * Validates a numeric ID WITHOUT converting it to a JS Number, so BIGINT values
 * never lose precision. Returns the original digit string.
 */
function parseId(value, name, max) {
  const valid =
    typeof value === 'string' && /^[1-9]\d{0,19}$/.test(value) && BigInt(value) <= max;
  if (!valid) throw new AppError(400, `Invalid ${name}`);
  return value;
}

const parseStoreId = (value) => parseId(value, 'store id', MAX_INT_UNSIGNED);
const parseProductId = (value) => parseId(value, 'product id', MAX_BIGINT_UNSIGNED);

function parseSlug(value) {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,255}$/.test(value)) {
    throw new AppError(400, 'Invalid store slug');
  }
  return value;
}

function parseBoundedInt(raw, name, { defaultValue, min, max }) {
  if (raw === undefined) return defaultValue;
  if (typeof raw !== 'string' || !/^\d+$/.test(raw)) {
    throw new AppError(400, `${name} must be a positive integer`);
  }
  const n = Number(raw);
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new AppError(400, `${name} must be between ${min} and ${max}`);
  }
  return n;
}

/** Reads ?page= and ?limit= from req.query. */
function parsePagination(query = {}) {
  const page = parseBoundedInt(query.page, 'page', { defaultValue: 1, min: 1, max: MAX_PAGE });
  const limit = parseBoundedInt(query.limit, 'limit', {
    defaultValue: DEFAULT_LIMIT,
    min: 1,
    max: MAX_LIMIT,
  });
  return { page, limit, offset: (page - 1) * limit };
}

/** Optional ?q= search term. Returns '' when absent or blank. */
function parseSearchTerm(raw) {
  if (raw === undefined) return '';
  if (typeof raw !== 'string') throw new AppError(400, 'q must be a single text value');
  const term = raw.trim();
  if (term.length > MAX_SEARCH_LENGTH) {
    throw new AppError(400, `q must be at most ${MAX_SEARCH_LENGTH} characters`);
  }
  return term;
}

/** Escapes LIKE wildcards (uses '!' as the escape character, see ESCAPE '!' in the SQL). */
const escapeLike = (term) => term.replace(/[!%_]/g, '!$&');

const buildPagination = (page, limit, total) => ({
  page,
  limit,
  total,
  totalPages: total === 0 ? 0 : Math.ceil(total / limit),
});

module.exports = {
  parseStoreId,
  parseProductId,
  parseSlug,
  parsePagination,
  parseSearchTerm,
  escapeLike,
  buildPagination,
};