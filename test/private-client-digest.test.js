import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handlePrivateClientDigest,digestSelection,digestNotes,digestSnapshot} from '../src/private-client-digest.js';
const uid=()=>crypto.randomUUID();
const period='2020-02',digest='a'.repeat(64),stamp='2020-02-03T09:00:00.000Z';
const report={type:'report',id:uid(),kind:'balanta',state:'published',sha256:digest,size_bytes:500,created_at:stamp};
const open={type:'obligation',id:uid(),category:'obligation',due_date:'2020-02-25',amount_cents:300,state:'open',confirmed_at:null,acknowledged_at:stamp,created_at:stamp};
const paid={...open,id:uid(),state:'paid',amount_cents:700,confirmed_at:stamp,acknowledged_at:null};
test('manual digest selection canonical order, separate paid/open amounts and no hidden projected fields',()=>{
 const refs=[{type:'report',id:report.id},{type:'obligation',id:open.id}];
 assert.deepEqual(digestSelection(period,refs),refs.slice().reverse());
 for(const x of [[],[refs[0],refs[0]],[{...refs[0],title:'extra'}],[{type:'anything',id:open.id}]])assert.throws(()=>digestSelection(period,x));
 assert.throws(()=>digestSelection('bad',refs));assert.throws(()=>digestNotes([''],''));assert.throws(()=>digestNotes(['Safe'],'',true));assert.throws(()=>digestNotes(['token: abc'],''));
 assert.deepEqual(digestSnapshot([open,paid,report]).totals,{open_cents:300,paid_cents:700});
 for(const x of [{...report,name:'hidden.pdf'},{...open,amount_cents:1.2},{...paid,confirmed_at:null},{...open,due_date:'2020-02-30'},{...open,category:'PRIVATE'}])assert.throws(()=>digestSnapshot([x]));
});
test('native D1: selected private digest, same scope, exact source CAS, immutable revision and no hub actions',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'private-client-digest-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args),err=(status,message)=>Object.assign(Error(message),{status}),sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex');
  const now=()=>Math.floor(Date.now()/1000);
  const h={sql,err,sha,uuid:()=>crypto.randomUUID(),now,tokenFrom:r=>r.headers.get('X-Token'),accountant:u=>{if(u.role!=='accountant')throw err(403,'Role')},ok:(x,m)=>{if(!x)throw err(400,m)},first:(env,s,...a)=>sql(env,s,...a).first(),all:async(env,s,...a)=>(await sql(env,s,...a).all()).results,checkClient:async(env,u,c)=>{if(!await sql(env,'SELECT id FROM clients WHERE id=? AND workspace_id=?',c,u.workspace_id).first())throw err(404,'Firm')},limit:async()=>{},json:(v,s=200)=>Response.json(v,{status:s})};
  const owner={id:'owner',workspace_id:'w',role:'accountant'},peer={id:'peer',workspace_id:'other',role:'accountant'},client={id:'client',workspace_id:'w',role:'client'},staff={id:'staff',workspace_id:'w',role:'client'};
  const a=uid(),b=uid(),foreign=uid(),rep=uid(),repOther=uid(),repWrongPeriod=uid(),ob=uid(),obPaid=uid(),obWithdrawn=uid(),obOther=uid();
  for(const w of ['w','other'])await sql(env,'INSERT INTO workspaces(id,name) VALUES(?,?)',w,w).run();
  for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await sql(env,'INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic',cui).run();
  for(const u of [owner,peer,client,staff]){
   await sql(env,'INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',u.id,u.workspace_id,u===client?a:null,u.id+'@example.invalid',u.id,u.id,u.role,'unused').run();
   await sql(env,'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',await sha(u.id),u.id,now()+3600).run();
  }

  for(const [id,c,month] of [[rep,a,period],[repOther,b,period],[repWrongPeriod,a,'2020-03']])await sql(env,"INSERT INTO hub_reports(id,workspace_id,client_id,period,title,kind,name,object_key,sha256,size_bytes,published_by) VALUES(?,'w',?,?,'PRIVATE REPORT TITLE','balanta','PRIVATE FILENAME.pdf',?,?,500,'owner')",id,c,month,'w/'+c+'/reports/'+id,digest).run();
  for(const [id,c,state,cents,confirmed,ack] of [[ob,a,'open',300,null,stamp],[obPaid,a,'paid',700,stamp,null],[obWithdrawn,a,'withdrawn',900,null,null],[obOther,b,'open',100,null,null]])await sql(env,"INSERT INTO hub_obligations(id,workspace_id,client_id,period,title,category,due_date,amount_cents,state,reference,created_by,confirmed_at,acknowledged_at) VALUES(?,'w',?,'2020-02','PRIVATE TITLE','PRIVATE CATEGORY','2020-02-25',?,?,'PRIVATE REFERENCE','owner',?,?)",id,c,cents,state,confirmed,ack).run();
  const base='/api/private-client-digest',query='?client='+a;
  const call=async(path,{method='GET',body,u=owner,status=200}={})=>{
   let res;try{res=await handlePrivateClientDigest(new Request('https://example.invalid'+base+path,{method,headers:{'X-Token':u?.id??'none','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,u,h);}
   catch(e){res=Response.json({error:e.message},{status:e.status??500})}
   if(status!==null)assert.equal(res.status,status,path+' '+(res.status===status?'':await res.clone().text()));return {status:res.status,data:await res.json()};
  };
  const post=(p,body,status=201,u=owner)=>call(p,{method:'POST',body,status,u});
  const payload=(mode,data,firm=a)=>({client:firm,mode,data,confirm:true});
  const before=async()=>Object.fromEntries(await Promise.all(['hub_reports','hub_obligations','commercial_contracts','journal_drafts','team_members'].map(async t=>[t,(await db.prepare('SELECT * FROM '+t+' ORDER BY 1').all()).results])));
  await sql(env,'INSERT INTO team_members(user_id,workspace_id,active,revision) VALUES(?,?,?,?)',staff.id,staff.workspace_id,1,'synthetic').run();

  const counts=await before(),ref=(type,id)=>({type,id}),refs=[ref('report',rep),ref('obligation',ob),ref('obligation',obPaid)];
  const preview=(selection,status=200,firm=a,month=period)=>post('/preview',{client:firm,period:month,selection},status);
  const rs=(await call('/sources'+query+'&period='+period+'&type=report')).data.sources;assert.deepEqual(rs.map(x=>x.id),[rep]);
  const os=(await call('/sources'+query+'&period='+period+'&type=obligation')).data.sources;assert.equal(os.length,2);assert.ok(os.every(x=>x.category==='obligation'));assert.ok(!JSON.stringify([rs,os]).includes('PRIVATE'));
  await call(query,{u:null,status:401});await call(query,{u:client,status:403});await call(query,{u:staff,status:403});await call(query,{u:peer,status:404});
  await preview([ref('report',repOther)],409);await preview([ref('report',repWrongPeriod)],409);await preview([ref('obligation',obWithdrawn)],409);await preview([ref('obligation',obOther)],409);
  await preview([refs[0],refs[0]],400);await preview([],400);
  const first=(await preview(refs)).data,reverse=(await preview(refs.slice().reverse())).data;
  assert.equal(first.source_hash,reverse.source_hash);assert.deepEqual(first.selection,reverse.selection);assert.deepEqual(first.snapshot.totals,{open_cents:300,paid_cents:700});
  assert.ok(!JSON.stringify(first).includes('PRIVATE'));assert.ok(!JSON.stringify(first).includes('object_key'));
  const payload=(p,bullets=['Synthetic manual summary'],note='')=>({client:a,period,selection:p.selection,source_hash:p.source_hash,bullets,note,confirm:true});
  await post('',{...payload(first),source_hash:'f'.repeat(64)},409);
  const rec=(await post('',payload(first))).data.record;assert.equal(rec.source_stale,false);assert.equal(rec.revision,1);assert.equal(rec.snapshot.obligations.find(x=>x.id===ob).state,'open');
  await post('',payload(first),409);
  assert.deepEqual(await before(),counts);
  // Same-second hidden metadata change must stale the digest and invalidate preview.
  await sql(env,"UPDATE hub_reports SET title='PRIVATE CHANGED TITLE' WHERE id=?",rep).run();
  assert.equal((await call('/'+rec.id+query)).data.record.source_stale,true);
  const second=(await preview(refs)).data;assert.notEqual(second.source_hash,first.source_hash);assert.deepEqual(second.snapshot,first.snapshot);
  await post('/'+rec.id+'/revision',{...payload(first,['Corrected'],'Reason'),revision:1},409);
  // Source changes between preflight and atomic SQL INSERT; no new revision/audit.
  env.DB={prepare:db.prepare.bind(db),batch:async stmts=>{
   await db.prepare("UPDATE hub_obligations SET acknowledged_at=NULL WHERE id=?").bind(ob).run();
   return db.batch(stmts);
  }};
  await post('/'+rec.id+'/revision',{...payload(second,['Corrected'],'Reason'),revision:1},409);env.DB=db;
  assert.equal((await call('/'+rec.id+query)).data.record.revision,1);
  const fresh=(await preview(refs)).data,edit={...payload(fresh,['Corrected'],'Reason'),revision:1};
  const race=await Promise.all([post('/'+rec.id+'/revision',edit,null),post('/'+rec.id+'/revision',edit,null)]);assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  const histories=(await call('/'+rec.id+'/history'+query)).data.history;assert.deepEqual(histories.map(x=>x.revision),[2,1]);assert.equal(histories[0].source_stale,false);assert.equal(histories[1].source_stale,true);
  await call('/'+rec.id+'?client='+b,{status:404});
  await sql(env,"UPDATE hub_obligations SET state='paid',confirmed_at=? WHERE id=?",stamp,ob).run();
  assert.equal((await call('/'+rec.id+query)).data.record.source_stale,true);
  const paidNow=(await preview(refs)).data;assert.deepEqual(paidNow.snapshot.totals,{open_cents:0,paid_cents:1000});
  await sql(env,"UPDATE hub_reports SET state='revoked',revoked_at=CURRENT_TIMESTAMP WHERE id=?",rep).run();
  await preview(refs,409);
  const obligationsOnly=(await preview(refs.slice(1))).data;
  await post('/'+rec.id+'/revision',{...payload(obligationsOnly,['Only obligations'],'Revoke source removed'),revision:2});
  assert.equal((await call('/'+rec.id+query)).data.record.source_stale,false);
  assert.equal((await call(query)).data.records.length,1);
  assert.ok((await db.prepare("SELECT detail FROM audit WHERE action LIKE 'private_client_digest.%'").all()).results.every(r=>r.detail===''));
  await assert.rejects(sql(env,'UPDATE private_client_digest SET note=? WHERE id=?','Tamper',rec.id).run(),/private_client_digest_immutable/);
  await assert.rejects(sql(env,'DELETE FROM private_client_digest WHERE id=?',rec.id).run(),/private_client_digest_immutable/);
  // Revocation between live check and write must block the mutation even if app clock is stale.
  env.DB={prepare:db.prepare.bind(db),batch:async stmts=>{
   await db.prepare("UPDATE sessions SET expires=? WHERE user_id=?").bind(now()-1,owner.id).run();
   return db.batch(stmts);
  }};
  await post('/'+rec.id+'/revision',{...payload(obligationsOnly,['Blocked'],'Expired'),revision:3},409);env.DB=db;
  h.now=()=>now()-100;await call(query,{status:403});
 }finally{await mf.dispose()}
});
