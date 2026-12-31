const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { openLab } = require('../environment/lab-guard');

test('D04 real MySQL preserves high IDs and rejects unsafely large orders', async t => {
    const sql = await openLab();
    t.after(()=>sql.end());
    const pool = require('../../../src/config/database');
    t.after(()=>pool.end());
    const { createIdentityRepository } = require('../../../src/repositories/identity.repository');
    const checkout = require('../../../src/features/checkout/checkout.service');
    const orders = require('../../../src/features/customer-orders/orders.service');
    const max = '9007199254740991', high = '9007199254740993';
    for(const id of [max,high]){
        await sql.execute("INSERT INTO products(id,tenant_id,store_id,sku,title,category,price,stock_qty,created_at) VALUES(CAST(? AS UNSIGNED),1,1,?,'Boundary','Fixture',1.25,10,NOW())",[id,'D04-'+id]);
    }
    const [rows]=await pool.execute('SELECT id FROM products WHERE id IN (CAST(? AS UNSIGNED),CAST(? AS UNSIGNED)) ORDER BY id',[max,high]);
    assert.deepEqual(rows.map(x=>x.id),[Number(max),high]);
    const account='9007199254740993';
    await sql.execute("INSERT INTO mh_accounts(id,email,full_name,password_hash,role) VALUES(CAST(? AS UNSIGNED),?,'Boundary Fixture','unused','customer')",[account,randomUUID()+'@example.invalid']);
    await sql.execute('INSERT IGNORE INTO mh_store_access(store_id) VALUES(1)');
    await sql.execute('INSERT INTO mh_customer_links VALUES(CAST(? AS UNSIGNED),1,1)',[account]);
    const identity=createIdentityRepository(pool);
    assert.equal((await identity.userRepository.findById(account)).id,account);
    assert.equal((await identity.customerIdentityRepository.findCustomerScope(account,1)).customerId,1);
    const data={tenantId:1,storeId:1,customerId:1,items:[{productId:Number(max),quantity:1}],shippingCity:'Nablus',shippingCountry:'PS',payment:{method:'cod'}};
    assert.equal((await checkout.getQuote(data)).total,'1.25');
    await assert.rejects(checkout.getQuote({...data,items:[{productId:Number(high),quantity:1}]}),{statusCode:400});
    await sql.execute("INSERT INTO orders(id,tenant_id,store_id,customer_id,order_number,status,channel,currency,subtotal,total,item_count,shipping_country,created_at,updated_at) VALUES(CAST(? AS UNSIGNED),1,1,1,'D04-high','pending','web','USD',1,1,0,'PS',NOW(),NOW())",[high]);
    await assert.rejects(orders.getCustomerOrders(1,1,1),{statusCode:409});
    process.env.CHECKOUT_IDEMPOTENCY_ENABLED='true';
    await assert.rejects(checkout.placeOrder(data,randomUUID()),{statusCode:409});
    const [[stock]]=await sql.execute('SELECT stock_qty FROM products WHERE id=CAST(? AS UNSIGNED)',[max]);
    assert.equal(stock.stock_qty,10);
    const [[count]]=await sql.execute('SELECT COUNT(*) AS n FROM orders WHERE id>CAST(? AS UNSIGNED)',[high]);
    assert.equal(count.n,0);
    console.log('D04 max safe product exact, high account linked, unsafe generated order rolled back');
});
