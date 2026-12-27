import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {unzipSync,strFromU8} from 'fflate';
import Papa from 'papaparse';
import {handleMonthArchive,MONTH_ARCHIVE_LIMITS} from '../src/month-archive.js';
const sha=async bytes=>Buffer.from(await crypto.subtle.digest('SHA-256',bytes)).toString('hex');
const body={client_id:'c',period:'2026-12',confirm:true};
function fixture(){
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 db.exec("INSERT INTO workspaces(id,name) VALUES('w','Cabinet'),('w2','Different'); INSERT INTO clients(id,workspace_id,name,cui) VALUES('c','w','=HYPERLINK(1)','123'),('c2','w','Another company','124'),('c3','w2','Outside','124')");
 const users={};for(const [id,workspace_id,role,client_id] of [['a','w','accountant',null],['b','w','client','c'],['x','w2','accountant',null]]){db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash,username) VALUES(?,?,?,?,?,?,?,?)').run(id,workspace_id,client_id,id+'@example.invalid',id,role,'unused',id+'demo');users[id]={id,workspace_id,role,client_id}}
 const objects=new Map(),calls=[],env={FILES:{async get(key){calls.push(key);const file=objects.get(key);return file?{size:file.size??file.bytes.length,body:new Blob([file.bytes]).stream()}:null}}};
 const err=(status,message)=>Object.assign(new Error(message),{status});
 const h={err,ok:(v,m)=>{if(!v)throw err(400,m)},accountant:u=>{if(u.role!=='accountant')throw err(403,'Doar contabilul.')},checkClient:async(_,u,id)=>{let row=db.prepare('SELECT * FROM clients WHERE workspace_id=? AND id=?').get(u.workspace_id,id);if(!row)throw err(404,'Client inexistent.');return row},all:async(_,s,...a)=>db.prepare(s).all(...a),limit:async()=>{},sha,audit:(_,u,a,t,d)=>({run:async()=>db.prepare('INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,?,?,?)').run(crypto.randomUUID(),u.workspace_id,u.id,a,t,d)})};
 const add=async({id,workspace='w',client='c',intake='2026-12',date='2026-12-01',name='exemplu.pdf',mime='application/pdf',kind='invoice',status='review',number=' =1+1',total=20.5,bytes=new TextEncoder().encode('%PDF-'+id),key=workspace+'/'+client+'/'+id})=>{
  db.prepare('INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,intake_period) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(id,workspace,client,workspace==='w'?'a':'x','upload',kind,name,mime,key,await sha(bytes),status,JSON.stringify({number,date,total,currency:'RON'}),intake);
  objects.set(key,{bytes});return bytes;
 };
 const call=async(requestBody=body,user='a',status=200)=>{const req=new Request('https://sample.invalid/api/paperwork/archive',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(requestBody)});let r;try{r=await handleMonthArchive(req,env,users[user],h)}catch(e){r=Response.json({error:e.message},{status:e.status||500})}assert.equal(r.status,status,status===200?'':await r.clone().text());return r};
 return {db,env,h,users,objects,calls,add,call};
}
test('confirmed accountant ZIP includes exact monthly originals, safe filenames and manifest, with audit only',async()=>{
 const f=fixture();try{
  const pdf1=await f.add({id:'d1',name:'../../CON.pdf',date:'2026-11-01',status:'approved'});
  const pdf2=await f.add({id:'d2',name:'..\\CON.pdf',intake:null,status:'rejected'});
  await f.add({id:'d3',intake:'2026-11',date:'2026-12-31'});
  await f.add({id:'d4',date:'2026-11-01',intake:null});
  await f.add({id:'d5',client:'c2'});
  await f.add({id:'d6',workspace:'w2',client:'c3'});
  // Simulate inconsistent FK row: joins must exclude when workspace/client mismatch.
  await f.add({id:'d7',workspace:'w',client:'c3'});
  await f.call(body,'b',403);await f.call({...body,confirm:false},'a',400);await f.call({...body,period:'2026-13'},'a',400);await f.call({...body,client_id:'c3'},'a',404);await f.call(body,'x',404);await f.call({...body,period:'2025-01'},'a',404);assert.deepEqual(f.calls,[]);
  const before=f.db.prepare('SELECT * FROM documents ORDER BY id').all(),response=await f.call();
  assert.equal(response.headers.get('content-type'),'application/zip');assert.equal(response.headers.get('cache-control'),'private, no-store');assert.match(response.headers.get('content-disposition'),/attachment; filename="Dosar-123-2026-12.zip"/);
  const zipped=unzipSync(new Uint8Array(await response.arrayBuffer()));
  assert.deepEqual(Object.keys(zipped),['documente/001-CON.pdf','documente/002-CON.pdf','manifest.csv']);assert.deepEqual(zipped['documente/001-CON.pdf'],pdf1);assert.deepEqual(zipped['documente/002-CON.pdf'],pdf2);
  const manifest=Papa.parse(strFromU8(zipped['manifest.csv']),{header:true,delimiter:';',skipEmptyLines:true});
  assert.deepEqual(manifest.errors,[]);assert.equal(manifest.data.length,2);assert.equal(manifest.data[0].Client,"'=HYPERLINK(1)");assert.equal(manifest.data[0]['Număr document'],"' =1+1");assert.equal(manifest.data[0]['Data documentului'],'2026-11-01');assert.equal(manifest.data[1].Stare,'Respins');assert.equal(manifest.data[1]['Fișier în arhivă'],'documente/002-CON.pdf');
  assert.deepEqual(f.calls,['w/c/d1','w/c/d2']);assert.deepEqual(f.db.prepare('SELECT * FROM documents ORDER BY id').all(),before);
  assert.deepEqual(f.db.prepare('SELECT workspace_id,user_id,action,target,detail FROM audit').all().map(x=>({...x})),[{workspace_id:'w',user_id:'a',action:'paperwork.archive.download',target:'c',detail:'2026-12 · 2 documente · '+(pdf1.length+pdf2.length)+' octeți'}]);
 }finally{f.db.close()}
});
test('incomplete archive fails closed for missing, inconsistent or oversized originals, not silently partial',async()=>{
 const f=fixture();try{
  await f.add({id:'bad'});
  const file=f.objects.get('w/c/bad');f.objects.delete('w/c/bad');await f.call(body,'a',409);
  f.objects.set('w/c/bad',{bytes:new TextEncoder().encode('%PDF-XAD')});await f.call(body,'a',409);
  f.objects.set('w/c/bad',{...file,size:file.bytes.length-1});await f.call(body,'a',409);
  f.objects.set('w/c/bad',{...file,size:MONTH_ARCHIVE_LIMITS.fileBytes+1});await f.call(body,'a',413);
  f.objects.set('w/c/bad',file);f.db.prepare("UPDATE documents SET object_key='w2/c3/secret' WHERE id='bad'").run();f.calls.length=0;await f.call(body,'a',409);assert.deepEqual(f.calls,[]);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM audit').get().n,0);
 }finally{f.db.close()}
});
test('archive document and cumulative byte limits are enforced before successful download',async()=>{
 const f=fixture();try{
  for(let i=0;i<MONTH_ARCHIVE_LIMITS.count+1;i++)await f.add({id:'d'+i});
  await f.call(body,'a',413);assert.equal(f.calls.length,0);
  f.db.exec('DELETE FROM documents');f.objects.clear();
  for(let i=0;i<3;i++){const bytes=new Uint8Array(MONTH_ARCHIVE_LIMITS.fileBytes);bytes[0]=i;await f.add({id:'large'+i,bytes})}
  await f.call(body,'a',413);assert.equal(f.calls.length,3);assert.equal(f.db.prepare('SELECT count(*) AS n FROM audit').get().n,0);
 }finally{f.db.close()}
});
test('handler ignores unrelated route and wrong method, rejects malformed and large payload',async()=>{
 const f=fixture();try{
  assert.equal(await handleMonthArchive(new Request('https://sample.invalid/api/paperwork/archive'),f.env,f.users.a,f.h),null);
  assert.equal(await handleMonthArchive(new Request('https://sample.invalid/api/other',{method:'POST'}),f.env,f.users.a,f.h),null);
  for(const text of ['{','"',JSON.stringify({...body,extra:'x'.repeat(4096)})]){
   const req=new Request('https://sample.invalid/api/paperwork/archive',{method:'POST',headers:{'Content-Type':'application/json'},body:text});
   await assert.rejects(()=>handleMonthArchive(req,f.env,f.users.a,f.h),e=>e.status===400);
  }
 }finally{f.db.close()}
});

test('download rate limit is checked before storage reads',async()=>{
 const f=fixture();try{
  await f.add({id:'d'});
  f.h.limit=async()=>{throw f.h.err(429,'Limită')};
  await f.call(body,'a',429);
  assert.deepEqual(f.calls,[]);
  assert.equal(f.db.prepare('SELECT count(*) AS n FROM audit').get().n,0);
 }finally{f.db.close()}
});
