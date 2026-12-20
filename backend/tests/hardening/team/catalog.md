# Storefront contract checks

Run only on a new disposable synthetic environment. These checks create accounts, grants, customer links and cart state. Discard the whole dedicated environment afterwards. Never use a development dataset, a shared service, a restored copy or the standalone storefront mutation test.

1. Follow the [lab guard setup](../environment/README.md) with fresh MySQL and Redis instances. Set the exact server UUID, generated lab token, scoped test account and Redis guard sentinel. Use the experiments fixture (checkout and payment fixtures plus `experiments/probe-fixture.sql`), migrations 001–010, `pre-final/events-fixture.sql` and the guarded `pre-final/apply-lab.sh` clean path through 016. Include SELECT, INSERT and UPDATE on inventory_adjustment_requests. Keep the event scheduler off. Check 16 products, no accounts and no store access rows. The lab account needs the ordinary fixture permissions including inserts on stores, products, access rows, accounts, grants and customer links. Never broaden a shared account.
2. Start a private single-node Elasticsearch instance on IPv4 loopback with a dedicated non-default HTTP port and cluster name beginning with `mh-p2-`. Use a clean process environment with the lab variables, a fresh JWT secret, `NODE_ENV=test`, `MARKETHUB_TEST_REDIS_URL` and `ELASTICSEARCH_URL=http://127.0.0.1:<port>`. Pin `MARKETHUB_LAB_ES_UUID` to the actual disposable cluster UUID from its startup identity. Choose an unused `ELASTICSEARCH_PRODUCT_INDEX` such as `mh_p2_catalog`. Keep unrelated application env files out of the working directory.
3. From the repository root after installing locked backend dependencies, run the following in the lab environment.

~~~sh
node backend/tests/hardening/team/catalog-fixture.js
node --test backend/tests/hardening/team/catalog.test.js
~~~

The first command checks the three services and inserts two enabled stores' access rows, one disabled store and five products. It invokes the existing bulk loader. Verify 21 products in MySQL and 21 indexed documents, including archived and inactive-store controls. The HTTP assertions check that public results hide those controls. No existing product is reassigned. If setup fails after SQL commit, discard the lab and start fresh.

The BIGINT fixture advances auto-increment. Use a separate small-ID fixture for merchant creation and checkout demonstrations. The ES window check assumes the standard 10,000-result window.
