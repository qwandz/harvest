import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {archiveMatch} from '../src/archive.js';
import worker from '../src/worker.js';
function adapter(db){return{prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}}}}
test('archive migration backfills old data, syncs updates/deletes and literals do not inject FTS operations',()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')&&!n.startsWith('0011')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 db.exec("INSERT INTO workspaces(id,name) VALUES('w','W'); INSERT INTO clients(id,workspace_id,name,cui) VALUES('c','w','C','12345'); INSERT INTO users(id,workspace_id,email,name,role,password_hash) VALUES('u','w','test@example.invalid','Test','accountant','unused'); INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,raw_text) VALUES('d','w','c','u','upload','invoice','factura.pdf','application/pdf','obj','a','Încărcare combustibil')");
 db.exec(readFileSync(new URL('../migrations/0011_document_archive.sql',import.meta.url),'utf8'));
 const search=q=>db.prepare('SELECT rowid FROM document_archive_fts WHERE document_archive_fts MATCH ?').all(archiveMatch(q,'w'));
 assert.equal(search('incarcare comb').length,1);assert.equal(search('x OR combustibil').length,0);assert.throws(()=>archiveMatch('*','w'));
 db.exec("UPDATE documents SET raw_text='Servicii consultanță' WHERE id='d'");assert.equal(search('combustibil').length,0);assert.equal(search('consultanta').length,1);
 db.exec("DELETE FROM documents WHERE id='d'");assert.equal(search('consultanta').length,0);db.close();
});
test('archive queries all pages beyond 300, exact client and tenant scope, no raw OCR export',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 for(const w of ['w','o'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w] of [['c1','w'],['c2','w'],['c3','o']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,id,id.slice(1)+'12345');
 for(const [id,w,client,role,char] of [['a','w',null,'accountant','a'],['b','w','c1','client','b'],['c','o',null,'accountant','c']]){
 db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash,username) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,role,'unused',id+'test');const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 const ins=db.prepare('INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,raw_text,data,created_at,intake_period) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)');
 for(let i=0;i<320;i++){ins.run('d'+i,'w','c1','a','upload','invoice','new.pdf','application/pdf','obj'+i,'hash'+i,'consultanta',JSON.stringify({number:'F'+i,total:100,currency:'EUR'}),'2026-12-26 12:00:00','2026-12')}
 ins.run('old','w','c1','a','upload','invoice','old.pdf','application/pdf','objold','hashold','Combustibil secret contabil','{"number":"OLD","total":23,"currency":"RON"}','2026-01-01 12:00:00','2026-01');
 ins.run('own-c2','w','c2','a','upload','invoice','otherclient.pdf','application/pdf','objc2','hashc2','combustibil','{}','2026-10-01 12:00:00','2026-10');
 ins.run('other','o','c3','c','upload','invoice','secret.pdf','application/pdf','objother','hashother','combustibil','{}','2026-11-01 12:00:00','2026-11');
 const call=async(q,char='a',status=200)=>{const r=await worker.fetch(new Request('https://example.test/api/archive?'+new URLSearchParams(q),{headers:char?{Cookie:'harvest_session='+char.repeat(64)}:{}}),{DB:adapter(db)});assert.equal(r.status,status,await r.clone().text());return r.json()};
 let r=await call({q:'combustibil'});assert.deepEqual(r.documents.map(x=>x.id),['own-c2','old']);assert(!JSON.stringify(r).includes('secret contabil'));assert(!JSON.stringify(r).includes('objold'));
 assert.deepEqual((await call({q:'combustibil',client:'c1',period:'2026-01'})).documents.map(x=>x.id),['old']);
 await call({client:'c3'},'a',404);await call({},'b',403);await call({},'',401);await call({q:'*'},'a',400);
 let ids=[],cursor={};do{r=await call({client:'c1',...cursor});ids.push(...r.documents.map(d=>d.id));cursor=r.next}while(cursor);
 assert.equal(ids.length,321);assert.equal(new Set(ids).size,321);assert.equal(ids.at(-1),'old');db.close();
});
