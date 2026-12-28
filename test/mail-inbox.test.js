import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {handleMailInbox,mailAttachmentMime} from '../src/mail-inbox.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const sha=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof x==='string'?new TextEncoder().encode(x):x)),v=>v.toString(16).padStart(2,'0')).join('');
const err=(status,message)=>Object.assign(new Error(message),{status});
test('supported MIME requires exact attachment extension and magic',()=>{
 const pdf=new TextEncoder().encode('%PDF-1.4 Synthetic');
 assert.equal(mailAttachmentMime(pdf,'invoice.pdf'),'application/pdf');assert.equal(mailAttachmentMime(pdf,'invoice.jpg'),null);assert.equal(mailAttachmentMime(pdf,'../invoice.pdf'),null);assert.equal(mailAttachmentMime(pdf,'invoice.pdf.exe'),null);assert.equal(mailAttachmentMime(pdf,'fake.png'),null);
});
test('owner EML declaration, isolated provenance and no duplicate mutation',async()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE users(id TEXT,workspace_id TEXT,role TEXT);CREATE TABLE sessions(hash TEXT,user_id TEXT,expires INTEGER);CREATE TABLE team_members(user_id TEXT);CREATE TABLE clients(id TEXT,workspace_id TEXT,cui TEXT);CREATE TABLE documents(id TEXT PRIMARY KEY,workspace_id TEXT,client_id TEXT,sha256 TEXT,uploader TEXT,intake_period TEXT,kind TEXT,status TEXT);`);
 db.exec(readFileSync(new URL('../migrations/0073_mail_intake.sql',import.meta.url),'utf8'));
 const ws=id(1),owner=id(2),client=id(3),other=id(4),foreign=id(5),tok='a'.repeat(64),sh=await sha(tok),period='2026-12';
 const run=(q,...a)=>db.prepare(q).run(...a),first=(q,...a)=>db.prepare(q).get(...a),all=(q,...a)=>db.prepare(q).all(...a);
 run('INSERT INTO users VALUES(?,?,?)',owner,ws,'accountant');run('INSERT INTO sessions VALUES(?,?,4102444800)',sh,owner);
 run('INSERT INTO clients VALUES(?,?,?)',client,ws,'87654321');run('INSERT INTO clients VALUES(?,?,?)',other,ws,'99999999');run('INSERT INTO clients VALUES(?,?,?)',foreign,id(6),'87654321');
 let calls=0,kill=false;const h={err,ok:(v,m)=>{if(!v)throw err(400,m)},accountant:u=>{if(u.role!=='accountant')throw err(403,'owner')},tokenFrom:()=>tok,sha,limit:async()=>{},uuid:()=>crypto.randomUUID(),json:(v,status=200)=>Response.json(v,{status}),
 first:async(e,q,...a)=>first(q,...a)??null,all:async(e,q,...a)=>all(q,...a),checkClient:async(e,u,c)=>{const r=first('SELECT * FROM clients WHERE id=? AND workspace_id=?',c,u.workspace_id);if(!r)throw err(404,'missing');return r},
 fileMailDocument:async(e,u,c,v)=>{
  calls++;if(kill)run('DELETE FROM sessions WHERE user_id=?',owner);
  const guard=await v.guard();if(!first('SELECT 1 AS ok WHERE '+guard.sql,...guard.args))throw err(403,'session');
  assert.equal(v.sourceProvenance.attachment_sha256,await sha(v.bytes));
  const d=first('SELECT id,intake_period FROM documents WHERE workspace_id=? AND client_id=? AND sha256=?',ws,c.id,v.sourceProvenance.attachment_sha256);if(d)return {id:d.id,duplicate:true};
  const doc=crypto.randomUUID(),p=v.sourceProvenance;
  db.exec('BEGIN');try{run('INSERT INTO documents VALUES(?,?,?,?,?,?,?,?)',doc,ws,c.id,p.attachment_sha256,owner,v.intakePeriod,v.kind,'review');run('INSERT INTO mail_intake_provenance(id,workspace_id,client_id,document_id,source_type,verification,source_sha256,message_sha256,attachment_sha256,source_name_hash,part_index,part_mime,part_encoding,filed_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',p.id,ws,c.id,doc,p.source_type,p.verification,p.source_sha256,p.message_sha256,p.attachment_sha256,p.source_name_hash,p.part_index,p.part_mime,p.part_encoding,owner);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}
  return {id:doc,duplicate:false};
 }};
 const env={},u={id:owner,role:'accountant',workspace_id:ws,access_mode:'pilot'},pdf=new TextEncoder().encode('%PDF-1.4 synthetic');
 async function form(over={},bytes=pdf,name='synthetic.pdf',mime='application/pdf'){
  const f=new FormData();f.append('attachment',new File([bytes],name,{type:mime}));
  for(const [k,v] of Object.entries({client_id:client,kind:'other',period,confirm:'on',source_sha256:'b'.repeat(64),attachment_sha256:await sha(bytes),part_index:'1',part_mime:mime,part_encoding:'decoded_local',...over}))f.append(k,v);
  return f;
 }
 async function call(path,body,status=200,user=u){
  try{const r=await handleMailInbox(new Request('https://example.invalid/api/mail-inbox'+path,{method:body?'POST':'GET',headers:body&&!(body instanceof FormData)?{'Content-Type':'application/json'}:undefined,body:body instanceof FormData?body:body?JSON.stringify(body):undefined}),env,user,h);assert.equal(r.status,status);return await r.json()}catch(e){if(!e.status)throw e;assert.equal(e.status,status,e.message)}
 }
 await call('/file-eml',await form(),403,{...u,role:'client'});
 await call('/file-eml',await form({client_id:foreign}),404);
 await call('/file-eml',await form({attachment_sha256:'f'.repeat(64)}),400);
 await call('/file-eml',await form({part_encoding:'base64'}),400);
 const dupForm=await form();dupForm.append('confirm','on');await call('/file-eml',dupForm,400);
 await call('/file-eml',await form({},pdf,'synthetic.png','image/png'),400);
 assert.equal(calls,0);
 const created=await call('/file-eml',await form(),201);assert.equal(created.duplicate,false);
 const duplicate=await call('/file-eml',await form({period:'2027-01'}),200);assert.equal(duplicate.id,created.id);assert.equal(duplicate.duplicate,true);
 assert.equal(first('SELECT intake_period FROM documents WHERE id=?',created.id).intake_period,period);
 const evidence=await call('?client='+client);assert.equal(evidence.rows.length,1);assert.equal(evidence.rows[0].verification,'declared');assert.equal(evidence.rows[0].attachment_sha256,await sha(pdf));assert.equal(evidence.rows[0].source_sha256,'b'.repeat(64));assert.ok(!JSON.stringify(evidence).includes('synthetic.pdf'));
 assert.equal((await call('?client='+other)).rows.length,0);
 assert.throws(()=>run('UPDATE mail_intake_provenance SET client_id=? WHERE document_id=?',other,created.id),/immutable/);
 assert.throws(()=>run('DELETE FROM documents WHERE id=?',created.id),/immutable/);
 const xml=new Uint8Array(readFileSync(new URL('./sample-invoice.xml',import.meta.url)));
 await call('/file-eml',await form({client_id:other,kind:'other'},xml,'synthetic.xml','application/xml'),400);
 const ubl=await call('/file-eml',await form({},xml,'synthetic.xml','application/xml'),201);assert.equal(ubl.duplicate,false);
 await call('/file-graph',{client_id:client,kind:'other',period,confirm:true,message_id:'message',attachment_id:'attachment',connection_revision:id(9)},403);
 kill=true;await call('/file-eml',await form({},new TextEncoder().encode('%PDF-1.4 different')),403);assert.equal(first('SELECT count(*) n FROM mail_intake_provenance').n,2);
 await call('?client='+client,null,403);db.close();
});
