const { createApp } = require('./app');
const { createStoreAccessRepository } = require('./repositories/storeAccessRepository');
const { createStoreAccessService } = require('./services/storeAccessService');
const { runTransaction } = require('./config/run-transaction');
const pool = require('./config/database');
const { createRedisClient } = require('./config/redis');
const { getSecret } = require('./utils/token');
const { createIdentityRepository } = require('./repositories/identity.repository');
const { createSessionRepository } = require('./repositories/session.repository');
const { createCartRepository } = require('./repositories/cart.repository');
const { createSessionService } = require('./services/session.service');
const { createAuthService } = require('./services/auth.service');
const { createAccountService } = require('./services/account.service');
const { createProfileService } = require('./services/profile.service');
const { createTenantService } = require('./services/tenant.service');
const { createCartService } = require('./services/cart.service');

const monitor = require('./features/monitoring/database-monitor.service');
const replica = require('./config/replica');

const administratorRoles = ['admin'];

// Check the API's receipt contract without mutating stock or granting routine access.
async function checkAdjustmentSchema() {
    const [[schema]] = await pool.query({
        timeout: 1500,
        sql: `SELECT COUNT(*) AS valid_columns,
                (SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index)
                 FROM information_schema.statistics
                 WHERE table_schema=DATABASE() AND table_name='inventory_adjustment_requests'
                   AND index_name='PRIMARY' AND sub_part IS NULL) AS pk
            FROM information_schema.columns c
            JOIN information_schema.tables t USING (table_schema, table_name)
            WHERE c.table_schema=DATABASE() AND c.table_name='inventory_adjustment_requests'
              AND t.engine='InnoDB' AND FIND_IN_SET('select', c.privileges)
              AND (c.column_name='response_json' OR FIND_IN_SET('insert', c.privileges))
              AND (c.column_name NOT IN ('request_key','response_json') OR FIND_IN_SET('update', c.privileges))
              AND ((c.column_name IN ('tenant_id','store_id') AND c.column_type='int unsigned')
                OR (c.column_name='account_id' AND c.column_type='bigint unsigned')
                OR (c.column_name='request_key' AND c.column_type='varchar(128)' AND c.collation_name='ascii_bin')
                OR (c.column_name='request_hash' AND c.column_type='char(64)' AND c.collation_name='ascii_bin')
                OR (c.column_name='response_json' AND c.data_type='json' AND c.is_nullable='YES'))`
    });
    if (Number(schema.valid_columns) !== 6 || schema.pk !== 'tenant_id,store_id,account_id,request_key') {
        throw new Error('Inventory adjustments require migration 015 and receipt privileges');
    }
}

async function composeApplication() {
    if (process.env.MARKETHUB_IDENTITY_SCHEMA !== 'proposed-v1' ||
        process.env.CHECKOUT_IDEMPOTENCY_ENABLED !== 'true' ||
        ['DB_HOST', 'DB_NAME', 'DB_USER', 'REDIS_URL'].some(key => !process.env[key])) {
        throw Object.assign(new Error('Explicit identity schema, guard and dependencies required'), { code: 'MISSING_RUNTIME_CONFIGURATION' });
    }
    getSecret();
    const redis = createRedisClient(process.env.REDIS_URL, { allowReconnect: true });
    const ready = () => Promise.all([
        pool.query({ sql: 'SELECT 1 FROM mh_accounts LIMIT 0', timeout: 1500 }),
        checkAdjustmentSchema(),
        redis.ping()
    ]);
    async function close() {
        if (redis.isOpen) redis.destroy();
        await Promise.all([monitor.stop(), replica?.end(), pool.end()]);
    }
    try {
        // These probes require the exact schema used by the authenticated routes.
        await pool.query(`SELECT a.id, a.session_generation, l.customer_id, g.permission, s.is_active, r.request_key, p.checkout_order_id,
                          m.id AS movementId, o.id AS outboxId
            FROM mh_accounts a, mh_customer_links l, mh_store_grants g, mh_store_access s,
                 checkout_requests r, payments p, inventory_movements m, product_sync_outbox o LIMIT 0`);
        const [revisionIndex] = await pool.query(`SELECT GROUP_CONCAT(column_name ORDER BY seq_in_index) AS columns_list
            FROM information_schema.statistics
            WHERE table_schema=DATABASE() AND table_name='checkout_requests'
                AND index_name='uq_checkout_cart_revision' AND non_unique=0
            GROUP BY index_name`);
        if (revisionIndex[0]?.columns_list !== 'tenant_id,store_id,customer_id,cart_revision_digest') {
            throw new Error('Authenticated checkout requires migration 014');
        }
        if (process.env.MARKETHUB_CUSTOMER_PROVISIONING_STORES) {
            const [keys] = await pool.query(`SELECT table_name AS child, referenced_table_name AS parent,
                GROUP_CONCAT(CONCAT(column_name,'=',referenced_column_name) ORDER BY ordinal_position) AS pairs
                FROM information_schema.key_column_usage
                WHERE table_schema=DATABASE() AND referenced_table_schema=DATABASE()
                  AND constraint_name IN ('fk_customer_store_tenant','fk_link_store_customer')
                GROUP BY table_name, referenced_table_name, constraint_name`);
            const installed = (child, parent, pairs) =>
                keys.some(row => row.child === child && row.parent === parent && row.pairs === pairs);
            if (!installed('customers', 'stores', 'store_id=id,tenant_id=tenant_id') ||
                !installed('mh_customer_links', 'customers', 'store_id=store_id,customer_id=id')) {
                throw new Error('Automatic customer enrollment requires migration 013');
            }
        }
        await redis.connect();
        await ready();
        const { userRepository, tenantRepository, customerIdentityRepository, cartAccessRepository } = createIdentityRepository(pool);
        const prefix = process.env.MARKETHUB_REDIS_PREFIX || 'markethub';
        if (!/^[a-zA-Z0-9:_-]{1,120}$/.test(prefix)) throw new Error('Invalid Redis namespace');
        const sessionService = createSessionService(createSessionRepository(redis, { prefix: prefix + ':session' }),
            { ttl: Number(process.env.SESSION_TTL_SECONDS || 3600) });
        const cartRepository = createCartRepository(redis, { prefix: prefix + ':cart', ttl: Number(process.env.CART_TTL_SECONDS || 604800) });
        const storeAccessService = createStoreAccessService(
            createStoreAccessRepository({ pool, runTransaction })
        );
        const app = createApp({
            storeAccessService,
            sessionService, sessionAccount: userRepository.findById, userRepository, customerIdentityRepository, administratorRoles, ready,
            authService: createAuthService(userRepository, sessionService),
            profileService: createProfileService(userRepository),
            accountService: createAccountService(userRepository, { administratorRoles, manageableRoles: ['customer', 'merchant'] }),
            tenantService: createTenantService(tenantRepository),
            cartService: createCartService(cartRepository, cartAccessRepository),
            cartCleanup: cartRepository
        });
        monitor.start();
        return { app, close };
    } catch (error) {
        await close();
        throw error;
    }
}

module.exports = { composeApplication };
