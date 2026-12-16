const { createProvisioning, enrollmentPolicy } = require('./customer-provisioning');
const { runTransaction } = require('../config/run-transaction');
const { validateAccountId } = require('../utils/account.validation');
const { AuthError } = require('../services/auth.service');

const columns = 'CAST(id AS CHAR) AS id, email, full_name AS fullName, password_hash AS passwordHash, role, is_active AS isActive, CAST(session_generation AS CHAR) AS sessionGeneration';

function createIdentityRepository(pool) {
    const scopedAccountId = (id) => validateAccountId(id);

    async function fetchAccount(connection, id, lock = false) {
        const [[user]] = await connection.execute(
            'SELECT ' + columns + ' FROM mh_accounts WHERE id = CAST(? AS UNSIGNED)' + (lock ? ' FOR UPDATE' : ''),
            [scopedAccountId(id)]
        );
        return user ? { ...user, isActive: user.isActive === 1 } : null;
    }

    const findById = (id) => fetchAccount(pool, id);
    const userRepository = {
        findById,
        async findByEmail(email) {
            const [[user]] = await pool.execute('SELECT ' + columns + ' FROM mh_accounts WHERE email = ?', [email]);
            return user ? { ...user, isActive: user.isActive === 1 } : null;
        },
        async createCustomer({ email, fullName, passwordHash }) {
            // Read the ID as text on the same SQL connection. JS numbers cannot represent all BIGINT IDs.
            try {
                return await runTransaction(() => pool.getConnection(), async (connection) => {
                    await connection.execute('INSERT INTO mh_accounts (email, full_name, password_hash) VALUES (?, ?, ?)',
                        [email, fullName, passwordHash]);
                    const [[row]] = await connection.query('SELECT CAST(LAST_INSERT_ID() AS CHAR) AS id');
                    return fetchAccount(connection, row.id);
                });
            } catch (error) {
                if (error.code === 'ER_DUP_ENTRY') throw new AuthError('Email is already registered', 409);
                throw error;
            }
        },
        async updateProfile(id, { fullName }) {
            await pool.execute("UPDATE mh_accounts SET full_name = ? WHERE id = CAST(? AS UNSIGNED) AND role = 'customer' AND is_active",
                [fullName, scopedAccountId(id)]);
            const user = await findById(id);
            return user?.isActive && user.role === 'customer' ? user : null;
        },
        async updateManagedAccount({ actorId, targetId, administratorRoles, manageableRoles, changes }) {
            if (actorId === targetId) return null;
            return runTransaction(() => pool.getConnection(), async (connection) => {
                const ids = [scopedAccountId(actorId), scopedAccountId(targetId)].sort((a, b) => BigInt(a) < BigInt(b) ? -1 : 1);
                const users = new Map();
                for (const id of ids) users.set(id, await fetchAccount(connection, id, true));
                const actor = users.get(actorId);
                const target = users.get(targetId);
                if (!actor?.isActive || !administratorRoles.includes(actor.role) ||
                    !target || !manageableRoles.includes(target.role) || administratorRoles.includes(target.role) ||
                    (changes.role && !manageableRoles.includes(changes.role))) return null;
                if (changes.role && changes.role !== target.role) {
                    await connection.execute('DELETE FROM mh_store_grants WHERE account_id = CAST(? AS UNSIGNED)', [targetId]);
                }
                const role = changes.role ?? target.role;
                const active = changes.isActive ?? target.isActive;
                // 009's trigger also covers updates outside the app. Both use the previous generation.
                await connection.execute(
                    'UPDATE mh_accounts SET session_generation = session_generation + ?, role = ?, is_active = ? WHERE id = CAST(? AS UNSIGNED)',
                    [Number(role !== target.role || active !== target.isActive), role, active, targetId]);
                return fetchAccount(connection, targetId);
            });
        }
    };

    async function findCustomerScope(accountId, storeId) {
        const [[row]] = await pool.execute(`
            SELECT s.tenant_id AS tenantId, s.id AS storeId, CAST(c.id AS CHAR) AS customerId
            FROM mh_customer_links l
            JOIN mh_accounts a ON a.id = l.account_id AND a.is_active AND a.role = 'customer'
            JOIN mh_store_access access ON access.store_id = l.store_id AND access.is_active
            JOIN stores s ON s.id = l.store_id
            JOIN customers c ON c.id = l.customer_id AND c.store_id = s.id AND c.tenant_id = s.tenant_id
            WHERE l.account_id = CAST(? AS UNSIGNED) AND l.store_id = ?`, [scopedAccountId(accountId), storeId]);
        if (!row || !Number.isSafeInteger(Number(row.customerId))) return null;
        return { ...row, customerId: Number(row.customerId) };
    }

    return {
        userRepository,
        customerIdentityRepository: { findCustomerScope },
        cartAccessRepository: {
            ...createProvisioning(pool, enrollmentPolicy(process.env.MARKETHUB_CUSTOMER_PROVISIONING_STORES)),
            async canAccessStore(account, store) { return Boolean(await findCustomerScope(account, store)); },
            async productExistsInStore(store, product) {
                const [[found]] = await pool.execute(`SELECT p.id FROM products p
                    JOIN stores s ON s.id = p.store_id AND s.tenant_id = p.tenant_id
                    WHERE p.store_id = ? AND p.id = CAST(? AS UNSIGNED) AND p.is_active`, [store, product]);
                return Boolean(found);
            }
        },
        tenantRepository: {
            findAccountById: findById,
            async findStoreById(id) {
                const [[store]] = await pool.execute('SELECT store_id AS id, is_active AS active FROM mh_store_access WHERE store_id = ?', [id]);
                return store ? { id: store.id, isActive: store.active === 1 } : null;
            },
            async getStorePermissions(account, store) {
                const [rows] = await pool.execute(`SELECT g.permission FROM mh_store_grants g
                    JOIN mh_accounts a ON a.id = g.account_id AND a.is_active AND a.role = 'merchant'
                    JOIN mh_store_access access ON access.store_id = g.store_id AND access.is_active
                    WHERE g.account_id = CAST(? AS UNSIGNED) AND g.store_id = ?`, [scopedAccountId(account), store]);
                return rows.map(row => row.permission);
            }
        }
    };
}

module.exports = { createIdentityRepository };
