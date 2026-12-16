'use strict';

const express = require('express');
const cors = require('cors');

const routes = require('./routes');
const requestLogger = require('./middleware/requestLogger');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');

const app = express();

app.use(requestLogger);
app.use(cors());
app.use(express.json());

// Health Check: keep your existing handler. This is a stand-in with the same intent.
app.get('/api/health', (req, res) => {
  res.status(200).json({ success: true, message: 'MarketHub API is running' });
});

// Storefront API: /api/stores, /api/stores/:slug, /api/stores/:storeId/products, /api/products/...
app.use('/api', routes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;