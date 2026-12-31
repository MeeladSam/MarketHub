const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openLab } = require('../environment/lab-guard');
const { contract } = require('./schema-contract.test');

test('T02 migrated fixture metadata and real strict boundaries',async t=>{
    const db=await openLab();
    t.after(()=>db.end());
    const [columns]=await db.query('SELECT TABLE_NAME AS tbl,COLUMN_NAME AS col,COLUMN_TYPE AS typ,COLLATION_NAME AS coll FROM information_schema.columns WHERE TABLE_SCHEMA=DATABASE()');
    for(const [table,fields] of Object.entries(contract)){
        for(const [field,type] of Object.entries(fields)){
            const row=columns.find(c=>c.tbl===table&&c.col===field);
            assert.equal(row?.typ,type,table+'.'+field);
            if(row.coll)assert.equal(row.coll,'utf8mb4_0900_ai_ci');
        }
    }
    const [[keys]]=await db.query("SELECT COUNT(*) AS n FROM information_schema.referential_constraints WHERE constraint_schema=DATABASE() AND constraint_name IN ('fk_customer_store_tenant','fk_link_store_customer','fk_orders_customer','fk_products_store','fk_items_order','fk_items_product','fk_payments_order')");
    assert.equal(keys.n,7);
    await db.beginTransaction();
    try{
        await assert.rejects(db.query("INSERT INTO stores(tenant_id,name,slug,currency,created_at) VALUES(2,'Duplicate','test-store','EUR',NOW())"),{code:'ER_DUP_ENTRY'});
        const insert=(sku,category,price)=>db.execute("INSERT INTO products(tenant_id,store_id,sku,title,category,price,stock_qty,created_at) VALUES(1,1,?,'Boundary',?,?,1,NOW())",[sku,category,price]);
        await insert('x'.repeat(40),'y'.repeat(60),'99999999.99');
        await assert.rejects(insert('x'.repeat(41),'y','1'),{code:'ER_DATA_TOO_LONG'});
        await assert.rejects(insert('new','y'.repeat(61),'1'),{code:'ER_DATA_TOO_LONG'});
        await assert.rejects(insert('new','y','100000000.00'),{code:'ER_WARN_DATA_OUT_OF_RANGE'});
        await db.execute("INSERT INTO customers(tenant_id,store_id,email,first_name,last_name,country_code,created_at) VALUES(1,1,?,?,?,'PS',NOW())",['u'.repeat(174)+'@example.invalid','😀'.repeat(60),'x'.repeat(60)]);
        await assert.rejects(db.execute("INSERT INTO customers(tenant_id,store_id,email,first_name,last_name,country_code,created_at) VALUES(1,1,'overflow@example.invalid',?,'Name','PS',NOW())",['😀'.repeat(61)]),{code:'ER_DATA_TOO_LONG'});
    }finally{await db.rollback();}
    console.log('T02 pinned domains, FK metadata, global slug and width boundaries passed');
});
