'use strict';

const productService = require('../services/productService');
const { sendSuccess } = require('../utils/response');

async function getProduct(req, res) {
  const product = await productService.getProduct(req.params.productId);
  return sendSuccess(res, product, 'Product retrieved successfully');
}

async function getRelatedProducts(req, res) {
  const related = await productService.getRelatedProducts(req.params.productId);
  return sendSuccess(res, related, 'Related products retrieved successfully');
}

module.exports = { getProduct, getRelatedProducts };