// Synthetic native D1 only. Any attempt to access R2 fails the test.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handleRecoveryIntegrity} from '../src/recovery-integrity.js';
import {RECOVERY_INTEGRITY_LIMITS} from '../src/recovery-integrity-model.js';

test('native D1 recovery metadata inventory is exact, paginated, owner-only and makes no R2 calls or writes',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'synthetic-recovery-integrity'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB');
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const run=(sql,...args)=>db.prepare(sql).bind(...args).run(),all=async sql=>(await db.prepare(sql).all()).results;
  const hash=x=>createHash('sha256').update(x).digest('hex'),now=()=>Math.floor(Date.now()/1000),err=(status,message)=>Object.assign(new Error(message),{status});
  const owner={id:'owner',workspace_id:'w',role:'accountant'},peer={id:'peer',workspace_id:'peerw',role:'accountant'},portal={id:'portal',workspace_id:'w',role:'client'},staff={id:'staff',workspace_id:'w',role:'collaborator'};
  const tokens=new Map([[owner,'a'.repeat(64)],[peer,'b'.repeat(64)],[portal,'c'.repeat(64)],[staff,'d'.repeat(64)]]);
  for(const w of ['w','peerw'])await run('INSERT INTO workspaces(id,name) VALUES(?,?)',w,'Synthetic cabinet');
  for(const [id,w,cui] of [['firm','w','12345678'],['second','w','23456789'],['empty','w','34567890'],['foreign','peerw','12345678']])await run('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'SYNTHETIC PRIVATE COMPANY',cui);
  for(const u of [owner,peer,portal,staff]){
   await run('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',u.id,u.workspace_id,u===portal?'firm':null,u.id+'@example.invalid',u.id,u.id+'-synthetic',u===staff?'client':u.role,'SYNTHETIC PRIVATE PASSWORD');
   await run('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',hash(tokens.get(u)),u.id,now()+3600);
  }
  await run("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')");
  await run("INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','firm')");
  const doc=(id,{w='w',c='firm',status='review',key=w+'/'+c+'/'+id,sha=hash(id)}={})=>db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,raw_text) VALUES(?,?,?,?,'upload','other','SYNTHETIC PRIVATE NAME','application/pdf',?,?,?,'{}','SYNTHETIC PRIVATE CONTENT')").bind(id,w,c,w==='w'?'owner':'peer',key,sha,status);
  const exp=(id,{w='w',c='firm',key=w+'/exports/'+id}={})=>db.prepare("INSERT INTO exports(id,workspace_id,client_id,user_id,document_ids,object_key) VALUES(?,?,?,?,'[\"SYNTHETIC EXPORT PAYLOAD\"]',?)").bind(id,w,c,w==='w'?'owner':'peer',key);
  const report=(id,{w='w',c='firm',state='published',key=w+'/'+c+'/reports/'+id,sha=hash(id),size=110}={})=>db.prepare("INSERT INTO hub_reports(id,workspace_id,client_id,period,title,kind,name,object_key,sha256,size_bytes,state,published_by,revoked_at) VALUES(?,?,?,'2026-01','SYNTHETIC PRIVATE REPORT','altul','SYNTHETIC PRIVATE NAME',?,?,?,?,?,?)").bind(id,w,c,key,sha,size,state,w==='w'?'owner':'peer',state==='revoked'?'2026-01-31':null);
  const N=RECOVERY_INTEGRITY_LIMITS.rows+2,format=(prefix,i)=>prefix+String(i).padStart(4,'0');
  const docs=[],exports=[];
  for(let i=0;i<N;i++){
   const id=format('D',i),eid=format('E',i);
   docs.push(doc(id,{status:i===0?'rejected':i===1?'approved':i===2?'exported':'review',...(i===1?{key:'foreign/key/SYNTHETIC SECRET',sha:''}:i===2?{sha:'SYNTHETIC INVALID DIGEST'}:{})}));
   exports.push(exp(eid,i===0?{key:'w/firm/exports/wrong'}:{}));
  }
  const seed=[...docs,...exports,report('R001'),report('R002',{state:'revoked',size:1}),
   doc('SECOND-D',{c:'second'}),exp('SECOND-E',{c:'second'}),report('SECOND-R',{c:'second'}),
   doc('FOREIGN-D',{w:'peerw',c:'foreign'}),exp('FOREIGN-E',{w:'peerw',c:'foreign'}),report('FOREIGN-R',{w:'peerw',c:'foreign'}),
   // Foreign keys exist separately in the legacy schema. Exact scope joins
   // must exclude corrupted rows whose firm and workspace disagree.
   doc('BAD-SCOPE-D',{w:'peerw',c:'firm'}),exp('BAD-SCOPE-E',{w:'peerw',c:'firm'}),report('BAD-SCOPE-R',{w:'peerw',c:'firm'})];
  for(let i=0;i<seed.length;i+=40)await db.batch(seed.slice(i,i+40));
  // SQL substr must not turn embedded NUL corruption into canonical metadata.
  await run("UPDATE documents SET object_key=object_key||char(0)||'SYNTHETIC SECRET',sha256=sha256||char(0)||'SYNTHETIC SECRET' WHERE id='D0003'");
  let r2Calls=0,afterRead=null;
  const env={DB:db};Object.defineProperty(env,'FILES',{get(){r2Calls++;throw Error('R2 access forbidden')}});
  const h={sha:hash,now,err,tokenFrom:req=>req.headers.get('Cookie')?.match(/harvest_session=([a-f0-9]{64})/)?.[1],
   accountant:u=>{if(u.role!=='accountant')throw err(403,'Owner only')},first:(env,sql,...args)=>env.DB.prepare(sql).bind(...args).first(),
   all:async(env,sql,...args)=>{const r=(await env.DB.prepare(sql).bind(...args).all()).results;if(afterRead)await afterRead();return r},
   ok:(x,m)=>{if(!x)throw err(400,m);return x},json:(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Cache-Control':'no-store','Content-Type':'application/json'}})};
  const call=async({who=owner,token=tokens.get(who),client='firm',after,query,method='GET',code=200}={})=>{
   const q=new URLSearchParams({client});if(after!==undefined)q.set('after',after);
   const req=new Request('http://127.0.0.1/api/recovery-integrity?'+(query??q.toString()),{method,headers:token?{Cookie:'harvest_session='+token}:{}});
   let res;try{res=await handleRecoveryIntegrity(req,env,who,h)}catch(e){res=h.json({error:e.message},e.status||500)}
   assert.equal(res.status,code,await res.clone().text());return res.json();
  };
  const snapshot=async()=>({docs:await all('SELECT * FROM documents ORDER BY id'),exports:await all('SELECT * FROM exports ORDER BY id'),reports:await all('SELECT * FROM hub_reports ORDER BY id'),audit:await all('SELECT * FROM audit ORDER BY id'),sessions:await all('SELECT * FROM sessions ORDER BY hash')});
  const before=await snapshot();
  await call({who:null,code:401});await call({who:portal,code:403});await call({who:staff,code:403});
  await call({who:{...staff,role:'accountant'},token:tokens.get(staff),code:403});
  await call({who:peer,code:404});await call({client:'foreign',code:404});
  await call({method:'POST',code:405});await call({query:'client=firm&client=second',code:400});
  await call({query:'client=firm&key=foreign',code:400});await call({client:'../firm',code:400});await call({after:'',code:400});
  const first=await call();
  assert.equal(first.matched,N*2+2);assert.deepEqual(first.matched_by_family,{document:N,export:N,report:2});
  assert.equal(first.returned,100);assert.equal(first.items.length,100);assert.equal(first.summary.total,100);assert.equal(first.summary_scope,'page');
  assert.equal(first.storage_check,'not_run');assert.equal(first.backup_check,'not_run');assert.equal(first.completeness,'not_established');assert.equal(first.snapshot,'per_request');assert.equal(first.has_more,true);assert.equal(typeof first.next_cursor,'string');
  assert.equal(first.items[0].record_state,'rejected');assert.equal(first.items[0].reference_state,'canonical');assert.equal(first.items[0].expected_hash_state,'available');assert.equal(first.items[0].expected_size_state,'unavailable');
  assert.equal(first.items[1].reference_state,'invalid');assert.equal(first.items[1].expected_hash_state,'missing');assert.equal(first.items[2].expected_hash_state,'invalid');assert.equal(first.items[3].reference_state,'invalid');assert.equal(first.items[3].expected_hash_state,'invalid');
  const secondPage=await call({after:first.next_cursor});
  assert.equal(secondPage.returned,100);assert.equal(secondPage.has_more,true);assert.equal(secondPage.items[0].family,'document');assert.equal(secondPage.items[2].family,'export');
  const lastPage=await call({after:secondPage.next_cursor});
  assert.equal(lastPage.returned,6);assert.equal(lastPage.has_more,false);assert.equal(lastPage.next_cursor,null);
  const items=[...first.items,...secondPage.items,...lastPage.items];
  assert.equal(items.length,first.matched);assert.equal(new Set(items.map(x=>x.family+':'+x.id)).size,items.length);
  assert.deepEqual(items.map(x=>x.family+':'+x.id),[
   ...Array.from({length:N},(_,i)=>'document:'+format('D',i)),
   ...Array.from({length:N},(_,i)=>'export:'+format('E',i)),'report:R001','report:R002']);
  assert(items.every(x=>x.storage_check==='not_run'&&x.integrity_check==='not_run'));
  const exportItem=items.find(x=>x.family==='export'&&x.id==='E0000');
  assert.equal(exportItem.reference_state,'invalid');assert.equal(exportItem.record_state,'recorded');assert.equal(exportItem.expected_hash_state,'unavailable');assert.equal(exportItem.expected_size_state,'unavailable');
  const reportOne=items.at(-2),reportTwo=items.at(-1);
  assert.equal(reportOne.record_state,'published');assert.equal(reportOne.expected_size_bytes,110);assert.equal(reportTwo.record_state,'revoked');assert.equal(reportTwo.expected_size_state,'invalid');assert.equal(reportTwo.expected_size_bytes,null);
  const response=JSON.stringify([first,secondPage,lastPage]);
  assert.doesNotMatch(response,/SYNTHETIC|w\/firm\/|peerw\/|name|sha256|object_key|BAD-SCOPE|FOREIGN|SECOND/);
  assert(!response.includes(hash('D0000')));assert(!response.includes(hash('R001')));
  await call({client:'second',after:first.next_cursor,code:400});
  const another=await call({client:'second'});assert.equal(another.matched,3);assert.equal(another.returned,3);assert.deepEqual(another.items.map(x=>x.id),['SECOND-D','SECOND-E','SECOND-R']);
  const peerResult=await call({who:peer,client:'foreign'});assert.equal(peerResult.matched,3);
  const empty=await call({client:'empty'});assert.equal(empty.matched,0);assert.deepEqual(empty.items,[]);assert.equal(empty.has_more,false);assert.equal(empty.next_cursor,null);
  assert.deepEqual(await snapshot(),before);assert.equal(r2Calls,0);
  // Per-request counts update after an external fixture change; a page
  // never claims cross-request snapshot consistency or backup readiness.
  await doc('D9999').run();const newPage=await call({after:secondPage.next_cursor});assert.equal(newPage.matched,first.matched+1);
  // Invalid identifier metadata fails closed rather than emitting a raw ID
  // or claiming a partial bounded page is complete.
  await doc('bad/id',{c:'empty'}).run();await call({client:'empty',code:409});
  // A session revoked between SQL page read and response is denied.
  afterRead=()=>run('DELETE FROM sessions WHERE hash=?',hash(tokens.get(owner)));
  await call({code:403});afterRead=null;await call({code:403});assert.equal(r2Calls,0);
 }finally{await mf.dispose()}
});
