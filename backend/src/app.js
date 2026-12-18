'use strict';

const express = require('express');
const cors = require('cors');

const routes = require('./routes');
const searchRoutes = require('./routes/searchRoutes');

const requestLogger = require('./middleware/requestLogger');
const {
  notFoundHandler,
  errorHandler
} = require('./middleware/errorHandler');

const app = express();

app.use(requestLogger);

app.use(cors({
  origin: 'http://localhost:5173'
}));

app.use(express.json());

app.get('/api/health', (req, res) => {
  res.status(200).json({
    status: 'ok',
    message: 'MarketHub API is running'
  });
});

// Feature 1: Storefront
app.use('/api', routes);

// Feature 2: Search
app.use('/api', searchRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
