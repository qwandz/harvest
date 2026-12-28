// Native local D1+R2 persistence rehearsal for all three object families.
// Entirely synthetic: new Miniflare directories only, no Cloudflare account,
// tokens, runtime network requests, live state, .dev.vars or .wrangler reads.
// Direct fixture inserts isolate backup verification from business-form flows;
// neither the fixture nor the copy operation is a production backup tool.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,rmSync,readFileSync,readdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import worker from '../src/worker.js';

const sha=b=>createHash('sha256').update(b).digest('hex');
const canonical=row=>{
 if(row.family==='document')return row.workspace_id+'/'+row.client_id+'/'+row.id;
 if(row.family==='export')return row.workspace_id+'/exports/'+row.id;
 if(row.family==='report')return row.workspace_id+'/'+row.client_id+'/reports/'+row.id;
 throw Error('unknown family');
};
const MAX_FIXTURE_OBJECTS=32,MAX_FIXTURE_BYTES=100_000;
async function metadata(db){
 // Keep revoked report rows: revocation removes client access, NOT the R2 object.
 // Legacy exports store neither expected digest nor expected byte size.
 const {results}=await db.prepare("SELECT family,id,workspace_id,client_id,object_key,expected_sha,expected_size,record_state,client_scope FROM ("+
  "SELECT 'document' AS family,d.id,d.workspace_id,d.client_id,d.object_key,d.sha256 AS expected_sha,NULL AS expected_size,d.status AS record_state,c.workspace_id AS client_scope FROM documents d LEFT JOIN clients c ON c.id=d.client_id UNION ALL "+
  "SELECT 'export',e.id,e.workspace_id,e.client_id,e.object_key,NULL,NULL,NULL,c.workspace_id FROM exports e LEFT JOIN clients c ON c.id=e.client_id UNION ALL "+
  "SELECT 'report',r.id,r.workspace_id,r.client_id,r.object_key,r.sha256,r.size_bytes,r.state,c.workspace_id FROM hub_reports r LEFT JOIN clients c ON c.id=r.client_id) ORDER BY family,id LIMIT "+(MAX_FIXTURE_OBJECTS+1)).all();
 assert.ok(results.length<=MAX_FIXTURE_OBJECTS,'bounded fixture object inventory');
 const keys=new Set();
 for(const row of results){
  assert.equal(row.client_scope,row.workspace_id,'canonical tenant/client scope');
  assert.equal(row.object_key,canonical(row),'canonical object key');
  assert.ok(!keys.has(row.object_key),'duplicate object key');keys.add(row.object_key);
 }
 return results;
}
async function manifest(db,files){
 const rows=await metadata(db);
 const listing=await files.list({limit:MAX_FIXTURE_OBJECTS+1});
 assert.equal(listing.truncated,false,'bounded fixture bucket listing');
 assert.deepEqual(listing.objects.map(x=>x.key).sort(),rows.map(r=>r.object_key).sort(),'missing or orphan object');
 const objects=[];
 for(const row of rows){
  const f=await files.get(row.object_key);assert.ok(f,'missing object');
  assert.ok(Number.isSafeInteger(f.size)&&f.size>0&&f.size<=MAX_FIXTURE_BYTES,'bounded synthetic object');
  const bytes=Buffer.from(await f.arrayBuffer()),digest=sha(bytes);
  assert.equal(bytes.length,f.size,'object size inconsistent with R2');
  if(row.expected_sha!==null)assert.equal(digest,row.expected_sha,'recorded object SHA mismatch');
  if(row.expected_size!==null)assert.equal(bytes.length,row.expected_size,'recorded object size mismatch');
  objects.push({...row,observed_sha256:digest,observed_bytes:bytes.length});
 }
 return {version:2,metadata_sha256:sha(JSON.stringify(rows)),objects};
}
async function verify(db,files,saved){
 assert.equal(saved.version,2,'manifest version');
 const now=await manifest(db,files);
 assert.equal(now.metadata_sha256,saved.metadata_sha256,'manifest metadata SHA mismatch');
 assert.deepEqual(now.objects,saved.objects,'manifest object evidence mismatch');
}
// Hash exact files in quiesced, synthetic state only. Digest of these copied
// bytes is not a statement about a remote DB export or R2 backup mechanism.
function stateFiles(root,rel=''){
 return readdirSync(join(root,rel),{withFileTypes:true}).sort((a,b)=>a.name.localeCompare(b.name)).flatMap(e=>{
  const p=rel?rel+'/'+e.name:e.name;
  if(e.isDirectory())return stateFiles(root,p);
  assert.ok(e.isFile(),'unexpected non-file in synthetic persistence tree');
  const bytes=readFileSync(join(root,p));
  return [{path:p,bytes:bytes.length,sha256:sha(bytes)}];
 });
}
test('native isolated restore manifest v2 verifies document, export, published and revoked report bytes',{timeout:60000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'harvest-three-family-synthetic-'));
 const source=join(dir,'source'),backup=join(dir,'backup'),restored=join(dir,'restored'),manifestPath=join(dir,'manifest.json');
 process.env.WRANGLER_SEND_METRICS='false';process.env.WRANGLER_LOG_PATH=join(dir,'wrangler.log');
 let mf,db,files,env;
 const fixtureBytes=new Map();
 const owner='a'.repeat(64),peer='b'.repeat(64),customer='c'.repeat(64);
 async function open(root){
  mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("fixture")}}',d1Databases:{DB:'three-family-fixture-db'},r2Buckets:{FILES:'three-family-fixture-bucket'},resourcePersistencePath:root,host:'127.0.0.1',port:0}));
  db=await mf.getD1Database('DB');files=await mf.getR2Bucket('FILES');env={DB:db,FILES:files};
 }
 async function put(key,content,type){
  const bytes=Buffer.from(content);fixtureBytes.set(key,bytes);
  await files.put(key,bytes,{httpMetadata:{contentType:type}});return bytes;
 }
 const run=(sql,...args)=>db.prepare(sql).bind(...args).run();
 const schema=async()=> (await db.prepare("SELECT name,type,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all()).results;
 const get=async(path,token,status=200)=>{
  const response=await worker.fetch(new Request('http://127.0.0.1/api'+path,{headers:token?{Cookie:'harvest_session='+token}:{}}),env);
  assert.equal(response.status,status,path);return response;
 };
 const compare=async(path,token,key)=>{
  const response=await get(path,token);assert.equal(sha(Buffer.from(await response.arrayBuffer())),sha(fixtureBytes.get(key)));
 };
 const replace=async key=>files.put(key,fixtureBytes.get(key));
 try{
  const {unstable_splitSqlQuery}=await import('wrangler');
  await open(source);
  for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort()){
   const statements=unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
   try{await db.batch(statements.map(s=>db.prepare(s)))}catch(e){throw Error(n+': '+e.message)}
  }
  await run("INSERT INTO workspaces(id,name) VALUES('w','Synthetic owner workspace'),('peer','Synthetic peer workspace')");
  await run("INSERT INTO clients(id,workspace_id,name,cui) VALUES('c','w','Synthetic company','12345678'),('pc','peer','Synthetic peer company','23456789')");
  for(const [id,w,c,role,token] of [['u','w',null,'accountant',owner],['p','peer',null,'accountant',peer],['cust','w','c','client',customer]]){
   await run("INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,'synthetic-inert-not-a-password')",id,w,c,id+'@example.invalid','Synthetic user '+id,'synthetic-'+id,role);
   await run('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',sha(token),id,Math.floor(Date.now()/1000)+3600);
  }
  const original=await put('w/c/a1','%PDF-1.4\nSynthetic original\n%%EOF\n','application/pdf');
  await run("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,status,name,mime,object_key,sha256,intake_period) VALUES('a1','w','c','u','upload','invoice','exported','synthetic.pdf','application/pdf','w/c/a1',?,'2026-12')",sha(original));
  const second=await put('peer/pc/a2','%PDF-1.4\nSynthetic peer original\n%%EOF\n','application/pdf');
  await run("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,intake_period) VALUES('a2','peer','pc','p','upload','other','synthetic-peer.pdf','application/pdf','peer/pc/a2',?,'2026-12')",sha(second));
  await put('w/exports/b1','<?xml version="1.0"?><synthetic-export/>','application/xml');
  await run("INSERT INTO exports(id,workspace_id,client_id,user_id,document_ids,object_key) VALUES('b1','w','c','u','[\"a1\"]','w/exports/b1')");
  const report1=await put('w/c/reports/c1','%PDF-1.4\nSynthetic published report\n%%EOF\n','application/pdf');
  const report2=await put('w/c/reports/c2','%PDF-1.4\nSynthetic revoked report\n%%EOF\n','application/pdf');
  for(const [id,bytes,state] of [['c1',report1,'published'],['c2',report2,'revoked']]){
   await run("INSERT INTO hub_reports(id,workspace_id,client_id,period,title,kind,name,object_key,sha256,size_bytes,state,published_by,revoked_at) VALUES(?,'w','c','2026-12','Synthetic report','altul','synthetic-report.pdf',?,?,?,?,'u',?)",id,'w/c/reports/'+id,sha(bytes),bytes.length,state,state==='revoked'?'2026-12-20 00:00:00':null);
  }
  const beforeSchema=await schema(),before=await manifest(db,files);
  assert.equal(before.objects.length,5);
  assert.deepEqual(before.objects.map(x=>x.family),['document','document','export','report','report']);
  for(const item of before.objects){assert.equal(item.observed_sha256,sha(fixtureBytes.get(item.object_key)));assert.equal(item.observed_bytes,fixtureBytes.get(item.object_key).length)}
  const exp=before.objects.find(x=>x.family==='export');
  assert.equal(exp.expected_sha,null);assert.equal(exp.expected_size,null);
  assert.equal(before.objects.find(x=>x.id==='c2').record_state,'revoked');
  assert.equal(before.objects.find(x=>x.id==='c2').expected_size,report2.length);
  // Only after disposal (no writers) pair the manifest with exact persisted
  // state; then restore to a distinct newly-created path, never over source.
  await mf.dispose();mf=null;
  const snapshot={...before,state_files:stateFiles(source)};
  assert.ok(snapshot.state_files.length>0);
  cpSync(source,backup,{recursive:true});assert.deepEqual(stateFiles(backup),snapshot.state_files);
  writeFileSync(manifestPath,JSON.stringify(snapshot));
  rmSync(source,{recursive:true,force:true});
  const saved=JSON.parse(readFileSync(manifestPath,'utf8'));
  cpSync(backup,restored,{recursive:true});assert.deepEqual(stateFiles(restored),saved.state_files);
  await open(restored);
  assert.deepEqual(await schema(),beforeSchema);
  assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
  await verify(db,files,saved);
  // Rehearsal-only representative restored access. Revoked report bytes remain
  // recoverable by the accountant, but the client cannot obtain them.
  await compare('/documents/a1/file',owner,'w/c/a1');
  await compare('/documents/a1/file',customer,'w/c/a1');
  await compare('/documents/a2/file',peer,'peer/pc/a2');
  await get('/documents/a2/file',owner,404);
  await compare('/exports/b1',owner,'w/exports/b1');
  await get('/exports/b1',peer,404);await get('/exports/b1',customer,403);
  await compare('/hub/reports/c1/file',owner,'w/c/reports/c1');
  await compare('/hub/reports/c1/file',customer,'w/c/reports/c1');
  await compare('/hub/reports/c2/file',owner,'w/c/reports/c2');
  await get('/hub/reports/c2/file',customer,404);await get('/hub/reports/c1/file',peer,404);
  // All mutations exercise only the isolated restored fixture, never backup.
  const missing='w/c/reports/c2';await files.delete(missing);
  await assert.rejects(()=>verify(db,files,saved),/missing or orphan object/);await replace(missing);
  const orphan='w/c/reports/synthetic-orphan';await files.put(orphan,'orphan fixture');
  await assert.rejects(()=>verify(db,files,saved),/missing or orphan object/);await files.delete(orphan);
  for(const key of ['w/c/a1','w/c/reports/c1','w/exports/b1']){
   await files.put(key,Buffer.alloc(fixtureBytes.get(key).length,0));
   await assert.rejects(()=>verify(db,files,saved),/recorded object SHA mismatch|manifest object evidence mismatch/);await replace(key);
  }
  await run("UPDATE hub_reports SET size_bytes=size_bytes-1 WHERE id='c1'");
  await assert.rejects(()=>verify(db,files,saved),/recorded object size mismatch/);
  await run("UPDATE hub_reports SET size_bytes=? WHERE id='c1'",report1.length);
  await run("UPDATE exports SET object_key='peer/pc/a2' WHERE id='b1'");
  await assert.rejects(()=>verify(db,files,saved),/canonical object key/);
  await run("UPDATE exports SET object_key='w/exports/b1' WHERE id='b1'");
  await assert.rejects(()=>verify(db,files,{...saved,objects:[...saved.objects,saved.objects[0]]}),/manifest object evidence mismatch/);
  await verify(db,files,saved);
  // A local restored database does not automatically constitute suitable
  // operational credential recovery. Simulate revocation before reopening.
  await run('DELETE FROM sessions');
  await get('/documents/a1/file',owner,401);
  assert.deepEqual(stateFiles(backup),saved.state_files,'isolated restore did not touch saved backup bytes');
 }finally{if(mf)await mf.dispose();rmSync(dir,{recursive:true,force:true})}
});
