import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {requestAllowance,REQUEST_LIMITS,readBoundedBytes,readBoundedJSON,readDocumentUpload} from '../src/request-limits.js';
const err=(status,message)=>Object.assign(Error(message),{status});
const origin='https://example.invalid';
function streamRequest(path,parts,contentType='application/json',extra={},cancel=()=>{}){
 let i=0;return new Request(origin+path,{method:'POST',duplex:'half',headers:{Origin:origin,'Content-Type':contentType,...extra},body:new ReadableStream({pull(c){if(i===parts.length){c.close();return}const p=parts[i++];c.enqueue(typeof p==='string'?new TextEncoder().encode(p):p)},cancel})});
}
test('actual received bytes capped, missing or misleading length cannot bypass bound; malformed JSON fails closed',async()=>{
 assert.deepEqual(await readBoundedJSON(streamRequest('/test',['{"a":','1}']),err,7),{a:1});
 let cancelled=false;
 await assert.rejects(()=>readBoundedBytes(streamRequest('/test',[new Uint8Array(8),new Uint8Array(8),new Uint8Array(8)],'application/json',{'Content-Length':'1'},()=>{cancelled=true}),10,err),e=>e.status===413);
 assert(cancelled);
 await assert.rejects(()=>readBoundedJSON(streamRequest('/test',['[1]']),err,10),e=>e.status===400);
 await assert.rejects(()=>readBoundedJSON(streamRequest('/test',[new Uint8Array([255,0,1])]),err,10),e=>e.status===400);
 await assert.rejects(()=>readBoundedJSON(streamRequest('/test',['{}'],'text/plain'),err,10),e=>e.status===415);
 await assert.rejects(()=>readBoundedJSON(streamRequest('/test',['{}'],'application/json',{'Content-Length':'11'}),err,10),e=>e.status===413);
});
test('multipart accepts one file and known fields; repeated or oversized data fails before document processing',async()=>{
 const make=()=>{const f=new FormData();f.append('kind','other');f.append('file',new File(['%PDF-1.4 synthetic'],'demo.pdf',{type:'application/pdf'}));return f};
 const request=f=>new Request(origin+'/test',{method:'POST',body:f});
 assert.equal((await readDocumentUpload(request(make()),err)).get('file').name,'demo.pdf');
 const duplicate=make();duplicate.append('file',new File(['%PDF-2'],'extra.pdf'));await assert.rejects(()=>readDocumentUpload(request(duplicate),err),e=>e.status===400);
 const unknown=make();unknown.append('unknown','text');await assert.rejects(()=>readDocumentUpload(request(unknown),err),e=>e.status===400);
 const ocr=make();ocr.append('raw_text','x'.repeat(REQUEST_LIMITS.rawText+1));await assert.rejects(()=>readDocumentUpload(request(ocr),err),e=>e.status===413);
 const big=new FormData();big.append('kind','other');big.append('file',new File([new Uint8Array(REQUEST_LIMITS.file+1)],'large.pdf'));await assert.rejects(()=>readDocumentUpload(request(big),err),e=>e.status===413);
});
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{for(const s of statements)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('worker rejects chunked oversized auth, workflow JSON and upload before writes to documents or R2',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 let writes=0;
 const env={DB:adapter(db),FILES:{async put(){writes++},async delete(){},async get(){return null}}};
 try{
 db.exec("INSERT INTO workspaces(id,name) VALUES('w','Synthetic'); INSERT INTO clients(id,workspace_id,name,cui) VALUES('c','w','Synthetic client','12345678'); INSERT INTO users(id,workspace_id,email,name,username,role,password_hash) VALUES('u','w','test@example.invalid','Test user','synthetic','accountant','unused')");
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('a'.repeat(64)))).toString('hex');
 db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,'u',Math.floor(Date.now()/1000)+3600);
 const cookie={Cookie:'harvest_session='+'a'.repeat(64)},call=async(req,status)=>{const r=await worker.fetch(req,env);assert.equal(r.status,status,status===r.status?'':await r.clone().text());return r};
 await call(streamRequest('/api/login',['{"username":"','x'.repeat(REQUEST_LIMITS.auth),'"}'],'application/json',{'Content-Length':'1'}),413);
 await call(streamRequest('/api/tasks',['{"title":"','x'.repeat(REQUEST_LIMITS.json),'"}'],'application/json',cookie),413);
 await call(streamRequest('/api/tasks',['{"broken":'],'application/json',cookie),400);
 await call(streamRequest('/api/documents',[new Uint8Array(REQUEST_LIMITS.documentUpload),new Uint8Array(1)],'multipart/form-data; boundary=synthetic',cookie),413);
 assert.equal(db.prepare('SELECT count(*) n FROM documents').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM workflow_tasks').get().n,0);assert.equal(db.prepare('SELECT count(*) n FROM sessions').get().n,1);assert.equal(writes,0);
 const f=new FormData();f.append('kind','other');f.append('client_id','c');f.append('file',new File(['%PDF-1.4 synthetic'],'demo.pdf',{type:'application/pdf'}));
 await call(new Request(origin+'/api/documents',{method:'POST',headers:{Origin:origin,...cookie},body:f}),201);assert.equal(writes,1);
 }finally{db.close()}
});

test('everyday work has room for a whole cabinet; sign-in, codes and external calls stay strict',()=>{
 for(const x of ['cashbook-w','bank-allocation-w','declarations-w','hub-message','hub-read'])assert.equal(requestAllowance(x),600,x);
 for(const x of ['login','setup','invite','mfa-login-u','change-password-u','team-invite-w','anaf-connect','anaf-pdf-run','companylookup','external-connector','unknown'])assert.equal(requestAllowance(x),30,x);
});
