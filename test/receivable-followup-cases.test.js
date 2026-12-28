import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handleReceivableFollowupCases,normalizeReceivableFollowup} from '../src/receivable-followup-cases.js';

const baseData={reference:'CASE-01',observed_date:'2020-02-03',outcome:'planned',promised_amount:null,promise_date:null,dispute_reason:null,planned_action:'Review next',planned_date:'2020-02-04',note:''};
test('exact bounded promise, dispute and dated outcome inputs',()=>{
 const promise={...baseData,outcome:'promise',promised_amount:'12.34',promise_date:'2020-02-05'};
 assert.equal(normalizeReceivableFollowup(promise,{remaining_minor:1234},'2020-03-01').promised_minor,1234);
 for(const b of [{promised_amount:'12.35'},{promised_amount:'1.001'},{promised_amount:'0'},{promise_date:'2020-02-01'},{observed_date:'2020-03-02'},{dispute_reason:'unexpected'},{planned_date:null}])assert.throws(()=>normalizeReceivableFollowup({...promise,...b},{remaining_minor:1234},'2020-03-01'));
 assert.throws(()=>normalizeReceivableFollowup({...baseData,outcome:'disputed'},{},'2020-03-01'));
 assert.throws(()=>normalizeReceivableFollowup({...baseData,outcome:'closed'},{},'2020-03-01'));
 assert.equal(normalizeReceivableFollowup({...baseData,outcome:'closed',planned_action:null,planned_date:null},{},'2020-03-01').promised_minor,null);
});
test('native D1 receivable cases: source eligibility, duplicate guard, stale payment evidence, immutable history and CAS',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'receivable-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const sql=(env,s,...args)=>env.DB.prepare(s).bind(...args),err=(status,message)=>Object.assign(Error(message),{status}),sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex'),now=()=>Math.floor(Date.now()/1000);
  let allHook=null;
  const h={sql,err,sha,uuid:()=>crypto.randomUUID(),now,tokenFrom:r=>r.headers.get('X-Token'),accountant:u=>{if(u.role!=='accountant')throw err(403,'Role')},ok:(x,m)=>{if(!x)throw err(400,m)},first:(env,s,...a)=>sql(env,s,...a).first(),all:async(env,s,...a)=>{const r=(await sql(env,s,...a).all()).results;if(allHook)await allHook(s);return r;},checkClient:async(env,u,c)=>{const r=await sql(env,'SELECT * FROM clients WHERE id=? AND workspace_id=?',c,u.workspace_id).first();if(!r)throw err(404,'Firm');return r;},limit:async()=>{},json:(v,s=200)=>Response.json(v,{status:s})};
  const owner={id:'owner',workspace_id:'w',role:'accountant'},peer={id:'peer',workspace_id:'other',role:'accountant'},client={id:'client',workspace_id:'w',role:'client'};
  const a=crypto.randomUUID(),b=crypto.randomUUID(),f=crypto.randomUUID();
  for(const w of ['w','other'])await sql(env,'INSERT INTO workspaces(id,name) VALUES(?,?)',w,w).run();
  for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[f,'other','12345678']])await sql(env,'INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic',cui).run();
  for(const u of [owner,peer,client]){
   await sql(env,'INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',u.id,u.workspace_id,u===client?a:null,u.id+'@example.invalid',u.id,u.id,u.role,'unused').run();
   await sql(env,'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',await sha(u.id),u.id,now()+3600).run();
  }
  const makeDoc=async(number,{firm=a,direction='incoming',tracked=true}={})=>{
   const id=crypto.randomUUID(),own={name:'Synthetic firm',cui:firm===a?'12345678':'23456789',country:'RO'},other={name:'Synthetic partner',cui:'98765432',country:'RO'};
   const raw=JSON.stringify({number,date:'2020-02-01',due:'2020-02-10',currency:'RON',total:100,seller:direction==='incoming'?own:other,buyer:direction==='incoming'?other:own});
   await sql(env,"INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data) VALUES(?,'w',?,'owner','upload','invoice','Synthetic invoice','application/pdf',?,?,'approved',?)",id,firm,'w/'+firm+'/'+id,await sha(id),raw).run();
   if(tracked)await sql(env,"INSERT INTO invoice_tracking(document_id,workspace_id,client_id,direction,basis,amount_cents,currency,due_date,source_hash,changed_by) VALUES(?,'w',?,?,'total',10000,'RON','2020-02-10',?,'owner')",id,firm,direction,await sha(raw)).run();
   return id;
  };
  const invoice=await makeDoc('A1'),outgoing=await makeDoc('B1',{direction:'outgoing'}),foreign=await makeDoc('C1',{firm:b}),raceDoc=await makeDoc('D1');
  const base='/api/receivable-followup-cases',query='?client='+a;
  const call=async(path,{method='GET',body,u=owner,status=200}={})=>{
   let res;try{res=await handleReceivableFollowupCases(new Request('https://example.invalid'+base+path,{method,headers:{'X-Token':u?.id??'none','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,u,h);}
   catch(e){res=Response.json({error:e.message},{status:e.status??500})}
   if(status!==null)assert.equal(res.status,status,path+' '+(res.status===status?'':await res.clone().text()));return {status:res.status,data:await res.json()};
  };
  const post=(p,body,status=201,u=owner)=>call(p,{method:'POST',body,status,u});
  const token=({revision,source_hash,payment_count,remaining_minor})=>({revision,source_hash,payment_count,remaining_minor});
  const candidates=async()=>(await call('/candidates'+query)).data.candidates;
  await call(query,{u:null,status:401});await call(query,{u:peer,status:404});await call(query,{u:client,status:403});
  let list=await candidates();assert.deepEqual(list.map(x=>x.document_id).sort(),[invoice,raceDoc].sort());assert.ok(!JSON.stringify(list).includes('raw_data'));
  const c=list.find(x=>x.document_id===invoice),d=list.find(x=>x.document_id===raceDoc),payload={client:a,document_id:invoice,source:token(c),data:baseData,confirm:true};
  await post('',{...payload,document_id:outgoing},409);await post('',{...payload,document_id:foreign},409);
  const official=async()=>Object.fromEntries(await Promise.all(['documents','invoice_tracking','invoice_tracking_payments','bank_links','bank_allocations','finance_plans','commercial_review_work','journal_drafts'].map(async t=>[t,(await db.prepare('SELECT count(*) n FROM '+t).first()).n])));
  let before=await official();
  const race=await Promise.all([post('',payload,null),post('',payload,null)]);assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  const record=race.find(x=>x.status===201).data.case,path='/'+record.id;
  assert.equal(record.source.remaining_minor,10000);assert.equal(record.source_stale,false);
  await call(path+'?client='+b,{status:404});
  const promise={...baseData,outcome:'promise',promised_amount:'50.00',promise_date:'2020-02-20',note:'Synthetic promise'};
  await post(path+'/revision',{client:a,revision:1,source:token(c),data:{...promise,promised_amount:'100.01'},confirm:true},400);
  const promised=(await post(path+'/revision',{client:a,revision:1,source:token(c),data:promise,confirm:true})).data.case;assert.equal(promised.data.promised_minor,5000);
  assert.deepEqual(await official(),before);
  // Test fixture's independent payment changes current source, not the case.
  await sql(env,"INSERT INTO invoice_tracking_payments(id,document_id,workspace_id,client_id,amount_cents,currency,paid_on,recorded_by) VALUES(?,?,'w',?,6000,'RON','2020-02-05','owner')",crypto.randomUUID(),invoice,a).run();
  before=await official();assert.equal((await call(path+query)).data.case.source_stale,true);
  await post(path+'/revision',{client:a,revision:2,source:token(c),data:promise,confirm:true},409);
  const current=(await candidates()).find(x=>x.document_id===invoice);assert.equal(current.remaining_minor,4000);
  await post(path+'/revision',{client:a,revision:2,source:token(current),data:promise,confirm:true},400);
  const dispute={...baseData,outcome:'disputed',dispute_reason:'Synthetic discrepancy',note:'Current source reviewed'};
  const review={client:a,revision:2,source:token(current),data:dispute,confirm:true};
  const edits=await Promise.all([post(path+'/revision',review,null),post(path+'/revision',review,null)]);assert.deepEqual(edits.map(x=>x.status).sort(),[201,409]);
  const close={...baseData,outcome:'closed',planned_action:null,planned_date:null,note:'Closed private follow-up only'};
  await post(path+'/revision',{client:a,revision:3,source:null,data:close,confirm:true});
  const history=(await call(path+'/history'+query)).data.history;assert.deepEqual(history.map(x=>x.data.outcome),['closed','disputed','promise','planned']);assert.equal(history[2].source.remaining_minor,10000);
  assert.deepEqual(await official(),before);
  // New duplicate invoice appears after candidate snapshot, before write.
  allHook=async s=>{if(s.startsWith('WITH docs AS')){allHook=null;await makeDoc('D1',{tracked:false});}};
  await post('',{...payload,document_id:raceDoc,source:token(d),data:{...baseData,reference:'DUPLICATE'}},409);
  assert.ok(!(await candidates()).some(x=>x.document_id===raceDoc));
  await assert.rejects(sql(env,'DELETE FROM receivable_followup_cases WHERE id=?',record.id).run(),/receivable_followup_immutable/);
  await assert.rejects(sql(env,'UPDATE receivable_followup_versions SET snapshot=? WHERE case_id=?','{}',record.id).run(),/receivable_followup_immutable/);
  assert.ok((await db.prepare("SELECT detail FROM audit WHERE action LIKE 'receivable_followup.%'").all()).results.every(r=>r.detail===''));
  await sql(env,'UPDATE sessions SET expires=? WHERE user_id=?',now()-1,owner.id).run();h.now=()=>now()-100;
  await call(query,{status:403});
 }finally{await mf.dispose()}
});
