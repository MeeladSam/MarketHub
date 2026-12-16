'use strict';

require('dotenv').config();

const fs = require('node:fs');
const path = require('node:path');
const db = require('../src/repositories/db');

const BASE = (process.env.API_BASE_URL || `http://localhost:${process.env.PORT || 5000}`).replace(/\/+$/, '');

function positiveInt(raw, fallback) {
  const n = Number.parseInt(raw ?? '', 10);
  return Number.isSafeInteger(n) && n > 0 ? n : fallback;
}

const REQUESTS = positiveInt(process.env.BENCH_REQUESTS, 100);
const WARMUP = positiveInt(process.env.BENCH_WARMUP, 5);
const CONCURRENCY = positiveInt(process.env.BENCH_CONCURRENCY, 1);

async function getData(p) {
  const res = await fetch(`${BASE}${p}`);
  if (!res.ok) throw new Error(`${p} -> HTTP ${res.status}`);
  return (await res.json()).data;
}

async function timeOne(url) {
  const start = process.hrtime.bigint();
  const res = await fetch(url);
  await res.arrayBuffer();
  return { ms: Number(process.hrtime.bigint() - start) / 1e6, status: res.status };
}

const percentile = (sorted, p) => sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];

async function measure(url, count, concurrency) {
  const samples = [];
  let issued = 0;
  let failures = 0;

  async function worker() {
    while (issued < count) {
      issued += 1;
      const result = await timeOne(url);
      if (result.status !== 200) failures += 1;
      samples.push(result.ms);
    }
  }

  const wallStart = process.hrtime.bigint();
  await Promise.all(Array.from({ length: concurrency }, worker));
  const wallMs = Number(process.hrtime.bigint() - wallStart) / 1e6;

  const sorted = [...samples].sort((a, b) => a - b);
  const round = (n) => Math.round(n * 10) / 10;
  return {
    requests: samples.length,
    failures,
    minMs: round(sorted[0]),
    p50Ms: round(percentile(sorted, 50)),
    p95Ms: round(percentile(sorted, 95)),
    p99Ms: round(percentile(sorted, 99)),
    maxMs: round(sorted[sorted.length - 1]),
    meanMs: round(samples.reduce((a, b) => a + b, 0) / samples.length),
    requestsPerSec: round((samples.length / wallMs) * 1000),
  };
}

async function main() {
  const health = await fetch(`${BASE}/api/health`).catch(() => null);
  if (!health) throw new Error(`API not reachable at ${BASE}. Start the server first.`);

  // Pick test targets from real data via the API itself.
  const stores = await getData('/api/stores?limit=50');
  const withProducts = stores.items.filter((s) => s.productCount > 0);
  if (!withProducts.length) throw new Error('No store with active products found.');
  const biggest = [...withProducts].sort((a, b) => b.productCount - a.productCount)[0];
  const smallest = [...withProducts].sort((a, b) => a.productCount - b.productCount)[0];

  const firstPage = await getData(`/api/stores/${biggest.id}/products?limit=12`);
  const product = firstPage.items[0];
  const deepPage = Math.min(firstPage.totalPages, Math.floor(10000 / 12));

  const scenarios = [
    ['stores.list', '/api/stores?limit=12'],
    ['stores.search', `/api/stores?q=${encodeURIComponent(biggest.slug.slice(0, 4))}`],
    ['store.detail', `/api/stores/${encodeURIComponent(biggest.slug)}`],
    ['store.products.firstPage (largest store)', `/api/stores/${biggest.id}/products?page=1&limit=12`],
    [`store.products.page${deepPage} (largest store, deepest allowed)`, `/api/stores/${biggest.id}/products?page=${deepPage}&limit=12`],
    ['store.products.firstPage (smallest store)', `/api/stores/${smallest.id}/products?page=1&limit=12`],
    ['product.detail', `/api/products/${product.id}`],
    ['product.related', `/api/products/${product.id}/related`],
  ];

  const env = {};
  try {
    const [v] = await db.query('SELECT VERSION() AS version, @@innodb_buffer_pool_size AS bufferPoolBytes', [], 'bench.env');
    env.mysql = v;
    env.tableRowsEstimate = await db.query(
      "SELECT TABLE_NAME AS tableName, TABLE_ROWS AS approxRows FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME IN ('stores','products','tenants')",
      [],
      'bench.sizes'
    );
  } catch (err) {
    env.error = `could not read environment: ${err.message}`;
  }

  const results = [];
  for (const [name, p] of scenarios) {
    const url = `${BASE}${p}`;
    await measure(url, WARMUP, 1); // warm-up, not recorded
    const stats = await measure(url, REQUESTS, CONCURRENCY);
    results.push({ scenario: name, path: p, ...stats });
    console.log(`measured: ${name}`);
  }

  console.table(results.map(({ path: _path, ...row }) => row));

  const report = {
    takenAt: new Date().toISOString(),
    node: process.version,
    base: BASE,
    settings: { requestsPerScenario: REQUESTS, warmup: WARMUP, concurrency: CONCURRENCY },
    targets: {
      biggestStore: { id: biggest.id, activeProducts: biggest.productCount },
      smallestStore: { id: smallest.id, activeProducts: smallest.productCount },
    },
    environment: env,
    results,
  };

  const dir = path.join(__dirname, '..', 'bench-results');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `bench-${report.takenAt.replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(file, JSON.stringify(report, null, 2));
  console.log(`\nSaved ${file}`);
  console.log('Note: table row counts above are InnoDB estimates. Latencies include HTTP and MySQL on this machine.');
}

main()
  .catch((err) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => db.close());