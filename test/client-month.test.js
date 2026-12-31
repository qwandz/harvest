import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handleClientChecklist} from '../src/client-checklist.js';
test('portal filtered pages match monthly counters and hide foreign documents',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(s=>s.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
 db.exec("INSERT INTO workspaces(id,name) VALUES('w','Demo');INSERT INTO clients(id,workspace_id,name,cui) VALUES('a','w','First','123'),('b','w','Second','456');INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES('u','w','a','u@example.invalid','Demo','userdemo','client','x')");
 const insert=db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,intake_period) VALUES(?,'w',?,'u','upload','other','act','application/pdf',?,?,?,'2026-12')");
 for(let i=0;i<204;i++)insert.run('d'+i,i===203?'b':'a','key'+i,'hash'+i,i===202?'rejected':i===201?'approved':'review');
 const h={err:(_,msg)=>Error(msg),ok:(x,msg)=>{if(!x)throw Error(msg)},json:x=>x,checkClient:()=>({id:'a'}),first:(_,sql,...params)=>db.prepare(sql).get(...params),all:async(_,sql,...params)=>db.prepare(sql).all(...params)};
 const read=q=>handleClientChecklist(new Request('https://example.invalid/api/client/checklist?period=2026-12&'+q),{},{role:'client',workspace_id:'w',client_id:'a'},h);
 const one=await read('evidence=received'),two=await read('evidence=received&page=1');
 assert.equal(one.packet.total,203);assert.equal(one.packet.received,201);
 assert.equal(one.documents.length,200);assert.equal(two.documents.length,1);
 assert.equal(new Set([...one.documents,...two.documents].map(x=>x.id)).size,201);
 assert.deepEqual((await read('evidence=attention')).documents.map(x=>x.id),['d202']);
 assert.deepEqual((await read('evidence=verified')).documents.map(x=>x.id),['d201']);
 await assert.rejects(read('page=-1'));await assert.rejects(read('client=b'));
 }finally{db.close()}
});
