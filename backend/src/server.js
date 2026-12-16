'use strict';

require('dotenv').config();

const app = require('./app');
const { ping, close } = require('./repositories/db');

const PORT = process.env.PORT || 5000;

async function start() {
  // Fail fast: never start serving (and never fall back to mock data) without MySQL.
  try {
    await ping();
    console.log('MySQL connection verified');
  } catch (err) {
    console.error('Unable to connect to MySQL, server not started:', err.message);
    process.exit(1);
  }

  const server = app.listen(PORT, () => {
    console.log(
      `MarketHub API listening on port ${PORT} (NODE_ENV=${process.env.NODE_ENV || 'development'})`
    );
  });

  const shutdown = (signal) => {
    console.log(`${signal} received, shutting down`);
    server.close(async () => {
      try {
        await close();
      } finally {
        process.exit(0);
      }
    });
  };
  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  process.on('unhandledRejection', (reason) => {
    console.error('Unhandled promise rejection:', reason);
  });
}

start();