'use strict';

const AppError = require('../utils/AppError');
const { getTenantScope, isInScope } = require('../utils/tenantScope');
const { MAX_RESULT_WINDOW, parseStoreId } = require('../utils/validators');
const storeRepository = require('../repositories/storeRepository');
const searchService = require('../services/searchService');

function validationError(message) {
  return new AppError(400, message);
}

function parseOptionalPrice(value, fieldName) {
  if (value === undefined) return undefined;

  if (typeof value !== 'string' || value.trim() === '') {
    throw validationError(`${fieldName} must be a valid non-negative number`);
  }

  const parsed = Number(value);

  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 99999999.99) {
    throw validationError(`${fieldName} must be a valid non-negative number`);
  }

  return parsed;
}

function parsePositiveInteger(value, defaultValue, fieldName, maxValue) {
  if (value === undefined) return defaultValue;

  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) {
    throw validationError(`${fieldName} must be a positive integer`);
  }

  const parsed = Number(value);

  if (!Number.isSafeInteger(parsed) || parsed > maxValue) {
    throw validationError(`${fieldName} must not exceed ${maxValue}`);
  }

  return parsed;
}

function parseCategories(value) {
  if (value === undefined) return [];

  const categories = Array.isArray(value) ? value : [value];

  if (
    categories.length > 20 ||
    categories.some(
      (category) =>
        typeof category !== 'string' ||
        !category.trim() ||
        category.length > 100
    )
  ) {
    throw validationError(
      'Each category must be a non-empty string of at most 100 characters'
    );
  }

  return [...new Set(categories.map((category) => category.trim()))];
}

async function searchStoreProducts(req, res) {
  try {
    const storeId = parseStoreId(req.params.storeId);

    const store = await storeRepository.findById(storeId);

    if (!store || !isInScope(getTenantScope(req), store.tenantId)) {
      return res.status(404).json({
        success: false,
        message: 'Store not found'
      });
    }

    const {
      q,
      available,
      sortBy = 'relevance',
      sortOrder = 'asc'
    } = req.query;

    if (q !== undefined && (typeof q !== 'string' || q.trim().length > 100)) {
      throw validationError(
        'Search query must be a string of at most 100 characters'
      );
    }

    const categories = parseCategories(req.query.category);

    if (
      available !== undefined &&
      available !== 'true' &&
      available !== 'false'
    ) {
      throw validationError('Available must be true or false');
    }

    const minPrice = parseOptionalPrice(req.query.minPrice, 'minPrice');
    const maxPrice = parseOptionalPrice(req.query.maxPrice, 'maxPrice');

    if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
      throw validationError('minPrice cannot be greater than maxPrice');
    }

    const page = parsePositiveInteger(req.query.page, 1, 'page', 1000000);
    const limit = parsePositiveInteger(req.query.limit, 20, 'limit', 100);

    if (page * limit > MAX_RESULT_WINDOW) {
      throw validationError('Page exceeds the search limit. Narrow your search.');
    }
    const allowedSortBy = ['relevance', 'price', 'newest', 'title'];
    const allowedSortOrder = ['asc', 'desc'];

    if (!allowedSortBy.includes(sortBy)) {
      throw validationError('Invalid sortBy value');
    }

    if (!allowedSortOrder.includes(sortOrder)) {
      throw validationError('sortOrder must be asc or desc');
    }

    if (!process.env.ELASTICSEARCH_URL) {
      return res.status(503).json({ success: false, message: 'Product search is temporarily unavailable' });
    }
    const result = await searchService.searchProducts({
      storeId: store.id,
      tenantId: String(store.tenantId),
      currency: store.currency,
      q: q?.trim() || undefined,
      categories,
      minPrice,
      maxPrice,
      available: available === undefined ? undefined : available === 'true',
      sortBy,
      sortOrder,
      page,
      limit
    });

    return res.status(200).json({
      success: true,
      data: {
        ...result,
        maxPage: Math.floor(MAX_RESULT_WINDOW / limit),
        storeId: String(store.id)
      }
    });
  } catch (error) {
    if (error instanceof AppError && error.statusCode === 400) {
      return res.status(400).json({
        success: false,
        message: error.message
      });
    }

    console.error('Product search failed:', error.name);

    return res.status(503).json({
      success: false,
      message: 'Product search is temporarily unavailable'
    });
  }
}

module.exports = { searchStoreProducts };
