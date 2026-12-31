const { test } = require('node:test');
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { performance } = require('node:perf_hooks');
const { openLab } = require('../environment/lab-guard');

test('D06 measure repeated locking reads in 1, 10 and 100 line baskets', {timeout:60000}, async t=>{
    const db=await openLab();
    t.after(()=>db.end());
    const pool=require('../../../src/config/database');
    t.after(()=>pool.end());
    const repository=require('../../../src/features/checkout/checkout.repository');
    const checkout=require('../../../src/features/checkout/checkout.service');
    process.env.CHECKOUT_IDEMPOTENCY_ENABLED='true';
    const ids=[];
    for(let i=0;i<100;i++){
        const [r]=await db.execute("INSERT INTO products(tenant_id,store_id,sku,title,category,price,stock_qty,created_at) VALUES(1,1,?,'D06','Fixture',1.25,100,NOW())",['D06-'+i]);
        ids.push(r.insertId);
    }
    const connect=repository.getConnection;
    let sample;
    repository.getConnection=async()=>{
        const connection=await connect();
        return new Proxy(connection,{get(target,prop){
            const value=target[prop];
            if(typeof value!=='function')return value;
            if(!['query','execute'].includes(prop))return value.bind(target);
            return async (...args)=>{
                const sql=typeof args[0]==='string'?args[0]:args[0].sql;
                const secondary=/SELECT id, stock_qty, is_active\s+FROM products/i.test(sql);
                const started=performance.now();
                sample.statements++;
                try{return await value.apply(target,args);}
                finally{if(secondary){sample.repeated++;sample.readMs+=performance.now()-started;}}
            };
        }});
    };
    t.after(()=>{repository.getConnection=connect;});
    for(const lines of [1,10,100]){
        const results=[];
        for(let run=0;run<6;run++){
            sample={statements:0,repeated:0,readMs:0};
            const data={tenantId:1,storeId:1,customerId:1,items:ids.slice(0,lines).map(productId=>({productId,quantity:1})),
                shippingCity:'D06-'+lines,shippingCountry:'PS',payment:{method:'cod'}};
            const started=performance.now();
            const result=await checkout.placeOrder(data,randomUUID());
            sample.elapsed=performance.now()-started;
            assert.equal(result.items.length,lines);
            assert.equal(sample.repeated,lines);
            if(run>0)results.push({...sample});
        }
        const median=values=>[...values].sort((a,b)=>a-b)[Math.floor(values.length/2)];
        console.log('D06',JSON.stringify({lines,runs:results.length,statements:results[0].statements,
            repeated:results[0].repeated,medianReadMs:median(results.map(r=>r.readMs)),
            medianTotalMs:median(results.map(r=>r.elapsed)),medianShare:median(results.map(r=>r.readMs/r.elapsed))}));
    }
    const [[stock]]=await db.execute("SELECT MIN(stock_qty) AS min,MAX(stock_qty) AS max FROM products WHERE sku LIKE 'D06-%'");
    assert.deepEqual(stock,{min:82,max:94});
});
