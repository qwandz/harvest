import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {SORTED_SAMPLE} from '../src/sorted-bridge.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('pairing code one use, scoped machine access, sample receipt and revoke without touching stock',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const origin='https://example.invalid',env={DB:adapter(db)};
 try{
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w,cui] of [['c1','w','12345678'],['c2','w','23456789'],['c3','other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic '+id,cui);
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w','c1','client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 db.exec("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic'); INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','c1')");
 const base='/sorted-cabinet',query=base+'?client=c1';
 const call=async(path,method='GET',data=null,status=200,who='a',orig=origin)=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:orig,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
 };
 const issue={client:'c1',confirm:true};
 await call(base+'/issue','POST',issue,403,'b');await call(base+'/issue','POST',{...issue,client:'c3'},404);
 const pair=(await call(base+'/issue','POST',issue,201)).code;
 const machine=async(action,token,b={},status=200,headers={})=>{const r=await worker.fetch(new Request(origin+'/api/sorted-bridge/v1/'+action,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,...headers},body:JSON.stringify(b)}),env);assert.equal(r.status,status,action+' '+await r.clone().text());return r.json()};
 const verified=await machine('inspect',pair);assert.equal(verified.company.id,'c1');assert.equal(verified.country,'RO');assert.equal(verified.real_enabled,false);
 await machine('inspect',pair,{},403,{Origin:origin});await machine('inspect',pair,{},403,{Cookie:'x=y'});
 const token='hc_link_'+'e'.repeat(64);
 await machine('claim',pair,{connection_id:'incorrect',token,confirm:true},400);
 await machine('claim',pair,{connection_id:verified.connection_id,token,confirm:true},201);
 await machine('inspect',pair,{},401);await machine('status',token);
 await call(base+'/issue','POST',issue,409);
 const sample={mode:'sample',captured_at:new Date().toISOString(),rows:SORTED_SAMPLE,confirm:true};
 await machine('snapshot',token,{...sample,rows:[{sku:'private',name:'Do not send',on_hand:2}]},400);
 await machine('snapshot',token,{...sample,mode:'stock'},403);const received=await machine('snapshot',token,sample,201);assert.equal((await machine('snapshot',token,sample)).id,received.id);
 const listing=await call(query);assert.equal(listing.snapshots.length,1);assert.deepEqual(listing.snapshots[0].rows,SORTED_SAMPLE);assert.equal((await call(base+'?client=c2')).snapshots.length,0);
 await call(query,'GET',null,403,'b');await call(query,'GET',null,404,'d');
 assert.equal(db.prepare('SELECT count(*) n FROM stock_moves').get().n,0);
 assert.equal(db.prepare('SELECT count(*) n FROM documents').get().n,0);
 const row=db.prepare('SELECT * FROM sorted_bridge_links').get();assert.equal(row.code_hash,null);assert.notEqual(row.token_hash,token);
 // Revocation remains available even when the public pilot action quota is exhausted.
 db.prepare("UPDATE workspaces SET access_mode='pilot' WHERE id='w'").run();
 db.prepare("INSERT INTO pilot_usage(workspace_id,action_count) VALUES('w',3000)").run();
 env.HARVEST_SORTED_REAL_SYNC_ENABLED='true';
 assert.equal((await machine('status',token)).real_enabled,false);
 await machine('snapshot',token,{...sample,mode:'stock'},403);
 await call(base+'/revoke','POST',issue);await machine('status',token,{},401);
 db.prepare("UPDATE workspaces SET access_mode='private' WHERE id='w'").run();
 delete env.HARVEST_SORTED_REAL_SYNC_ENABLED;
 assert.equal((await call(query)).snapshots.length,1);
 const pair2=(await call(base+'/issue','POST',issue,201)).code;
 const v2=await machine('inspect',pair2);await machine('claim',pair2,{connection_id:v2.connection_id,token,confirm:true},201);
 await machine('disconnect',token,{confirm:true});await machine('status',token,{},401);
 }finally{db.close()}
});
