import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {accountingDay} from '../src/workflow.js';
import {historicalMinor,HISTORICAL_LIMITS} from '../src/historical-staging.js';

test('native D1 owner-private historical staging: exact source, atomicity, links, CAS and isolation through Worker',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'historical-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db,BOOTSTRAP_SECRET:'synthetic-historical-setup-12345678'},origin='http://127.0.0.1:8142',password='Synthetic-history-password-42';
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  let requestNo=0;
  const call=async(path,{method='GET',body,cookie,code=200}={})=>{
   const n=++requestNo,headers={Origin:origin,'CF-Connecting-IP':'192.0.'+Math.floor(n/250)+'.'+(n%250+1)};if(cookie)headers.Cookie=cookie;if(body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const res=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);
   if(code!==null)assert.equal(res.status,code,path+' '+(res.status===code?'':await res.clone().text()));return res;
  };
  const post=(path,body,cookie,code=200)=>call(path,{method:'POST',body,cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0];
  const owner=session(await post('/setup',{workspace:'Synthetic history',name:'Test Owner',username:'historyowner',email:'historyowner@example.invalid',secret:env.BOOTSTRAP_SECRET,password}));
  const peer=session(await post('/register',{workspace:'Foreign synthetic',name:'Other Owner',username:'historypeer',password,password_confirmation:password,pilot_ack:true}));
  const add=async(cookie,name,cui)=>(await(await post('/clients',{name,cui},cookie,201)).json()).client;
  const a=await add(owner,'Firm A','12345678'),b=await add(owner,'Firm B','23456789'),foreign=await add(peer,'Foreign','12345678');
  const invite=(await(await post('/invite',{client_id:a.id,email:'historyclient@example.invalid'},owner)).json()),client=session(await post('/invite/redeem',{code:new URL(invite.link).hash.split('=')[1],username:'historyclient',name:'Synthetic client',password}));
  const invitation=(await(await post('/team/invite',{email:'historystaff@example.invalid',client_ids:[a.id],confirm:true},owner,201)).json()),staff=session(await post('/team/redeem',{code:new URL(invitation.link).hash.split('=')[1],username:'historystaff',name:'Synthetic staff',password,password_confirmation:password}));
  const base='/historical-staging',today=accountingDay(),tomorrow=new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10);
  const evidence={source_id:'001',file_name:'synthetic-firms.csv',file_sha256:'a'.repeat(64),table_name:'firms',record:2,cui:'RO 12345678'};
  const make=(kind,source_id,record,more={})=>({kind,source_id,record,owner_ref:'001',file_name:'synthetic-history.csv',file_sha256:'b'.repeat(64),table_name:'history',source_date:'2020-01-01',amount_text:'-000012,30',currency:'RON',reference:'PRIVATE evidence',...more});
  const exp=make('expense','0001',2),invoice=make('invoice','0001',3,{amount_text:'100.00'}),payment=make('payment','0001',4,{amount_text:'+20.0',invoice_ref:'0001'});
  const payload=(rows,more={})=>({namespace:'synthetic-legacy',client_id:a.id,owner:evidence,rows,confirm:true,...more});
  const stage=(rows,more={},cookie=owner,code=201)=>post(base,payload(rows,more),cookie,code);
  const get=async(query='',cookie=owner,code=200)=>call(base+query,{cookie,code});
  const review=(id,rev,state,reason='PRIVATE review reason',cookie=owner,code=200)=>post(base+'/'+id+'/review',{revision:rev,state,reason,confirm:true},cookie,code);
  const history=(id,cookie=owner,code=200)=>call(base+'/'+id+'/history',{cookie,code});
  const official=['documents','exports','invoice_tracking','invoice_tracking_payments','journal_drafts','bank_statements','bank_links','bank_allocations'];
  const totals=async()=>Object.fromEntries(await Promise.all(official.map(async t=>[t,(await db.prepare('SELECT count(*) n FROM '+t).first()).n])));
  const before=await totals();
  assert.equal(historicalMinor('-000012,30'),-1230);assert.equal(historicalMinor('+0.00'),0);
  for(const v of [1.2,'1e2','1,000','1.000','1 002.00','1.20\n',' 1','1.','--1','10000000000'])assert.equal(historicalMinor(v),null);
  for(const bad of [{source_date:'2024-02-30'},{source_date:tomorrow},{amount_text:123},{amount_text:'1.001'},{amount_text:'1,000.00'},{currency:'JPY'},{currency:'ron'},{source_id:1},{owner_ref:'1'},{record:1.5},{file_sha256:'not-a-hash'},{reference:'a\x00b'},{invoice_ref:'wrong'},{unexpected:true}]){
   await stage([{...exp,...bad}],{},owner,400);
  }
  await stage([exp],{owner:{...evidence,cui:'23456789'}},owner,400);
  await stage([exp],{namespace:'UPPERCASE'},owner,400);
  await stage([exp],{confirm:false},owner,400);
  await stage([],{},owner,400);
  await stage(Array.from({length:51},(_,i)=>make('expense','max-'+i,i+10)),{},owner,400);
  await stage([exp],{},peer,404);
  await stage([exp],{},client,403);await stage([exp],{},staff,403);
  await call(base,{code:401});await get('',client,403);await get('',staff,403);
  await get('?kind=unrecognized',owner,400);await get('?page=80',owner,400);await get('?state=pending&state=reviewed',owner,400);
  await stage([exp,payment],{},owner,409);
  let r=await(await get()).json();assert.equal(r.matched,0);
  // Payment may precede the explicitly mapped invoice in the supplied batch;
  // backend preserves returned input order, but no row may survive a failure.
  const rows=(await(await stage([payment,exp,invoice])).json()).rows;
  const [p,e,i]=rows;assert.equal(p.kind,'payment');assert.equal(e.source_id,'0001');assert.equal(e.amount_text,'-000012,30');assert.equal(e.amount_minor,-1230);assert.equal(e.owner_cui,'12345678');assert.equal(p.invoice_ref,'0001');assert.equal(i.state,'pending');assert.equal(i.amount_minor,10000);
  await stage([make('expense','different',5),exp],{},owner,409);
  await stage([exp],{namespace:'alternate'},owner,409);
  await stage([{...exp,record:60,file_sha256:'c'.repeat(64)}],{},owner,409);
  await stage([make('payment','invalid-link',5,{invoice_ref:'missing'})],{},owner,409);
  await stage([make('payment','invalid-ns',5,{invoice_ref:'0001'})],{namespace:'different'},owner,409);
  await stage([make('payment','invalid-owner',5,{invoice_ref:'0001',owner_ref:'02'})],{owner:{...evidence,source_id:'02'}},owner,409);
  await stage([make('payment','invalid-firm',5,{invoice_ref:'0001'})],{client_id:b.id,owner:{...evidence,cui:'23456789'}},owner,409);
  r=await(await get()).json();assert.deepEqual(r.counts,{pending:3,reviewed:0,rejected:0});assert.equal(r.filtered,3);assert.equal(r.matched,3);
  assert.equal((await(await get('?kind=invoice')).json()).matched,1);
  assert.equal((await(await get('',peer)).json()).matched,0);await get('?client='+a.id,peer,404);await history(i.id,peer,404);await history(i.id,client,403);await history(i.id,staff,403);
  await review(i.id,i.revision,'reviewed','Private',peer,404);
  await review(i.id,i.revision,'rejected','Private',owner,409); // active payment
  const rejected=(await(await review(p.id,p.revision,'rejected')).json()).row;
  const ri=(await(await review(i.id,i.revision,'rejected')).json()).row;
  await review(p.id,rejected.revision,'pending','Private',owner,409);
  await stage([make('payment','link-to-rejected',5,{invoice_ref:'0001'})],{},owner,409);
  const pending=(await(await review(i.id,ri.revision,'pending')).json()).row;
  await review(i.id,ri.revision,'reviewed','Private',owner,409);
  const competing=await Promise.all([review(i.id,pending.revision,'reviewed','PRIVATE race',owner,null),review(i.id,pending.revision,'reviewed','PRIVATE race',owner,null)]);
  assert.deepEqual(competing.map(v=>v.status).sort(),[200,409]);
  const versions=(await(await history(i.id)).json()).versions;
  assert.deepEqual(versions.map(v=>v.state),['reviewed','pending','rejected','pending']);assert.equal(versions[0].reason,'PRIVATE race');
  const race=make('expense','race',6),attempts=await Promise.all([stage([race],{},owner,null),stage([race],{},owner,null)]);
  assert.deepEqual(attempts.map(v=>v.status).sort(),[201,409]);
  const many=Array.from({length:26},(_,j)=>make('expense','page-'+j,100+j));
  await stage(many);
  r=await(await get('?state=pending')).json();assert.equal(r.rows.length,25);assert.equal(r.next,1);assert.equal(r.filtered,30);assert.equal(r.matched,28);assert.deepEqual(r.counts,{pending:28,reviewed:1,rejected:1});
  const second=await(await get('?state=pending&page=1')).json();assert.equal(second.rows.length,3);assert.equal(second.next,null);assert(second.rows.every(v=>!r.rows.some(w=>w.id===v.id)));
  await stage([{...exp,file_sha256:'b'.repeat(64)}],{client_id:foreign.id},peer,201); // independent workspace
  const audit=(await db.prepare("SELECT action,detail FROM audit WHERE action LIKE 'historical_staging.%'").all()).results;
  assert(audit.every(v=>v.detail===''));assert.equal(audit.filter(v=>v.action==='historical_staging.created').length,31);
  assert.equal(audit.filter(v=>v.action==='historical_staging.reviewed').length,1);
  await assert.rejects(db.prepare('UPDATE historical_staging SET amount_minor=1,state=?,reason=?,revision=? WHERE id=?').bind('reviewed','tamper',crypto.randomUUID(),e.id).run(),/historical_guard/);
  await assert.rejects(db.prepare('DELETE FROM historical_staging WHERE id=?').bind(e.id).run(),/historical_immutable/);
  await assert.rejects(db.prepare('UPDATE historical_staging_versions SET reason=? WHERE staging_id=?').bind('tamper',i.id).run(),/historical_immutable/);
  await assert.rejects(db.prepare('DELETE FROM historical_staging_versions WHERE staging_id=?').bind(i.id).run(),/historical_immutable/);
  for(let j=0;j<HISTORICAL_LIMITS.versions-1;j++)await db.prepare('UPDATE historical_staging SET state=?,reason=?,revision=? WHERE id=?').bind(j%2?'pending':'reviewed','Synthetic history cap',crypto.randomUUID(),e.id).run();
  const capped=await db.prepare('SELECT revision,state FROM historical_staging WHERE id=?').bind(e.id).first();
  await review(e.id,capped.revision,capped.state==='pending'?'reviewed':'pending','At cap',owner,409);
  assert.equal((await(await history(e.id)).json()).versions.length,HISTORICAL_LIMITS.versions);
  const normalized=(await(await stage([make('expense','leading-zero-owner',500)],{owner:{...evidence,cui:'RO0012345678'}})).json()).rows[0];assert.equal(normalized.owner_cui,'12345678');
  const workspace=(await db.prepare('SELECT workspace_id FROM clients WHERE id=?').bind(a.id).first()).workspace_id;
  await db.prepare('INSERT INTO clients(id,workspace_id,name,cui,email) VALUES(?,?,?,?,?)').bind(crypto.randomUUID(),workspace,'Synthetic duplicate normalized CUI','0012345678','').run();
  await stage([make('expense','ambiguous-owner',501)],{},owner,400);
  assert.equal((await db.prepare("SELECT count(*) AS n FROM historical_staging WHERE source_id='ambiguous-owner'").first()).n,0);
  assert.deepEqual(await totals(),before);
 }finally{await mf.dispose()}
});
