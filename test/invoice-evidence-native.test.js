import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';

test('native D1 invoice evidence actual D1 Worker read-only exact line reconciliation and role isolation',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'synthetic-invoice-evidence'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db,BOOTSTRAP_SECRET:'synthetic-evidence-setup-12345678'},origin='http://127.0.0.1:8152',password='Synthetic-stock-password-42';
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  let n=0;const call=async(path,{method='GET',body,cookie,code=200}={})=>{
   const k=++n,headers={Origin:origin,'CF-Connecting-IP':'192.0.'+Math.floor(k/250)+'.'+(k%250+1)};if(cookie)headers.Cookie=cookie;if(body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const res=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);if(code!==null)assert.equal(res.status,code,path+' '+(res.status===code?'':await res.clone().text()));return res;
  };
  const post=(path,body,cookie,code=200)=>call(path,{method:'POST',body,cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0],json=async res=>(await res).json();
  const owner=session(await post('/setup',{workspace:'Synthetic stock operations',name:'Test Owner',username:'stockowner',email:'stockowner@example.invalid',secret:env.BOOTSTRAP_SECRET,password}));
  const peer=session(await post('/register',{workspace:'Foreign synthetic',name:'Other Owner',username:'stockpeer',password,password_confirmation:password,pilot_ack:true}));
  const add=async(cookie,name,cui)=>(await json(post('/clients',{name,cui},cookie,201))).client;
  const a=await add(owner,'Firm A','12345678'),b=await add(owner,'Firm B','23456789'),foreign=await add(peer,'Foreign','12345678');
  const invite=await json(post('/invite',{client_id:a.id,email:'stockclient@example.invalid'},owner)),client=session(await post('/invite/redeem',{code:new URL(invite.link).hash.split('=')[1],username:'stockclient',name:'Synthetic client',password}));
  const invitation=await json(post('/team/invite',{email:'stockstaff@example.invalid',client_ids:[a.id],confirm:true},owner,201)),staff=session(await post('/team/redeem',{code:new URL(invitation.link).hash.split('=')[1],username:'stockstaff',name:'Synthetic staff',password,password_confirmation:password}));
  const me=await json(call('/me',{cookie:owner})),peerMe=await json(call('/me',{cookie:peer})),own=me.user,other=peerMe.user;
  const baseline={number:'S-1',date:'2026-12-01',seller:{cui:a.cui,name:'Synthetic Firm',country:'RO'},buyer:{cui:'34567890',name:'Synthetic Buyer',country:'RO'},net:100.01,vat:10.02,total:110.03,currency:'RON',reverse:'no',cashVAT:'no',lines:[{net:'100.01',vat:'10.02'}]};
  const insert=async (data,firm=a,user=own,status='approved',kind='invoice',key=null)=>{
   const id=crypto.randomUUID();await db.prepare('INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period,duplicate_key) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(id,user.workspace_id,firm.id,user.id,'upload',kind,'Synthetic '+id+'.pdf','application/pdf',user.workspace_id+'/'+id,id,status,typeof data==='string'?data:JSON.stringify(data),'2026-12',key).run();return id;
  };
  const sale=await insert(baseline);
  const purchase=await insert({...baseline,number:'P-1',seller:baseline.buyer,buyer:baseline.seller,currency:'EUR',date:'2026-12-31'},a,own,'exported');
  const mismatch=await insert({...baseline,number:'M-1',lines:[{net:'100.00',vat:'10.02'}]});
  const missing=await insert({...baseline,number:'X-1',vat:null});const precision=await insert({...baseline,number:'N-1',lines:[{net:'100.010',vat:'10.02'}]});
  const malformed=await insert('{broken');const badLine=await insert({...baseline,number:'BAD-L',lines:['not-object',false]});
  const dup1=await insert({...baseline,number:'D-1'}),dup2=await insert({...baseline,number:'d-1'});
  const special=await insert({...baseline,number:'SP-1',cashVAT:'yes'});
  await insert({...baseline,number:'R-1'},a,own,'review');await insert({...baseline,number:'Z-1'},a,own,'approved','z');
  await insert({...baseline,number:'OUT-1',date:'2027-01-01'});await insert({...baseline,number:'FOREIGN-1'},foreign,other);
  const route=(firm=a,patch={})=>'/invoice-evidence?'+new URLSearchParams({client:firm.id,period:'2026-12',from:'2026-12-01',to:'2026-12-31',...patch});
  const get=(firm=a,cookie=owner,code=200,patch={})=>call(route(firm,patch),{cookie,code});
  await get(a,peer,404);await get(a,client,403);await get(a,staff,403);await call(route(),{code:401});await get(a,owner,400,{from:'2026-11-30'});
  const before=(await db.prepare('SELECT id,data,status FROM documents ORDER BY id').all()).results;
  const e=await json(get());assert.equal(e.included.length,2);assert.equal(e.excluded.length,8);assert.equal(e.matched,10);assert(e.partial);assert.equal(e.invalid_dates,1);
  assert.deepEqual(e.totals,[{direction:'purchase',currency:'EUR',count:1,net_cents:10001,vat_cents:1002,gross_cents:11003},{direction:'sale',currency:'RON',count:1,net_cents:10001,vat_cents:1002,gross_cents:11003}]);
  for(const [id,reason] of [[mismatch,'lines'],[missing,'missing'],[precision,'lines'],[malformed,'date'],[badLine,'lines'],[dup1,'duplicate'],[dup2,'duplicate'],[special,'special']])assert(e.excluded.find(x=>x.id===id).reasons.includes(reason),id);
  assert(e.included.some(x=>x.id===sale));assert(e.included.some(x=>x.id===purchase));assert.deepEqual((await db.prepare('SELECT id,data,status FROM documents ORDER BY id').all()).results,before);
  // The line cap withholds whole selection, never truncates or reports partial totals as complete.
  const big={...baseline,seller:{cui:b.cui,name:'Synthetic B'},lines:Array.from({length:200},()=>({net:'0',vat:'0'}))};
  for(let i=0;i<51;i++)await insert({...big,number:'CAP-'+i},b);
  const capped=await json(get(b));assert.equal(capped.over_limit,true);assert.equal(capped.matched_lines,10200);assert.deepEqual(capped.totals,[]);assert.deepEqual(capped.included,[]);
 }finally{await mf.dispose()}
});
