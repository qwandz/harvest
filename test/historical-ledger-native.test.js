import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';

test('private historical ledger: native D1 source evidence, reconciliation, immutable history, CAS and isolation',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'historical-ledger-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db,BOOTSTRAP_SECRET:'synthetic-ledger-setup-123456789'},origin='http://127.0.0.1:8142',password='Synthetic-history-password-42';
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  let requestNo=0;
  const call=async(path,{method='GET',body,cookie,code=200}={})=>{
   const n=++requestNo,headers={Origin:origin,'CF-Connecting-IP':'192.0.'+Math.floor(n/250)+'.'+(n%250+1)};if(cookie)headers.Cookie=cookie;if(body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const res=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);
   if(code!==null)assert.equal(res.status,code,path+' '+(res.status===code?'':await res.clone().text()));return res;
  };
  const post=(path,body,cookie,code=200)=>call(path,{method:'POST',body,cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0];
  const owner=session(await post('/setup',{workspace:'Synthetic ledger',name:'Test Owner',username:'ledgerowner',email:'ledgerowner@example.invalid',secret:env.BOOTSTRAP_SECRET,password}));
  const peer=session(await post('/register',{workspace:'Foreign synthetic',name:'Other Owner',username:'ledgerpeer',password,password_confirmation:password,pilot_ack:true}));
  const add=async(cookie,name,cui)=>(await(await post('/clients',{name,cui},cookie,201)).json()).client;
  const a=await add(owner,'Firm A','12345678');await add(peer,'Foreign','12345678');
  const invitation=(await(await post('/invite',{client_id:a.id,email:'ledgerclient@example.invalid'},owner)).json()),client=session(await post('/invite/redeem',{code:new URL(invitation.link).hash.split('=')[1],username:'ledgerclient',name:'Synthetic client',password}));
  const staffInvitation=(await(await post('/team/invite',{email:'ledgerstaff@example.invalid',client_ids:[a.id],confirm:true},owner,201)).json()),staff=session(await post('/team/redeem',{code:new URL(staffInvitation.link).hash.split('=')[1],username:'ledgerstaff',name:'Synthetic staff',password,password_confirmation:password}));
  const base='/historical-ledger',sha=v=>createHash('sha256').update(v).digest('hex'),snapHead='source,date,account,currency,debit_minor,credit_minor',txnHead='source,transaction_id,line_id,date,account,currency,debit_minor,credit_minor';
  const payload=(period='01',bad=false)=>{
   const from='2020-'+period+'-01',to='2020-'+period+'-28',source='F-001';
   const opening=snapHead+'\n'+[source,from,'101','RON',0,10000].join(',')+'\n'+[source,from,'5121','RON',10000,0].join(',');
   const transactions=txnHead+'\n'+[source,'T-1','L-1',from,'101','RON',0,2300].join(',')+'\n'+[source,'T-1','L-2',from,'5121','RON',2300,0].join(',');
   const closing=snapHead+'\n'+[source,to,'101','RON',0,bad?13000:12300].join(',')+'\n'+[source,to,'5121','RON',bad?13000:12300,0].join(',');
   const provenance=Object.fromEntries(Object.entries({opening,transactions,closing}).map(([k,v])=>[k,{file_name:k+'.csv',file_sha256:sha(v),table_name:k}]));
   return {namespace:'synthetic-ledger',client_id:a.id,owner:{source_id:source,file_name:'firms.csv',file_sha256:'a'.repeat(64),table_name:'firms',record:2,cui:'RO 12345678'},from,to,currency:'RON',opening,transactions,closing,provenance,confirm:true};
  };
  const stage=(b,cookie=owner,code=201)=>post(base,b,cookie,code),get=(path='',cookie=owner,code=200)=>call(base+path,{cookie,code});
  const review=(id,revision,state,cookie=owner,code=200)=>post(base+'/'+id+'/review',{revision,state,reason:'Synthetic review reason',confirm:true},cookie,code);
  const official=['documents','exports','invoice_tracking','invoice_tracking_payments','journal_drafts','bank_statements','bank_links','bank_allocations'];
  const totals=async()=>Object.fromEntries(await Promise.all(official.map(async t=>[t,(await db.prepare('SELECT count(*) n FROM '+t).first()).n])));
  const before=await totals(),valid=payload();
  await get('',client,403);await get('',staff,403);await call(base,{code:401});
  await stage(valid,client,403);await stage(valid,staff,403);await stage(valid,peer,404);
  await stage({...valid,confirm:false},owner,400);await stage({...valid,projection:{status:'matched'}},owner,400);
  await stage({...valid,owner:{...valid.owner,cui:'23456789'}},owner,400);
  await stage({...valid,opening:valid.opening+'\n'},owner,400); // hash mismatch
  const attempts=await Promise.all([stage(valid,owner,null),stage(valid,owner,null)]);
  assert.deepEqual(attempts.map(x=>x.status).sort(),[201,409]);
  const row=(await attempts.find(x=>x.status===201).json()).row;
  assert.equal(row.projection_status,'matched');assert.equal(row.state,'pending');assert.equal(row.opening,valid.opening);assert.equal(row.provenance.closing.file_sha256,sha(valid.closing));assert.equal(row.projection.status,'matched');
  assert.equal((await(await get()).json()).matched,1);assert.equal((await(await get('',peer)).json()).matched,0);
  const list=(await(await get('?client='+a.id)).json()).rows;assert.equal(list[0].id,row.id);assert.equal(Object.hasOwn(list[0],'opening'),false);
  await get('/'+row.id,peer,404);await get('/'+row.id+'/history',peer,404);await review(row.id,row.revision,'reviewed',peer,404);
  await stage({...valid,namespace:'another'},owner,409); // file reuse even with renamed namespace
  await review(row.id,row.revision,'acknowledged',owner,400);
  const race=await Promise.all([review(row.id,row.revision,'reviewed',owner,null),review(row.id,row.revision,'reviewed',owner,null)]);
  assert.deepEqual(race.map(x=>x.status).sort(),[200,409]);
  const latest=(await race.find(x=>x.status===200).json()).row;
  assert.equal(latest.state,'reviewed');await review(row.id,latest.revision,'rejected',owner,409);
  const mismatch=(await(await stage(payload('02',true))).json()).row;
  assert.equal(mismatch.projection_status,'mismatch');await review(mismatch.id,mismatch.revision,'reviewed',owner,400);
  const acknowledged=(await(await review(mismatch.id,mismatch.revision,'acknowledged')).json()).row;
  assert.equal(acknowledged.state,'acknowledged');assert.equal(acknowledged.projection_status,'mismatch');
  await review(row.id,row.revision,'pending',owner,409);
  await review(row.id,latest.revision,'pending');
  const versions=(await(await get('/'+row.id+'/history')).json()).versions;assert.deepEqual(versions.map(v=>v.state),['pending','reviewed','pending']);
  await assert.rejects(db.prepare("UPDATE historical_ledger SET opening='changed' WHERE id=?").bind(row.id).run(),/historical_ledger/);
  await assert.rejects(db.prepare('DELETE FROM historical_ledger_versions WHERE ledger_id=?').bind(row.id).run(),/historical_ledger/);
  await assert.rejects(db.prepare('DELETE FROM historical_ledger_sources WHERE ledger_id=?').bind(row.id).run(),/historical_ledger/);
  const noMove=(period,sameDay=false)=>{const b=payload(period);if(sameDay)b.to=b.from;b.transactions=txnHead;b.closing=b.opening.replaceAll(b.from,b.to);for(const k of ['transactions','closing'])b.provenance[k].file_sha256=sha(b[k]);return b;};
  const zero1=(await(await stage(noMove('03'))).json()).row,zero2=(await(await stage(noMove('04',true))).json()).row;assert.equal(zero1.projection_status,'matched');assert.equal(zero2.projection_status,'matched');
  const sources=await db.prepare('SELECT count(*) n FROM historical_ledger_sources').first();assert.equal(sources.n,12);
  const audit=(await db.prepare("SELECT action,detail FROM audit WHERE action LIKE 'historical_ledger.%'").all()).results;
  assert.equal(audit.length,7);assert(audit.every(v=>v.detail===''));
  assert.deepEqual(await totals(),before);
 }finally{await mf.dispose()}
});
