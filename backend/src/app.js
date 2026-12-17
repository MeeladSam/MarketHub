
const express = require('express');
const cors = require('cors');

const searchRoutes = require('./routes/searchRoutes');

const app = express();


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

app.use('/api', searchRoutes);

module.exports = app;
