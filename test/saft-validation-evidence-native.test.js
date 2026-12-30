import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';

test('D406 manual validator evidence is private, exact-versioned, immutable, and separate from declaration/receipt status',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'saft-evidence-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db},origin='http://127.0.0.1:8142',sha=v=>createHash('sha256').update(v).digest('hex');
  const sql=(s,...args)=>db.prepare(s).bind(...args);
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const a=randomUUID(),b=randomUUID(),foreign=randomUUID();
  for(const w of ['w','other'])await sql('INSERT INTO workspaces(id,name) VALUES(?,?)',w,w).run();
  for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await sql('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic '+id,cui).run();
  for(const [id,w,c,role,char] of [['owner','w',null,'accountant','a'],['client','w',a,'client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
   await sql('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',id,w,c,id+'@example.invalid',id,id+'-test',''+role,'unused').run();
   await sql('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',sha(char.repeat(64)),id,Math.floor(Date.now()/1000)+3600).run();
  }
  await db.batch([sql('INSERT INTO team_members(user_id,workspace_id,revision) VALUES(?,?,?)','staff','w','synthetic'),sql('INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES(?,?,?)','staff','w',a)]);
  let requestNo=0;
  const call=async(path,{method='GET',body,who='a',code=200}={})=>{
   const n=++requestNo,headers={Origin:origin,'CF-Connecting-IP':'192.0.'+Math.floor(n/250)+'.'+(n%250+1)};if(who)headers.Cookie='harvest_session='+who.repeat(64);if(body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const res=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);
   if(code!==null)assert.equal(res.status,code,path+' '+(res.status===code?'':await res.clone().text()));return res;
  };
  const get=async(path,who='a',code=200)=>(await call(path,{who,code})).json();
  const post=(path,body,who='a',code=201)=>call(path,{method:'POST',body,who,code});
  const add=(c,w,u,name,mime='application/pdf',kind='other',source='upload')=>{
   const id=randomUUID(),hash=sha(name+' synthetic bytes');
   return sql('INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256) VALUES(?,?,?,?,?,?,?,?,?,?)',id,w,c,u,source,kind,name,mime,id,hash).run().then(()=>({id,hash}));
  };
  const xml=await add(a,'w','owner','declaration.xml','application/xml'),v=await add(a,'w','owner','validator.pdf'),v2=await add(a,'w','owner','validator-2.pdf'),receipt=await add(a,'w','owner','receipt.pdf'),wrong=await add(b,'w','owner','other.pdf'),clientFile=await add(a,'w','client','client-file.pdf'),image=await add(a,'w','owner','image.png','image/png');
  const register='/declaration-work',base='/saft-validation-evidence',month='2020-01';
  const create=async(form_code='D406')=>(await(await post(register+'/create',{client:a,form_code,report_period:month,variant:'original',work_month:month,due_date:'2020-02-25',note:'Synthetic preparation',confirm:true})).json()).id;
  const record=await create(),wrongType=await create('D100');
  const reg=async()=>(await get(register+'?client='+a+'&month='+month)).records.find(x=>x.id===record);
  const update=async(state,patch={})=>{const r=await reg();return post(register+'/update',{client:a,record,revision:r.revision,state,due_date:r.due_date,note:'Synthetic change',confirm:true,...patch});};
  const query=base+'?client='+a+'&record='+record;
  const initial=await get(query);assert.equal(initial.record.declaration_sha256,null);assert.deepEqual(initial.evidence,[]);
  await get(base+'?client='+a+'&record='+wrongType,'a',404);await get(query,'b',403);await get(query,'c',403);await get(query,null,401);await get(query,'d',404);
  await update('prepared',{declaration_doc:xml.id});
  const r=await get(query);assert.equal(r.record.declaration_sha256,xml.hash);assert(r.documents.some(x=>x.id===v.id));assert(!r.documents.some(x=>[xml.id,wrong.id,clientFile.id,image.id].includes(x.id)));
  const input={client_id:a,record_id:record,declaration_revision:r.record.revision,declaration_doc:xml.id,declaration_sha256:xml.hash,validator_doc:v.id,validator_sha256:v.hash,validator_version:'Synthetic official tool 1',report_version:'Synthetic official tool 1',issue_location:'',observed_date:'2020-01-01',reported_status:'no_errors_reported',note:'Operator-reported manual evidence',confirm:true};
  await post(base,{...input,report_version:'Another release'},'a',400);
  await post(base,{...input,reported_status:'errors_reported'},'a',400);
  await post(base,{...input,reported_status:'accepted'},'a',400);
  await post(base,{...input,confirm:false},'a',400);await post(base,{...input,extra:true},'a',400);
  await post(base,{...input,declaration_sha256:'f'.repeat(64)},'a',409);
  for(const x of [wrong,clientFile,image])await post(base,{...input,validator_doc:x.id,validator_sha256:x.hash},'a',409);
  await post(base,input,'b',403);await post(base,input,'c',403);await post(base,input,'d',404);
  const official=['documents','exports','declaration_work','declaration_history','journal_drafts','invoice_tracking','bank_statements'];
  const totals=async()=>Object.fromEntries(await Promise.all(official.map(async t=>[t,(await db.prepare('SELECT count(*) n FROM '+t).first()).n])));
  const prior=await totals(),race=await Promise.all([post(base,input,'a',null),post(base,input,'a',null)]);
  assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  const e=(await race.find(x=>x.status===201).json()).evidence;assert.equal(e.stale,false);assert.equal(e.reported_status,'no_errors_reported');assert.equal(e.declaration_sha256,xml.hash);
  assert.deepEqual(await totals(),prior);assert.equal((await reg()).state,'prepared');
  await assert.rejects(sql('UPDATE saft_validation_evidence SET note=? WHERE id=?','changed',e.id).run(),/saft_validation_immutable/);
  await assert.rejects(sql('DELETE FROM saft_validation_evidence WHERE id=?',e.id).run(),/saft_validation_immutable/);
  await update('submitted',{index_ref:'External synthetic index'});
  let view=await get(query);assert.equal(view.record.index_ref,'External synthetic index');assert.equal(view.evidence[0].stale,true);
  await post(base,{...input,validator_doc:v2.id,validator_sha256:v2.hash},'a',409);
  const second={...input,declaration_revision:view.record.revision,validator_doc:v2.id,validator_sha256:v2.hash,reported_status:'warnings_reported',issue_location:'GL journal 2 entry 1'};
  const next=(await(await post(base,second)).json()).evidence;assert.equal(next.stale,false);
  await sql("UPDATE documents SET status='rejected' WHERE id=?",v2.id).run();view=await get(query);assert.equal(view.evidence.find(x=>x.id===next.id).stale,true);
  await update('accepted',{receipt_doc:receipt.id,receipt_cui:'12345678',receipt_period:month,receipt_code:'D406',receipt_index:'External synthetic index'});
  view=await get(query);assert.equal(view.record.receipt_doc,receipt.id);assert.equal(view.record.receipt_sha256,receipt.hash);assert.equal(view.record.state,'accepted');assert(view.evidence.every(x=>x.stale));
  await post(base,{...input,declaration_revision:view.record.revision,validator_doc:receipt.id,validator_sha256:receipt.hash},'a',400);
  assert(!view.documents.some(x=>x.id===receipt.id));
  const audit=(await db.prepare("SELECT action,detail FROM audit WHERE action='saft_validation_evidence.created'").all()).results;assert.equal(audit.length,2);assert(audit.every(x=>x.detail===''));
 }finally{await mf.dispose()}
});
