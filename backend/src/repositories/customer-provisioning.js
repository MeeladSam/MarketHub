const { runTransaction } = require('../config/run-transaction');
const { CartError } = require('../services/cart.service');

function enrollmentPolicy(value = '') {
    const scopes = new Set();
    if (value) {
        for (const entry of value.split(',')) {
            if (!/^[1-9]\d{0,9}:[1-9]\d{0,9}$/.test(entry) ||
                entry.split(':').some(n => Number(n) > 4294967295)) {
                throw new Error('Invalid provisioning scope (expected tenant:store)');
            }
            scopes.add(entry);
        }
    }
    return scopes;
}

function createProvisioning(pool, scopes) {
    const denied = () => new CartError('Store access denied', 403);
    const conflict = () => new CartError('Cannot create a store profile. Contact support to verify ownership.', 409);

    async function scope(db, store, lock = false) {
        const [[row]] = await db.execute(`
            SELECT s.tenant_id AS tenant, t.country_code AS country
            FROM stores s JOIN tenants t ON s.tenant_id=t.id
            JOIN mh_store_access x ON x.store_id=s.id AND x.is_active=1
            WHERE s.id=?` + (lock ? ' FOR SHARE' : ''), [store]);
        if (!row || !scopes.has(row.tenant + ':' + store)) throw denied();
        return row;
    }

    // A GET never enrolls a shopper or reads old Redis data for an unlinked account.
    async function canStart(account, store) {
        if (!scopes.size) return false;
        await scope(pool, store);
        const [[row]] = await pool.execute(`
            SELECT a.id FROM mh_accounts a LEFT JOIN mh_customer_links l
              ON l.account_id=a.id AND l.store_id=?
            WHERE a.id=CAST(? AS UNSIGNED) AND a.role='customer' AND a.is_active=1
              AND l.customer_id IS NULL`, [store, account]);
        return Boolean(row);
    }

    async function provision(account, store, product, generation, quantity) {
        if (!scopes.size || typeof generation !== 'string') throw denied();
        async function attempt(db, recovery) {
            // Serialize first purchases on an existing account, never on a missing link.
            const [[buyer]] = await db.execute(`
                SELECT email, full_name AS name FROM mh_accounts
                WHERE id=CAST(? AS UNSIGNED) AND role='customer' AND is_active=1
                  AND session_generation=CAST(? AS UNSIGNED) FOR UPDATE`, [account, generation]);
            if (!buyer) throw denied();
            const { tenant, country } = await scope(db, store, true);
            const [[item]] = await db.execute(`
                SELECT stock_qty FROM products WHERE id=CAST(? AS UNSIGNED) AND tenant_id=?
                AND store_id=? AND is_active=1 FOR SHARE`, [product, tenant, store]);
            if (!item) throw new CartError('Product not found in this store', 404);

            // The account lock serializes enrollment. This first consistent read
            // starts its snapshot after the lock, without locking missing link gaps.
            const [[link]] = await db.execute(`
                SELECT CAST(c.id AS CHAR) AS id FROM mh_customer_links l
                LEFT JOIN customers c ON c.id=l.customer_id AND c.store_id=l.store_id AND c.tenant_id=?
                WHERE l.account_id=CAST(? AS UNSIGNED) AND l.store_id=?`, [tenant, account, store]);
            if (link) {
                if (!link.id || !Number.isSafeInteger(Number(link.id))) throw denied();
                return;
            }
            if (recovery) throw conflict();
            if (quantity > item.stock_qty) throw new CartError('Insufficient stock for the requested quantity', 409);

            const parts = buyer.name.trim().split(/\s+/u);
            const first = parts.shift();
            const last = parts.join(' ');
            if (!first || [...first].length > 80 || [...last].length > 80) {
                throw new CartError('Update your profile name before shopping in this store.', 409);
            }
            await db.execute(`INSERT INTO customers
                (tenant_id,store_id,email,first_name,last_name,country_code,created_at)
                VALUES (?,?,?,?,?,?,UTC_TIMESTAMP())`, [tenant, store, buyer.email, first, last, country]);
            const [[created]] = await db.query('SELECT CAST(LAST_INSERT_ID() AS CHAR) AS id');
            if (!Number.isSafeInteger(Number(created.id))) throw conflict();
            await db.execute(`INSERT INTO mh_customer_links (account_id,store_id,customer_id)
                VALUES (CAST(? AS UNSIGNED),?,CAST(? AS UNSIGNED))`, [account, store, created.id]);
        }
        const run = recovery => runTransaction(() => pool.getConnection(), db => attempt(db, recovery));
        try {
            await run(false);
        } catch (err) {
            if (err.code !== 'ER_DUP_ENTRY') throw err;
            // The failed customer insert/link transaction has rolled back. Only a
            // verified scoped link can win. Never adopt an email-matching row.
            await run(true);
        }
    }
    return { canStart, provision };
}

module.exports = { createProvisioning, enrollmentPolicy };