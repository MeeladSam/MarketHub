
'use strict';

const path = require('node:path');

// Load the backend .env regardless of the current working directory.
require('dotenv').config({
  path: path.resolve(__dirname, '../../.env')
});

const db = require('../repositories/db');
const client = require('../config/elasticsearch');

const INDEX =
  process.env.ELASTICSEARCH_PRODUCT_INDEX || 'markethub_products';

const BATCH_SIZE = 1000;

function toSafeInteger(value, fieldName) {
  const number = Number(value);

  if (!Number.isSafeInteger(number)) {
    throw new Error(`Invalid ${fieldName}: ${value}`);
  }

  return number;
}

function toPrice(value) {
  const number = Number(value);

  if (!Number.isFinite(number)) {
    throw new Error(`Invalid product price: ${value}`);
  }

  return number;
}

function mapProduct(row) {
  return {
    id: String(row.id),
    tenant_id: toSafeInteger(row.tenant_id, 'tenant_id'),
    store_id: toSafeInteger(row.store_id, 'store_id'),
    sku: row.sku ?? null,
    title: row.title,
    category: row.category ?? null,
    price: toPrice(row.price),
    stock_qty: toSafeInteger(row.stock_qty, 'stock_qty'),
    is_active: Number(row.is_active) === 1,
    created_at: row.created_at ?? null
  };
}

async function main() {
  console.log(`Starting product indexing into "${INDEX}"...`);

  // Never create or replace an index automatically.
  const exists = await client.indices.exists({ index: INDEX });

  if (!exists) {
    throw new Error(
      `Index "${INDEX}" does not exist. No index was created or modified.`
    );
  }

  let lastId = '0';
  let indexed = 0;
  let failed = 0;
  let batchNumber = 0;

  while (true) {
    // Read every product belonging to a valid store/tenant pair.
    // Include inactive products so their is_active state is accurate.
    const rows = await db.query(
      `SELECT
         CAST(p.id AS CHAR) AS id,
         CAST(p.tenant_id AS CHAR) AS tenant_id,
         CAST(p.store_id AS CHAR) AS store_id,
         p.sku,
         p.title,
         p.category,
         CAST(p.price AS CHAR) AS price,
         p.stock_qty,
         p.is_active,
         p.created_at
       FROM products p
       INNER JOIN stores s
         ON s.id = p.store_id
        AND s.tenant_id = p.tenant_id
       WHERE p.id > CAST(? AS UNSIGNED)
       ORDER BY p.id ASC
       LIMIT ?`,
      [lastId, BATCH_SIZE],
      'elasticsearch.indexProducts'
    );

    if (rows.length === 0) {
      break;
    }

    const operations = [];

    for (const row of rows) {
      const product = mapProduct(row);

      operations.push({
        index: {
          _index: INDEX,
          _id: product.id
        }
      });

      operations.push(product);
    }

    const response = await client.bulk({
      operations,
      refresh: false
    });

    const errors = [];

    for (const item of response.items ?? []) {
      const result = item.index;

      if (!result || result.error || result.status >= 300) {
        failed += 1;

        if (errors.length < 5) {
          errors.push({
            id: result?._id,
            status: result?.status,
            error: result?.error
          });
        }
      } else {
        indexed += 1;
      }
    }

    batchNumber += 1;
    lastId = String(rows[rows.length - 1].id);

    console.log(
      `Batch ${batchNumber}: processed ${rows.length}, indexed ${indexed}, failed ${failed}`
    );

    if (response.errors || errors.length > 0) {
      console.error('Bulk indexing errors:', errors);

      throw new Error(
        `Indexing stopped because a batch contained errors. Indexed: ${indexed}, failed: ${failed}.`
      );
    }
  }

  // Make the indexed documents searchable.
  await client.indices.refresh({ index: INDEX });

  const countResult = await client.count({ index: INDEX });

  console.log('\nProduct indexing finished.');
  console.log(`Successfully indexed: ${indexed}`);
  console.log(`Failed: ${failed}`);
  console.log(`Total documents currently in index: ${countResult.count}`);
}

main()
  .catch((error) => {
    console.error('\nProduct indexing failed:', error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await Promise.allSettled([
      db.close(),
      client.close()
    ]);
  });
