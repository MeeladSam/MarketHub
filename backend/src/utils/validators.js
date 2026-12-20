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
 * Deepest row reachable through page/limit (page * limit). OFFSET pagination reads and
 * discards every skipped row, so cost grows with depth. 10,000 matches Elasticsearch's
 * default max_result_window. Deeper browsing belongs to the Search feature or a keyset cursor.
 */
const MAX_RESULT_WINDOW = 10000;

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

/** Reads ?page= and ?limit= from req.query and enforces the result window. */
function parsePagination(query = {}) {
  const page = parseBoundedInt(query.page, 'page', { defaultValue: 1, min: 1, max: MAX_PAGE });
  const limit = parseBoundedInt(query.limit, 'limit', {
    defaultValue: DEFAULT_LIMIT,
    min: 1,
    max: MAX_LIMIT,
  });
  const offset = (page - 1) * limit;

  if (offset + limit > MAX_RESULT_WINDOW) {
    throw new AppError(
      400,
      `Requested page is too deep: page * limit must not exceed ${MAX_RESULT_WINDOW}. Narrow your request.`
    );
  }
  return { page, limit, offset };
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

/** Optional ?include=a,b. Returns a Set of allowed values. */
function parseIncludes(raw, allowed) {
  if (raw === undefined) return new Set();
  if (typeof raw !== 'string') throw new AppError(400, 'include must be a single comma-separated value');
  const values = raw
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean);
  if (values.some((v) => !allowed.includes(v))) {
    throw new AppError(400, `include supports only: ${allowed.join(', ')}`);
  }
  return new Set(values);
}

/** Escapes LIKE wildcards (uses '!' as the escape character, see ESCAPE '!' in the SQL). */
const escapeLike = (term) => term.replace(/[!%_]/g, '!$&');

const buildPagination = (page, limit, total) => ({
  page,
  limit,
  total,
  totalPages: total === 0 ? 0 : Math.min(Math.ceil(total / limit), Math.floor(MAX_RESULT_WINDOW / limit)),
});

module.exports = {
  MAX_RESULT_WINDOW,
  parseStoreId,
  parseProductId,
  parseSlug,
  parsePagination,
  parseSearchTerm,
  parseIncludes,
  escapeLike,
  buildPagination,
};
