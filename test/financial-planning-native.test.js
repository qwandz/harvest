import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';

test('native D1 financial planning operations stay owner-private and separate from official accounting',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'synthetic-finance-operations'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db,BOOTSTRAP_SECRET:'synthetic-finance-setup-12345678'},origin='http://127.0.0.1:8152',password='Synthetic-stock-password-42';
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  let n=0;const call=async(path,{method='GET',body,cookie,code=200}={})=>{
   const k=++n,headers={Origin:origin,'CF-Connecting-IP':'192.0.'+Math.floor(k/250)+'.'+(k%250+1)};if(cookie)headers.Cookie=cookie;if(body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const res=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);if(code!==null)assert.equal(res.status,code,path+' '+(res.status===code?'':await res.clone().text()));return res;
  };
  const post=(path,body,cookie,code=200)=>call(path,{method:'POST',body,cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0],json=async res=>(await res).json();
  const owner=session(await post('/setup',{workspace:'Synthetic finance operations',name:'Test Owner',username:'stockowner',email:'stockowner@example.invalid',secret:env.BOOTSTRAP_SECRET,password}));
  const peer=session(await post('/register',{workspace:'Foreign synthetic',name:'Other Owner',username:'stockpeer',password,password_confirmation:password,pilot_ack:true}));
  const add=async(cookie,name,cui)=>(await json(post('/clients',{name,cui},cookie,201))).client;
  const a=await add(owner,'Firm A','12345678'),b=await add(owner,'Firm B','23456789'),foreign=await add(peer,'Foreign','12345678');
  const invite=await json(post('/invite',{client_id:a.id,email:'stockclient@example.invalid'},owner)),client=session(await post('/invite/redeem',{code:new URL(invite.link).hash.split('=')[1],username:'stockclient',name:'Synthetic client',password}));
  const invitation=await json(post('/team/invite',{email:'stockstaff@example.invalid',client_ids:[a.id],confirm:true},owner,201)),staff=session(await post('/team/redeem',{code:new URL(invitation.link).hash.split('=')[1],username:'stockstaff',name:'Synthetic staff',password,password_confirmation:password}));
  const get=(name,query,cookie=owner,code=200)=>call('/'+name+'?'+new URLSearchParams(query),{cookie,code});
  const addAsset=async(firm,cookie=owner,name='Synthetic equipment')=>(await json(post('/work-assets/create',{client:firm.id,code:'A-10',name,kind:'equipment',acquired_date:'2020-01-01',declared_value:'900.00',confirm:true},cookie,201))).id;
  const asset=await addAsset(a),foreignAsset=await addAsset(foreign,peer);
  const plan={client:a.id,asset,asset_revision:asset,revision:'',cost:'100.00',residual:'10.00',opening_accumulated:'20.00',currency:'EUR',start_month:'2026-12',remaining_months:3,confirm:true};
  for(const [route,query] of [['asset-depreciation',{client:a.id,asset}],['deferred-schedules',{client:a.id,period:'2026-12'}],['advance-settlement',{client:a.id}]]) {
   await get(route,query,peer,404);await get(route,query,client,403);await get(route,query,staff,403);await call('/'+route+'?'+new URLSearchParams(query),{code:401});
  }
  const assetsBefore=await json(get('work-assets',{client:a.id,asset}));
  for(const bad of [{cost:'100\n'},{cost:'0'},{residual:'90',opening_accumulated:'20'},{start_month:'2026-13'},{start_month:'2099-12',remaining_months:2},{currency:'JPY'},{remaining_months:1.5},{confirm:false}]){
   await post('/asset-depreciation',{...plan,...bad},owner,400);
  }
  await post('/asset-depreciation',{...plan,asset:foreignAsset,asset_revision:foreignAsset},owner,409);
  const raced=await Promise.all([post('/asset-depreciation',plan,owner,null),post('/asset-depreciation',plan,owner,null)]);assert.deepEqual(raced.map(r=>r.status).sort(),[201,409]);
  let data=await json(get('asset-depreciation',{client:a.id,asset}));assert.equal(data.history.length,1);assert.equal(data.history[0].cost,10000);assert.equal(data.history[0].residual,1000);assert.equal(data.history[0].opening_accumulated,2000);
  const first=data.history[0];assert.equal(first.asset_revision,asset);assert.equal(first.asset_name,'Synthetic equipment');
  const revised=await json(post('/asset-depreciation',{...plan,revision:first.id,cost:'101.00'},owner,201));
  await post('/asset-depreciation',{...plan,revision:first.id},owner,409);
  data=await json(get('asset-depreciation',{client:a.id,asset}));assert.equal(data.history.length,2);assert.equal(data.history[0].id,revised.id);assert.equal(data.history[1].id,first.id);assert.equal(data.history[1].cost,10000);
  await assert.rejects(db.prepare('UPDATE asset_depreciation_plans SET cost=1 WHERE id=?').bind(first.id).run(),/asset_depreciation_immutable/);
  await assert.rejects(db.prepare('DELETE FROM asset_depreciation_plans WHERE id=?').bind(first.id).run(),/asset_depreciation_immutable/);
  assert.deepEqual(await json(get('work-assets',{client:a.id,asset})),assetsBefore);
  const defer={client:a.id,direction:'expense',title:'Synthetic schedule',reference:'DEC-A',start_period:'2026-12',months:3,amount_minor:100,currency:'RON',confirm:true};
  await post('/deferred-schedules',defer,owner,201);
  const d=await json(get('deferred-schedules',{client:a.id,period:'2026-12'}));assert.equal(d.plans[0].current_minor,34);assert.equal(d.plans[0].remaining_minor,66);
  const adv={client:a.id,holder:'Team A',reference:'ADV-A',issued_on:'2020-01-01',amount:'100.00',currency:'RON',confirm:true};
  const issued=(await json(post('/advance-settlement',adv,owner,201))).advance;
  const x=await json(post('/advance-settlement/'+issued.id+'/entries',{revision:issued.revision,kind:'expense',reference:'EXP-A',date:'2020-01-02',amount:'40.15',confirm:true},owner,201));
  assert.equal(x.advance.remaining_minor,5985);
  const y=await json(post('/advance-settlement/'+issued.id+'/entries',{revision:x.advance.revision,kind:'return',reference:'RET-A',date:'2020-01-03',amount:'59.85',confirm:true},owner,201));
  assert.equal(y.advance.remaining_minor,0);assert.equal(y.advance.state,'covered');
  for(const table of ['documents','exports','invoice_tracking','invoice_tracking_payments','journal_drafts','bank_allocations','cash_work_entries'])assert.equal((await db.prepare('SELECT count(*) AS n FROM '+table).first()).n,0,table);
 }finally{await mf.dispose()}
});
