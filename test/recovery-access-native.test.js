// Native local D1/R2. All files, users, tokens and object-path corruption are
// synthetic fixtures. No outbound provider calls are allowed.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';

test('canonical recovery access: corrupt storage keys and cross-tenant metadata never expose original files or enter SAGA submission',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'recovery-access-fixture'},r2Buckets:{FILES:'recovery-access-fixture'},host:'127.0.0.1',port:0}));
 const originalFetch=globalThis.fetch;let externalCalls=0;
 try{
  const db=await mf.getD1Database('DB'),bucket=await mf.getR2Bucket('FILES'),reads=[],env={DB:db,FILES:{get:async key=>{reads.push(key);return bucket.get(key)}},TOKEN_ENCRYPTION_KEY:'synthetic-test-key-only-'.repeat(3)},origin='http://127.0.0.1:8142';
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const sql=(s,...args)=>db.prepare(s).bind(...args),sha=x=>createHash('sha256').update(x).digest('hex');
  const a=randomUUID(),b=randomUUID(),foreign=randomUUID(),w='owner-workspace',other='foreign-workspace';
  for(const ws of [w,other])await sql('INSERT INTO workspaces(id,name) VALUES(?,?)',ws,ws).run();
  for(const [id,ws,cui] of [[a,w,'12345678'],[b,w,'23456789'],[foreign,other,'34567890']])await sql('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,ws,'Synthetic '+id,cui).run();
  for(const [id,ws,c,role,char] of [['owner',w,null,'accountant','a'],['client',w,a,'client','b'],['staff',w,null,'client','c'],['foreign',other,null,'accountant','d'],['peer-client',w,b,'client','e']]){
   await sql('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',id,ws,c,id+'@example.invalid',id,id+'-test',role,'unused').run();
   await sql('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',sha(char.repeat(64)),id,Math.floor(Date.now()/1000)+3600).run();
  }
  await db.batch([sql('INSERT INTO team_members(user_id,workspace_id,revision) VALUES(?,?,?)','staff',w,'synthetic'),sql('INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES(?,?,?)','staff',w,a)]);
  let requestNo=0;
  const call=async(path,{method='GET',body,who='a',code=200}={})=>{
   const n=++requestNo,headers={Origin:origin,'CF-Connecting-IP':'192.0.'+Math.floor(n/250)+'.'+(n%250+1)};if(who)headers.Cookie='harvest_session='+who.repeat(64);if(body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const res=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);
   assert.equal(res.status,code,path+' '+(res.status===code?'':await res.clone().text()));
   return res;
  };
  const get=(path,who='a',code=200)=>call(path,{who,code});
  const post=(path,body,who='a',code=200)=>call(path,{method:'POST',body,who,code});
  const bytes=(label,type='pdf')=>type==='xml'?'<Facturi>'+label+'</Facturi>':'%PDF-1.4\n'+label+'\n%%EOF\n';
  const doc=async(ws,c,user,label,put=true)=>{
   const id=randomUUID(),key=ws+'/'+c+'/'+id,body=bytes(label);
   await sql('INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256) VALUES(?,?,?,?,?,?,?,?,?,?)',id,ws,c,user,'upload','other',label+'.pdf','application/pdf',key,sha(body)).run();
   if(put)await bucket.put(key,body);
   return {id,key,body};
  };
  const report=async(ws,c,user,label,put=true)=>{
   const id=randomUUID(),key=ws+'/'+c+'/reports/'+id,body=bytes(label);
   await sql("INSERT INTO hub_reports(id,workspace_id,client_id,period,title,kind,name,object_key,sha256,size_bytes,published_by) VALUES(?,?,?,'2020-01',?,'situatie',?,?,?,?,?)",id,ws,c,label,label+'.pdf',key,sha(body),Buffer.byteLength(body),user).run();
   if(put)await bucket.put(key,body);
   return {id,key,body};
  };
  const exportFile=async(ws,c,user,label,put=true)=>{
   const id=randomUUID(),key=ws+'/exports/'+id,body=bytes(label,'xml');
   await sql("INSERT INTO exports(id,workspace_id,client_id,user_id,document_ids,object_key) VALUES(?,?,?,?,'[]',?)",id,ws,c,user,key).run();
   if(put)await bucket.put(key,body);
   return {id,key,body};
  };
  const d=await doc(w,a,'owner','Synthetic owner document'),sibling=await doc(w,b,'owner','Synthetic sibling document'),f=await doc(other,foreign,'foreign','Synthetic FOREIGN private document'),missing=await doc(w,a,'owner','Synthetic missing document',false);
  // Individual FKs accept this inconsistent restored row; paired tenant joins
  // must deny it even if a canonical-looking object is present.
  const mixed=await doc(w,foreign,'owner','Synthetic inconsistent document');
  const target=await report(w,a,'owner','Synthetic owner report'),reportMissing=await report(w,a,'owner','Synthetic missing report',false),mixedReport=await report(w,foreign,'owner','Synthetic inconsistent report');
  const secretReportKey=other+'/'+foreign+'/reports/'+randomUUID();await bucket.put(secretReportKey,bytes('Synthetic FOREIGN orphan report'));
  const exp=await exportFile(w,a,'owner','Synthetic owner export'),outsideExport=await exportFile(other,foreign,'foreign','Synthetic FOREIGN export'),missingExport=await exportFile(w,a,'owner','Synthetic missing export',false),mixedExport=await exportFile(w,foreign,'owner','Synthetic inconsistent export');
  const dp=x=>'/documents/'+x.id+'/file',sp=x=>'/staff/documents/'+x.id+'/file',rp=x=>'/hub/reports/'+x.id+'/file',ep=x=>'/exports/'+x.id;
  const positive=async(path,x,who='a')=>{
   const before=reads.length,r=await get(path,who);
   assert.equal(await r.text(),x.body);assert.deepEqual(reads.slice(before),[x.key]);assert.match(r.headers.get('cache-control')||'',/no-store/);
  };
  const denied=async(path,who='a',code=404,expectedReads=0)=>{
   const before=reads.length,r=await get(path,who,code),body=await r.text();
   assert.equal(reads.length-before,expectedReads);
   assert(!body.includes(f.key)&&!body.includes(secretReportKey)&&!body.includes(outsideExport.key)&&!body.includes('Synthetic FOREIGN'),body);
  };
  await positive(dp(d),d);await positive(dp(d),d,'b');await positive(sp(d),d,'c');
  await denied(dp(d),'c',403);await denied(dp(d),'d');await denied(dp(sibling),'b');await denied(dp(f),'a');await denied(sp(sibling),'c');
  await denied(dp(mixed));await denied('/documents/'+mixed.id);
  const documentList=(await(await get('/documents')).json()).documents;assert(!documentList.some(x=>x.id===mixed.id));
  await denied(dp(missing),'a',404,1);
  for(const badKey of [f.key,sibling.key,exp.key]){
   await sql('UPDATE documents SET object_key=? WHERE id=?',badKey,d.id).run();
   await denied(dp(d));await denied(dp(d),'b');await denied(sp(d),'c');
  }
  await sql('UPDATE documents SET object_key=? WHERE id=?',d.key,d.id).run();await positive(dp(d),d);
  await positive(rp(target),target);await positive(rp(target),target,'b');
  await denied(rp(target),'c',403);await denied(rp(target),'d');await denied(rp(target),'e');
  await denied(rp(mixedReport));await denied(rp(reportMissing),'a',404,1);
  await sql('UPDATE hub_reports SET object_key=? WHERE id=?',secretReportKey,target.id).run();
  await denied(rp(target));await denied(rp(target),'b');
  await sql('UPDATE hub_reports SET object_key=? WHERE id=?',target.key,target.id).run();
  await post('/hub/reports/'+target.id+'/revoke',{confirm:true});
  await denied(rp(target),'b');await positive(rp(target),target); // owner keeps retained original
  await positive(ep(exp),exp);await denied(ep(exp),'b',403);await denied(ep(exp),'c',403);await denied(ep(exp),'d');
  await denied(ep(missingExport),'a',404,1);await denied(ep(mixedExport));await denied(ep(outsideExport));
  const exportRows=(await(await get('/exports')).json()).exports;assert(!exportRows.some(x=>x.id===mixedExport.id));
  await sql('UPDATE exports SET object_key=? WHERE id=?',outsideExport.key,exp.id).run();await denied(ep(exp));
  // Configure only an invented, local credential via the existing endpoint.
  // The process-level network stub blocks ALL non-loopback requests, ensuring
  // even a regression cannot reach SAGA or any outside provider.
  globalThis.fetch=async(input,init)=>{
   const u=new URL(typeof input==='string'||input instanceof URL?input:input.url);
   if(u.hostname!=='127.0.0.1'&&u.hostname!=='localhost'){externalCalls++;throw Error('Synthetic external request denied');}
   return originalFetch(input,init);
  };
  await post('/saga/connect',{key:'synthetic-not-a-real-api-key'});
  let before=reads.length;await post(ep(exp)+'/saga',{confirm:true},'a',404);assert.equal(reads.length,before);
  before=reads.length;await post(ep(mixedExport)+'/saga',{confirm:true},'a',404);assert.equal(reads.length,before);
  before=reads.length;await post(ep(missingExport)+'/saga',{confirm:true},'a',404);assert.deepEqual(reads.slice(before),[missingExport.key]);
  assert.equal(externalCalls,0);
  for(const x of [exp,mixedExport,missingExport])assert.equal((await sql('SELECT saga_state FROM exports WHERE id=?',x.id).first()).saga_state,'not_sent');
  assert.equal((await sql('SELECT state FROM saga_connections WHERE workspace_id=?',w).first()).state,'ready');
  await sql('UPDATE exports SET object_key=? WHERE id=?',exp.key,exp.id).run();await positive(ep(exp),exp);
  assert.equal((await sql("SELECT count(*) n FROM audit WHERE action='team.document_downloaded' AND target=?",d.id).first()).n,1);
  assert.equal((await sql("SELECT count(*) n FROM audit WHERE action LIKE 'saga.%' AND action<>'saga.key_saved'").first()).n,0);
 }finally{globalThis.fetch=originalFetch;await mf.dispose()}
});
