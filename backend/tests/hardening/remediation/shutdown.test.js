const assert = require('node:assert/strict');
const { test } = require('node:test');
const { fork } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const { join } = require('node:path');
const { createServer } = require('node:net');
const { setTimeout: sleep } = require('node:timers/promises');
const { openLab, assertLabRedis } = require('../environment/lab-guard');

test('C03 shutdown with locked checkout transactions and pool waiters', {timeout:110000}, async t=>{
    assert.equal(process.platform,'linux');
    await assertLabRedis();
    const db=await openLab();
    const blocker=await openLab();
    t.after(()=>db.end());
    t.after(async()=>{await blocker.rollback();await blocker.end();});
    const env={...process.env,PORT:'0', BIND_HOST:'127.0.0.1',NODE_ENV:'test',
        JWT_SECRET:randomUUID(),REDIS_URL:process.env.MARKETHUB_TEST_REDIS_URL,
        MARKETHUB_REDIS_PREFIX:'markethub:c03:'+randomUUID(),
        MARKETHUB_IDENTITY_SCHEMA:'proposed-v1',CHECKOUT_IDEMPOTENCY_ENABLED:'true',
        MARKETHUB_ELASTIC_LOGGING:'false'};
    const stalledSockets=new Set();
    const stalled=createServer(socket=>{
        stalledSockets.add(socket);
        socket.on('error',()=>{});
        socket.on('close',()=>stalledSockets.delete(socket));
        socket.resume();
    });
    stalled.listen(0,'127.0.0.1');
    await once(stalled,'listening');
    t.after(async()=>{for(const socket of stalledSockets)socket.destroy();await new Promise(resolve=>stalled.close(resolve));});
    const launch=(logging=false)=>{
        const child=fork(join(__dirname,'shutdown-child.cjs'),[],{env:{...env,
            MARKETHUB_ELASTIC_LOGGING:logging?'true':'false',
            ELASTICSEARCH_URL:'http://127.0.0.1:'+stalled.address().port},silent:true,execArgv:['--unhandled-rejections=strict']});
        let output='',queued=0;
        child.on('message',e=>{if(e.queued) queued++;});
        for(const stream of [child.stdout,child.stderr])stream.on('data',chunk=>output+=chunk);
        const exited=once(child,'close');
        t.after(()=>{if(child.exitCode===null && !child.signalCode)child.kill('SIGKILL');});
        return {child,exited,output:()=>output,queued:()=>queued};
    };
    async function endpoint(proc){
        for(let i=0;i<350;i++){
            const match=proc.output().match(/MarketHub listening on (\d+)/);
            if(match)return 'http://127.0.0.1:'+match[1]+'/api';
            assert.equal(proc.child.exitCode,null,'startup failed');
            await sleep(100);
        }
        throw Error('no server port; startup diagnostic: '+(proc.output().match(/MarketHub startup failed: [A-Za-z_0-9]+|Redis client error|Cannot find module|Error: [A-Za-z_0-9]+/g)||[]).slice(0,5).join(', '));
    }
    const proc=launch(process.env.C03_EXPECT_HANG!=='1');
    const base=await endpoint(proc);
    const credentials={email:randomUUID()+'@example.invalid',password:'Test'+randomUUID()+'1!'};
    const call=async(path,token,body,key,url=base)=>{
        const res=await fetch(url+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',
          ...(token&&{Authorization:'Bearer '+token}),...(key&&{'Idempotency-Key':key})},body:body===undefined?undefined:JSON.stringify(body)});
        return {status:res.status,body:await res.json()};
    };
    assert.equal((await call('/auth/register',null,{...credentials,fullName:'Shutdown Fixture'})).status,201);
    const login=(await call('/auth/login',null,credentials)).body;
    const token=login.token;
    await db.execute('INSERT IGNORE INTO mh_store_access(store_id) VALUES(1)');
    const [customer]=await db.execute("INSERT INTO customers(tenant_id,store_id,email,first_name,last_name,country_code,created_at) VALUES(1,1,?,'Shutdown','Fixture','PS',NOW())",[credentials.email]);
    await db.execute('INSERT INTO mh_customer_links VALUES(?,1,?)',[login.user.id,customer.insertId]);
    assert.equal((await call('/cart/1/items',token,{productId:101,quantity:1})).status,200);
    const quote=(await call('/stores/1/checkout/quote',token,{})).body;
    const body={shippingCity:'Nablus',shippingCountry:'PS',cartFingerprint:quote.cartFingerprint,payment:{method:'cod'}};
    const keys=Array.from({length:14},()=>randomUUID());
    const [[before]]=await db.execute('SELECT stock_qty FROM products WHERE id=101');
    await blocker.beginTransaction();
    await blocker.query('SELECT id FROM products WHERE id=101 FOR UPDATE');
    const requests=keys.map(key=>call('/stores/1/checkout',token,body,key).catch(()=>null));
    let waits=0;
    for(let i=0;i<100;i++){
        const [[row]]=await db.query('SELECT COUNT(*) AS n FROM performance_schema.data_lock_waits');
        waits=row.n;
        if(waits>=2 && proc.queued()>0)break;
        await sleep(100);
    }
    assert.ok(waits>=2 && proc.queued()>0,'must observe actual lock waits and a pool queue');
    const signalled=Date.now();
    proc.child.kill('SIGTERM');
    await sleep(400);
    const refused=await fetch(base+'/health',{signal:AbortSignal.timeout(1000)}).then(()=>false,()=>true);
    assert.equal(refused,true);
    let exit=await Promise.race([proc.exited,sleep(22000).then(()=>null)]);
    const elapsed=Date.now()-signalled;
    if(process.env.C03_EXPECT_HANG==='1'){
        assert.equal(exit,null);
        proc.child.kill('SIGKILL');
        await proc.exited;
    } else {
        assert.ok(exit && elapsed <= 24000,'shutdown exceeded global budget plus scheduling tolerance');
        assert.equal(exit[0],1);
        assert.match(proc.output(),/Shutdown deadline exceeded|Shutdown interrupted/);
        assert.match(proc.output(),/Remaining logs: [1-9][0-9]*|"remaining":[1-9][0-9]*/);
    }
    await Promise.all(requests);
    await blocker.rollback();
    let remainingWaits;
    for(let i=0;i<30;i++){
        const [[row]]=await db.query('SELECT COUNT(*) AS n FROM performance_schema.data_lock_waits');
        remainingWaits=row.n;
        if(remainingWaits===0 && stalledSockets.size===0)break;
        await sleep(100);
    }
    assert.equal(remainingWaits,0);
    assert.equal(stalledSockets.size,0);
    assert.doesNotMatch(proc.output(),/UnhandledPromiseRejection|unhandledRejection/);
    const [[state]]=await db.execute(`SELECT
      (SELECT COUNT(*) FROM orders WHERE customer_id=?) AS orders,
      (SELECT COUNT(*) FROM checkout_requests WHERE customer_id=?) AS receipts,
      (SELECT stock_qty FROM products WHERE id=101) AS stock`,[customer.insertId,customer.insertId]);
    assert.deepEqual(state,{orders:0,receipts:0,stock:before.stock_qty});
    const undelivered=proc.output().match(/Remaining logs: (\d+)|"remaining":(\d+)/);
    console.log('C03',JSON.stringify({waits,queued:proc.queued(),elapsed,exit,refused,state,undelivered:undelivered?Number(undelivered[1]||undelivered[2]):null}));
    if(process.env.C03_EXPECT_HANG==='1')return;
    const restarted=launch();
    const fresh=await endpoint(restarted);
    const committed=await call('/stores/1/checkout',token,body,keys[0],fresh);
    assert.equal(committed.status,201);
    const replay=await call('/stores/1/checkout',token,body,keys[0],fresh);
    assert.equal(replay.body.orderId,committed.body.orderId);
    restarted.child.kill('SIGTERM');
    assert.equal((await restarted.exited)[0],0);
    const [[after]]=await db.execute(`SELECT (SELECT COUNT(*) FROM orders WHERE customer_id=?) AS orders,
        (SELECT COUNT(*) FROM checkout_requests WHERE customer_id=?) AS receipts,
        (SELECT stock_qty FROM products WHERE id=101) AS stock`,[customer.insertId,customer.insertId]);
    assert.deepEqual(after,{orders:1,receipts:1,stock:before.stock_qty-1});
    console.log('C03 restart replay',JSON.stringify(after));
});
