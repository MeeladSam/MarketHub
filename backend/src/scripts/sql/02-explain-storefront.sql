-- EXPLAIN ANALYZE (MySQL 8.0.18+) EXECUTES each query and reports actual timings and row counts.
-- Read-only, but run it on a dev/staging copy. Set the variables from real rows first.

SET @store_id   = 1;
SET @tenant_id  = 1;      -- must equal stores.tenant_id for @store_id
SET @product_id = 1;      -- an active product of @store_id
SET @category   = 'Audio';-- that product's category

-- Q1 store list with search (leading-wildcard LIKE: expect a scan of `stores`)
EXPLAIN ANALYZE
SELECT CAST(s.id AS CHAR) AS id, s.slug, s.name, s.currency, s.created_at AS createdAt
  FROM stores s
 WHERE (s.name LIKE '%a%' ESCAPE '!' OR s.slug LIKE '%a%' ESCAPE '!')
 ORDER BY s.name ASC, s.id ASC
 LIMIT 12 OFFSET 0;

-- Q2 active product counts for one page of stores (most likely slow query at scale)
EXPLAIN ANALYZE
SELECT p.store_id AS storeId, COUNT(*) AS productCount
  FROM products p
 INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
 WHERE p.store_id IN (1, 2, 3) AND p.is_active = 1
 GROUP BY p.store_id;

-- Q3 store by slug
EXPLAIN ANALYZE
SELECT CAST(s.id AS CHAR) AS id, s.tenant_id, s.slug, s.name, s.currency, s.created_at
  FROM stores s WHERE s.slug = 'urban-thread' LIMIT 1;

-- Q4a store products, deferred join, FIRST page
EXPLAIN ANALYZE
SELECT CAST(p.id AS CHAR) AS id, CAST(p.store_id AS CHAR) AS storeId, p.sku, p.title, p.category,
       CAST(p.price AS CHAR) AS price, p.stock_qty AS stockQty, p.created_at AS createdAt
  FROM (SELECT pp.id FROM products pp
         WHERE pp.store_id = CAST(@store_id AS UNSIGNED) AND pp.tenant_id = @tenant_id AND pp.is_active = 1
         ORDER BY pp.created_at DESC, pp.id DESC LIMIT 12 OFFSET 0) page
 INNER JOIN products p ON p.id = page.id
        AND p.store_id = CAST(@store_id AS UNSIGNED) AND p.tenant_id = @tenant_id
 ORDER BY p.created_at DESC, p.id DESC;

-- Q4b store products, deferred join, DEEP page (largest allowed offset)
EXPLAIN ANALYZE
SELECT CAST(p.id AS CHAR) AS id, p.title
  FROM (SELECT pp.id FROM products pp
         WHERE pp.store_id = CAST(@store_id AS UNSIGNED) AND pp.tenant_id = @tenant_id AND pp.is_active = 1
         ORDER BY pp.created_at DESC, pp.id DESC LIMIT 12 OFFSET 9984) page
 INNER JOIN products p ON p.id = page.id
        AND p.store_id = CAST(@store_id AS UNSIGNED) AND p.tenant_id = @tenant_id
 ORDER BY p.created_at DESC, p.id DESC;

-- Q4c COMPARISON: plain OFFSET at the same depth. Keep whichever the numbers favor.
EXPLAIN ANALYZE
SELECT CAST(p.id AS CHAR) AS id, p.title
  FROM products p
 WHERE p.store_id = CAST(@store_id AS UNSIGNED) AND p.tenant_id = @tenant_id AND p.is_active = 1
 ORDER BY p.created_at DESC, p.id DESC
 LIMIT 12 OFFSET 9984;

-- Q5 count for pagination
EXPLAIN ANALYZE
SELECT COUNT(*) AS total FROM products p
 WHERE p.store_id = CAST(@store_id AS UNSIGNED) AND p.tenant_id = @tenant_id AND p.is_active = 1;

-- Q6 product by id (note which partitions/indexes are touched)
EXPLAIN ANALYZE
SELECT CAST(p.id AS CHAR) AS id, p.tenant_id, p.title, s.slug
  FROM products p
 INNER JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
 WHERE p.id = CAST(@product_id AS UNSIGNED) AND p.is_active = 1 LIMIT 1;

-- Q7 related: same category
EXPLAIN ANALYZE
SELECT CAST(p.id AS CHAR) AS id, p.title
  FROM products p
 WHERE p.store_id = CAST(@store_id AS UNSIGNED) AND p.tenant_id = @tenant_id AND p.is_active = 1
   AND p.id <> CAST(@product_id AS UNSIGNED) AND p.category <=> @category
 ORDER BY p.created_at DESC, p.id DESC LIMIT 4;

-- Q8 related: other categories (runs only when Q7 returns fewer than 4 rows)
EXPLAIN ANALYZE
SELECT CAST(p.id AS CHAR) AS id, p.title
  FROM products p
 WHERE p.store_id = CAST(@store_id AS UNSIGNED) AND p.tenant_id = @tenant_id AND p.is_active = 1
   AND p.id <> CAST(@product_id AS UNSIGNED) AND NOT (p.category <=> @category)
 ORDER BY p.created_at DESC, p.id DESC LIMIT 4;

-- Q9 categories (opt-in ?include=categories)
EXPLAIN ANALYZE
SELECT DISTINCT p.category FROM products p
 WHERE p.store_id = CAST(@store_id AS UNSIGNED) AND p.tenant_id = @tenant_id
   AND p.is_active = 1 AND p.category IS NOT NULL
 ORDER BY p.category ASC;