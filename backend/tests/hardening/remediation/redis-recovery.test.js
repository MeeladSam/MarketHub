const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { createServer, connect } = require('node:net');
const { randomUUID } = require('node:crypto');
const { setTimeout: sleep } = require('node:timers/promises');
const { openLab, assertLabRedis } = require('../environment/lab-guard');

test('C02 established backend recovers from sustained Redis outage', { timeout: 45000 }, async t => {
    await assertLabRedis();
    const sql = await openLab();
    t.after(() => sql.end());
    const target = new URL(process.env.MARKETHUB_TEST_REDIS_URL);
    const sockets = new Set();
    let offline = false, connections = 0;
    const proxy = createServer(client => {
        if (offline) return client.destroy();
        connections++;
        const upstream = connect(Number(target.port), '127.0.0.1');
        sockets.add(client); sockets.add(upstream);
        for (const socket of [client,upstream]) {
            socket.on('error', () => {});
            socket.once('close', () => { sockets.delete(socket); client.destroy(); upstream.destroy(); });
        }
        client.pipe(upstream).pipe(client);
    });
    proxy.listen(0,'127.0.0.1');
    await once(proxy,'listening');
    t.after(async () => {
        for (const socket of sockets) socket.destroy();
        await new Promise(resolve=>proxy.close(resolve));
    });
    process.env.REDIS_URL = 'redis://127.0.0.1:' + proxy.address().port + '/13';
    process.env.MARKETHUB_IDENTITY_SCHEMA='proposed-v1';
    process.env.CHECKOUT_IDEMPOTENCY_ENABLED='true';
    process.env.MARKETHUB_REDIS_PREFIX='markethub:c02:' + randomUUID();
    const { composeApplication } = require('../../../src/composition');
    const { app, close } = await composeApplication();
    const server=app.listen(0,'127.0.0.1');
    await once(server,'listening');
    let closed = false;
    t.after(async () => { await new Promise(resolve=>server.close(resolve)); if (!closed) await close(); });
    const base='http://127.0.0.1:'+server.address().port+'/api';
    const credentials={email:randomUUID()+'@example.invalid',password:'Test'+randomUUID()+'1!'};
    const call=async(path,token,body,key)=>{
        const res=await fetch(base+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',
            ...(token&&{Authorization:'Bearer '+token}),...(key&&{'Idempotency-Key':key})},
            body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(3000)});
        return {status:res.status,body:await res.json()};
    };
    assert.equal((await call('/auth/register',null,{...credentials,fullName:'Redis Fixture'})).status,201);
    const login=(await call('/auth/login',null,credentials)).body;
    const token=login.token;
    await sql.execute('INSERT IGNORE INTO mh_store_access(store_id) VALUES(1)');
    const [customer]=await sql.execute("INSERT INTO customers(tenant_id,store_id,email,first_name,last_name,country_code,created_at) VALUES(1,1,?,'Redis','Fixture','PS',NOW())",[credentials.email]);
    await sql.execute('INSERT INTO mh_customer_links VALUES(?,1,?)',[login.user.id,customer.insertId]);
    const key=randomUUID();
    assert.equal((await call('/cart/1/items',token,{productId:101,quantity:1},key)).status,200);
    offline=true;
    for(const socket of sockets) socket.destroy();
    await sleep(7000);
    const unready=(await call('/ready')).status;
    const denied=(await call('/accounts/me',token)).status;
    assert.equal(unready,503);
    assert.notEqual(denied,200);
    assert.notEqual((await call('/cart/1/items',token,{productId:101,quantity:1},randomUUID())).status,200);
    offline=false;
    let recovered=false;
    for(let i=0;i<25;i++){
        if((await call('/ready')).status===200){recovered=true;break;}
        await sleep(250);
    }
    console.log('C02',JSON.stringify({unready,denied,recovered,connections}));
    if(process.env.C02_EXPECT_FAILURE==='1'){
        assert.equal(recovered,false);
        return;
    }
    assert.equal(recovered,true);
    assert.equal((await call('/accounts/me',token)).status,200);
    assert.equal((await call('/cart/1/items',token,{productId:101,quantity:1},key)).status,200);
    assert.equal((await call('/cart/1',token)).body.items[0].quantity,1);
    offline=true;
    for(const socket of sockets) socket.destroy();
    await sleep(150);
    await close();
    closed = true;
    const total=connections;
    offline=false;
    await sleep(2500);
    assert.equal(connections,total);
});
