import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {randomUUID,createHash} from 'node:crypto';
import {sagaXML} from '../src/documents.js';
import {parseExportEvidence,handleExportEvidenceControl} from '../src/export-evidence-control.js';
const migration=readFileSync(new URL('../migrations/0068_export_evidence_control.sql',import.meta.url),'utf8');
const invoice=n=>({number:n,date:'2026-12-05',due:'2026-12-20',currency:'RON',seller:{name:'Synthetic & Test',cui:'12345678'},buyer:{name:'Synthetic Client',cui:'23456789'},net:100,vat:19,total:119,reverse:'no',cashVAT:'no',lines:[{description:'Synthetic <sample>',unit:'BUC',quantity:1,unitPrice:100,net:100,vat:19,vatRate:19,account:'401',deduction:''}]});
const xml=sagaXML([{id:'doc-a',data:invoice('0007')},{id:'doc-b',data:invoice('0008')}],{cui:'23456789'});
const fixture=()=>{
 const db=new DatabaseSync(':memory:');db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE workspaces(id TEXT PRIMARY KEY);
 CREATE TABLE clients(id TEXT PRIMARY KEY,workspace_id TEXT,name TEXT);
 CREATE TABLE users(id TEXT PRIMARY KEY,workspace_id TEXT,role TEXT);
 CREATE TABLE team_members(user_id TEXT);
 CREATE TABLE sessions(hash TEXT,user_id TEXT,expires INTEGER);
 CREATE TABLE exports(id TEXT PRIMARY KEY,workspace_id TEXT,client_id TEXT,document_ids TEXT,object_key TEXT,created_at TEXT,saga_state TEXT);
 CREATE TABLE documents(id TEXT PRIMARY KEY,workspace_id TEXT,client_id TEXT,data TEXT,kind TEXT,status TEXT,updated_at TEXT);
 CREATE TABLE audit(id TEXT PRIMARY KEY,workspace_id TEXT,user_id TEXT,action TEXT,target TEXT,detail TEXT);
 INSERT INTO workspaces VALUES('w'),('v');
 INSERT INTO clients VALUES('c','w','Synthetic client'),('foreign','v','Foreign synthetic');
 INSERT INTO users VALUES('owner','w','accountant'),('other','v','accountant'),('staff','w','client');
 INSERT INTO team_members VALUES('staff');
 INSERT INTO sessions VALUES('owner-cookie','owner',1000000),('other-cookie','other',1000000);
 INSERT INTO exports VALUES('e','w','c','["doc-a","doc-b"]','w/exports/e','2026-12-05','queued'),('foreign-e','v','foreign','["doc-x"]','v/exports/foreign-e','2026-12-05','not_sent'),('bad-e','w','c','["doc-a"]','v/exports/foreign-e','2026-12-05','not_sent');
 `);db.exec(migration);
 const add=db.prepare("INSERT INTO documents VALUES(?,'w','c',?,'invoice','exported','2026-12-05')");
 add.run('doc-a',JSON.stringify(invoice('0007')));add.run('doc-b',JSON.stringify(invoice('0008')));
 const files=new Map([['w/exports/e',xml],['v/exports/foreign-e','foreign']]),reads=[],heads=[],hooks={};
 const versions=new Map([...files.keys()].map(key=>[key,1]));
 const mapSet=files.set.bind(files);
 files.set=(key,value)=>{versions.set(key,(versions.get(key)||0)+1);return mapSet(key,value)};
 const fileObject=key=>{const value=files.get(key);if(value===undefined)return null;const bytes=typeof value==='string'?new TextEncoder().encode(value):value;return {bytes,key,size:bytes.length,etag:createHash('md5').update(bytes).digest('hex'),version:'version-'+versions.get(key)}};
 const err=(status,message)=>Object.assign(Error(message),{status}),first=(env,sql,...args)=>db.prepare(sql).get(...args);
 const h={err,ok:(yes,msg)=>{if(!yes)throw err(400,msg)},accountant:u=>{if(u.role!=='accountant')throw err(403,'role')},first,all:(env,sql,...args)=>db.prepare(sql).all(...args),sql:(env,sql,...args)=>({sql,args}),uuid:randomUUID,sha:async x=>x,tokenFrom:req=>req.headers.get('Cookie'),now:()=>100,limit:async()=>{},async checkClient(env,u,id){const row=first(env,'SELECT id FROM clients WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!row)throw err(404,'client');return row},json:(v,status=200)=>Response.json(v,{status})};
 const env={FILES:{
  async head(key){heads.push(key);hooks.beforeHead?.(key,heads.length);const f=fileObject(key);if(!f)return null;const {bytes,...meta}=f;return meta},
  async get(key,options){reads.push(key);hooks.beforeGet?.(key,options);const f=fileObject(key);if(!f)return null;const {bytes,...meta}=f;assert.equal(typeof options?.onlyIf?.etagMatches,'string');if(meta.etag!==options.onlyIf.etagMatches)return meta;const body=new Response(bytes).body;hooks.afterGet?.(key);return {...meta,body}}
 },DB:{async batch(stmts){db.exec('BEGIN');try{const r=stmts.map(s=>db.prepare(s.sql).run(...s.args));db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}}};
 const owner={id:'owner',workspace_id:'w',role:'accountant'},other={id:'other',workspace_id:'v',role:'accountant'},staff={id:'staff',workspace_id:'w',role:'collaborator'};
 const call=async(path,body=null,user=owner,code=200)=>{
  const req=new Request('https://synthetic.invalid/api/export-evidence-control'+path,{method:body?'POST':'GET',headers:{Cookie:user?.id+'-cookie','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined});let r;try{r=await handleExportEvidenceControl(req,env,user,h)}catch(e){assert.equal(e.status,code,String(e.stack));return null}assert.equal(r.status,code);return r.json()
 };
 return {db,call,files,reads,heads,hooks,owner,other,staff};
};
const resultBody=(d,over={})=>({source_sha256:d.source_sha256,manifest_sha256:d.manifest_sha256,revision:d.review?.revision??null,results:[{document_id:'doc-a',state:'matched',reference:'Synthetic result 7',note:''},{document_id:'doc-b',state:'unknown',reference:'',note:'Not yet checked'}],confirm:true,...over});
test('real generator XML preserves GUID and leading zero identity; unsafe structures reject',()=>{
 const rows=parseExportEvidence(xml);assert.equal(rows.length,2);assert.equal(rows[0].number,'0007');assert.equal(rows[0].document_id,'doc-a');assert.equal(rows[0].date,'05.12.2026');
 assert.throws(()=>parseExportEvidence(xml.replace('doc-b','doc-a')));
 assert.throws(()=>parseExportEvidence(xml.replace('<GUID_factura>doc-a</GUID_factura>','<GUID_factura>doc-a</GUID_factura><GUID_factura>doc-a</GUID_factura>')));
 assert.throws(()=>parseExportEvidence(xml.replace('<Facturi>','<!DOCTYPE Facturi [<!ENTITY x SYSTEM "file:///synthetic">]><Facturi>')));
 assert.throws(()=>parseExportEvidence(xml.replace('doc-a',' doc-a ')));
});
test('manifest reads only canonical in-scope original and reports exact observed digest',async()=>{
 const {db,call,reads,heads,other,staff,files}=fixture();try{
  await call('/e',null,other,404);await call('/e',null,staff,403);assert.deepEqual(reads,[]);assert.deepEqual(heads,[]);
  const bad=await call('/bad-e');assert.equal(bad.source_state,'invalid_reference');assert.deepEqual(reads,[]);assert.deepEqual(heads,[]);
  const d=await call('/e');assert.equal(d.source_state,'observed');assert.equal(d.can_review,true);assert.equal(d.source_sha256,createHash('sha256').update(xml).digest('hex'));assert.equal(d.manifest.invoices[0].current_state,'selected_fields_match');
  db.exec("UPDATE exports SET document_ids='[\"doc-a\",\"doc-missing\"]' WHERE id='e'");
  const mismatch=await call('/e');assert.equal(mismatch.source_state,'identity_mismatch');assert.equal(mismatch.can_review,false);assert.deepEqual(mismatch.manifest.missing_intended_ids,['doc-missing']);assert.deepEqual(mismatch.manifest.unexpected_ids,['doc-b']);
  db.exec("UPDATE exports SET document_ids='[\"doc-a\",\"doc-b\"]' WHERE id='e'");
  files.delete('w/exports/e');assert.equal((await call('/e')).source_state,'missing_original');
  files.set('w/exports/e','<invalid>');assert.equal((await call('/e')).source_state,'invalid_xml');
  assert.ok(reads.every(k=>k==='w/exports/e'));assert.ok(heads.every(k=>k==='w/exports/e'));
 }finally{db.close()}
});
test('manual result immutable exact IDs, source and revision CAS; no change to export or docs',async()=>{
 const {db,call,files}=fixture();try{
  const d=await call('/e');const originalRows=db.prepare("SELECT * FROM documents ORDER BY id").all(),originalExports=db.prepare("SELECT * FROM exports ORDER BY id").all();
  await call('/e',resultBody(d,{results:[{document_id:'doc-a',state:'matched',reference:'',note:''}]}),undefined,400);
  await call('/e',resultBody(d,{results:[{document_id:'doc-a',state:'unknown',reference:'',note:''}]}),undefined,400);
  await call('/e',resultBody(d,{source_sha256:'a'.repeat(64)}),undefined,409);
  const first=await call('/e',resultBody(d),undefined,201);
  let now=await call('/e');assert.equal(now.review_state,'current');assert.equal(now.review.revision,first.revision);
  await call('/e',resultBody(d),undefined,409);
  assert.deepEqual(db.prepare("SELECT * FROM documents ORDER BY id").all(),originalRows);assert.deepEqual(db.prepare("SELECT * FROM exports ORDER BY id").all(),originalExports);
  assert.throws(()=>db.exec("UPDATE export_evidence_reviews SET result_json='[]'"));assert.throws(()=>db.exec("DELETE FROM export_evidence_reviews"));
  db.exec("UPDATE documents SET data='{}' WHERE id='doc-a'");now=await call('/e');assert.equal(now.review_state,'stale');assert.equal(now.manifest.invoices[0].current_state,'unavailable_current');
  await call('/e',resultBody(d,{revision:first.revision}),undefined,409);
  const second=await call('/e',resultBody(now),undefined,201);assert.equal(second.version_no,2);
  const history=await call('/e/history');assert.equal(history.versions.length,2);assert.equal(history.versions[1].revision,first.revision);
  const old=await call('/e');files.set('w/exports/e',xml+'\n');const changed=await call('/e');assert.equal(changed.review_state,'stale');await call('/e',resultBody(old),undefined,409);
  assert.equal(db.prepare('SELECT count(*) n FROM audit').get().n,2);
 }finally{db.close()}
});
test('list scope, keyset limit, owner session and no read on list',async()=>{
 const {db,call,reads}=fixture();try{
  const add=db.prepare("INSERT INTO exports VALUES(?,'w','c','[]','w/exports/x','2026-12-05','not_sent')");
  for(let i=0;i<30;i++)add.run('test-'+String(i).padStart(2,'0'));
  const list=await call('?client=c');assert.equal(list.exports.length,25);assert.equal(list.next,list.exports.at(-1).id);
  const end=await call('?client=c&after='+list.next);assert.equal(end.exports.length,7);assert.equal(end.next,null);
  assert.deepEqual(reads,[]);await call('?client=foreign',null,undefined,404);
  db.exec("DELETE FROM sessions WHERE user_id='owner'");await call('/e',null,undefined,403);assert.deepEqual(reads,[]);
 }finally{db.close()}
});

test('R2 object replacement or deletion fails closed, including equal bytes and final pre-write HEAD',async()=>{
 const {db,call,files,heads,hooks}=fixture();try{
  // Conditional GET returns metadata but no body if etag changed.
  hooks.beforeGet=()=>files.set('w/exports/e',xml+'\n');
  await call('/e',null,undefined,409);hooks.beforeGet=null;files.set('w/exports/e',xml);
  // ETag and size can be identical after a fresh upload: the version must match.
  hooks.beforeGet=()=>files.set('w/exports/e',xml);
  await call('/e',null,undefined,409);hooks.beforeGet=null;
  // Simulate the original being replaced after its body stream is opened.
  hooks.afterGet=()=>files.set('w/exports/e',xml+'\n');
  await call('/e',null,undefined,409);hooks.afterGet=null;files.set('w/exports/e',xml);
  // The object disappears after the post-stream HEAD, while D1 metadata is read.
  let start=heads.length;
  hooks.beforeHead=(key,count)=>{if(count===start+3)files.delete(key)};
  await call('/e',null,undefined,409);hooks.beforeHead=null;files.set('w/exports/e',xml);
  const original=await call('/e');
  files.set('w/exports/e',xml);
  const replacement=await call('/e');
  assert.equal(original.source_sha256,replacement.source_sha256);
  assert.notEqual(original.manifest_sha256,replacement.manifest_sha256);
  await call('/e',resultBody(original),undefined,409);
  // Deletion in the final HEAD before D1 persistence cannot create a review or audit.
  start=heads.length;hooks.beforeHead=(key,count)=>{if(count===start+4)files.delete(key)};
  await call('/e',resultBody(replacement),undefined,409);hooks.beforeHead=null;
  assert.equal(db.prepare('SELECT count(*) n FROM export_evidence_reviews').get().n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM audit').get().n,0);
  files.set('w/exports/e',xml);const fresh=await call('/e');assert.equal(fresh.observation_scope,'observed_at_read_not_atomic_across_stores');
  await call('/e',resultBody(fresh),undefined,201);
  assert.equal(db.prepare('SELECT count(*) n FROM export_evidence_reviews').get().n,1);
 }finally{db.close()}
});

test('receipt B/C export manifest and manual result use actual saved routing CIF, not generic blank receipt buyer',async()=>{
 const {sagaReceiptXML}=await import('../src/saga-receipt.js');
 const {db,call,files}=fixture();try{
  const c={id:'c',name:'Synthetic Client',cui:'23456789'},d={kind:'receipt',number:'BON-01',date:'2026-12-05',currency:'RON',seller:{name:'Synthetic Seller',cui:'RO12345678'},receiptBuyerCui:'',net:100,vat:19,total:119,receiptVatRate:19};
  const classification={type:'B',description:'Synthetic cost',account:'628',deduction:'normal',vat_rate:19,confirm_single_rate:true,confirm_normal:true,confirm_purchase:true};
  const generated=sagaReceiptXML([{id:'doc-a',data:d,classification}],c,'2026-12');
  const rows=parseExportEvidence(generated);assert.equal(rows[0].receipt_type,'B');assert.equal(rows[0].buyer_cui,c.cui);
  db.prepare("UPDATE exports SET document_ids='[\"doc-a\"]' WHERE id='e'").run();
  db.prepare("UPDATE documents SET kind='receipt',data=? WHERE id='doc-a'").run(JSON.stringify({...d,sagaReceipt:{version:1,buyer_cui:c.cui,classification}}));
  files.set('w/exports/e',generated);
  const r=await call('/e');assert.equal(r.source_state,'observed');assert.equal(r.can_review,true);assert.equal(r.manifest.invoices[0].current_state,'selected_fields_match');
  const saved=await call('/e',resultBody(r,{results:[{document_id:'doc-a',state:'matched',reference:'Synthetic external result',note:''}]}),undefined,201);assert.equal(saved.version_no,1);
  const after=await call('/e');assert.equal(after.review_state,'current');
 }finally{db.close()}
});
