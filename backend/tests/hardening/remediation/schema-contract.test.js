const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

// Selected common column definitions transcribed from 6f0c886 docs/schema/schema-pre-final.sql.
// Later enum/FK changes remain in migrations 004 and 013.
const contract = {
    tenants: { id:'int unsigned',name:'varchar(120)',plan:"enum('basic','pro','enterprise')" },
    stores: { id:'int unsigned',tenant_id:'int unsigned',name:'varchar(120)',slug:'varchar(120)',currency:'char(3)' },
    customers: { id:'bigint unsigned',tenant_id:'int unsigned',store_id:'int unsigned',email:'varchar(190)',first_name:'varchar(60)',last_name:'varchar(60)',phone:'varchar(30)',city:'varchar(80)' },
    products: { id:'bigint unsigned',tenant_id:'int unsigned',store_id:'int unsigned',sku:'varchar(40)',title:'varchar(200)',category:'varchar(60)',price:'decimal(10,2)',stock_qty:'int' },
    orders: { id:'bigint unsigned',customer_id:'bigint unsigned',tenant_id:'int unsigned',store_id:'int unsigned',order_number:'varchar(24)',subtotal:'decimal(12,2)',shipping_fee:'decimal(10,2)',discount:'decimal(10,2)',total:'decimal(12,2)',channel:"enum('web','mobile','pos','api')" },
    order_items: { id:'bigint unsigned',order_id:'bigint unsigned',product_id:'bigint unsigned',unit_price:'decimal(10,2)',line_total:'decimal(12,2)' },
    payments: { id:'bigint unsigned',order_id:'bigint unsigned',provider_ref:'varchar(64)',amount:'decimal(12,2)' }
};
test('T02 offline representative fixture matches selected pinned release domains',()=>{
    const ddl=readFileSync(join(__dirname,'../environment/schema.sql'),'utf8').toLowerCase();
    for(const [table,columns] of Object.entries(contract)){
        const definition=ddl.split('create table '+table+' (')[1].split(';')[0];
        for(const [field,type] of Object.entries(columns)){
            assert.ok(definition.split('\n').some(line=>line.trim().startsWith(field+' '+type+' ')),table+'.'+field+' '+type);
        }
        assert.ok(definition.includes('charset=utf8mb4 collate=utf8mb4_0900_ai_ci'));
    }
    assert.match(ddl,/unique key uq_stores_slug \(slug\)/);
    assert.match(ddl,/unique key uq_products_store_sku \(store_id, sku\)/);
    assert.match(ddl,/unique key uq_customers_store_email \(store_id, email\)/);
    assert.match(ddl,/foreign key \(customer_id\) references customers\(id\)/);
});

test('concurrency fixture SKUs fit the product column and retain distinct UUIDs', async () => {
    const { createProduct, primaryScope } = require('../experiments/support');
    const skus = [];
    const pool = {
        async execute(sql, params) {
            assert.match(sql, /INSERT INTO products/);
            skus.push(params[2]);
            return [{ insertId: skus.length }];
        }
    };

    await createProduct(pool, primaryScope, 1);
    await createProduct(pool, primaryScope, 1);

    for (const sku of skus) {
        assert.ok(sku.length <= 40, 'SKU length ' + sku.length + ' exceeds VARCHAR(40)');
        assert.match(sku, /^HARD-[0-9a-f]{32}$/);
    }
    assert.equal(new Set(skus).size, 2);
});

module.exports={contract};
