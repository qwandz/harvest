import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handleNativeLedger} from '../src/native-ledger-api.js';

test('native D1 event ledger scope, owner consent, append CAS, close/reverse and immutability',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'native-ledger-test'},host:'127.0.0.1',port:0}));
 try{
 const db=await mf.getD1Database('DB'),env={DB:db};
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
 const id=()=>crypto.randomUUID(),a=id(),b=id(),foreign=id();
 for(const w of ['w','other'])await db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').bind(w,w).run();
 for(const [cid,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(cid,w,'Sintetic',cui).run();
 const people={};
 const sha=async v=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(v))).toString('hex');
 for(const [name,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w',a,'client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  await db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').bind(name,w,client,name+'@example.invalid',name,name+'-test',role,'unused').run();
  people[char]={id:name,workspace_id:w,role,client_id:client};
  await db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').bind(await sha(char),name,Math.floor(Date.now()/1000)+3600).run();
 }
 await db.prepare("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')").run();
 const accounts=[];
 for(const [cid,w,actor,code] of [[a,'w','owner','A'],[a,'w','owner','B'],[b,'w','owner','X'],[foreign,'other','foreign','Y']]){
  const acct={id:id(),revision:id(),code,name:'Cont fictiv '+code};
  await db.prepare('INSERT INTO work_accounts(id,workspace_id,client_id,created_by,name,code,revision) VALUES(?,?,?,?,?,?,?)').bind(acct.id,w,cid,actor,acct.name,code,acct.revision).run();
  if(cid===a)accounts.push(acct);
 }
 const err=(status,message)=>Object.assign(Error(message),{status});
 const h={uuid:id,sha,tokenFrom:req=>req.headers.get('x-test-session'),err,accountant:u=>{if(u.role!=='accountant')throw err(403,'owner')},
  checkClient:async(env,u,client)=>{const row=await db.prepare('SELECT * FROM clients WHERE id=? AND workspace_id=?').bind(client,u.workspace_id).first();if(!row)throw err(404,'client');return row},
  first:async(env,q,...args)=>db.prepare(q).bind(...args).first(),
  sql:(env,q,...args)=>db.prepare(q).bind(...args),limit:async()=>{},ok:(v,msg)=>{if(!v)throw err(400,msg)},
  json:(x,status=200)=>new Response(JSON.stringify(x),{status})};
 const call=async(path='',body=null,expected=200,who='a')=>{
  let output,status;
  const req=new Request('https://example.invalid/api/native-ledger'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json','x-test-session':who},body:body?JSON.stringify(body):undefined});
  try{const response=await handleNativeLedger(req,env,people[who],h);status=response.status;output=await response.json()}
  catch(e){if(!e.status)throw e;status=e.status;output={message:e.message};}
  if(expected!==null)assert.equal(status,expected,JSON.stringify(output));return {...output,status};
 };
 await call('?client='+a,null,401,'');await call('?client='+a,null,403,'b');await call('?client='+a,null,403,'c');await call('?client='+a,null,404,'d');
 const initial=await call('?client='+a);assert.equal(initial.ledger,null);assert.equal(initial.accounts.length,2);assert.equal(initial.statutory,false);
 const opening=accounts.map((x,i)=>({account_id:x.id,account_revision:x.revision,debit_bani:i===0?1000:0,credit_bani:i===1?1000:0}));
 const create={client:a,start_month:'2026-01',opening,pilot_confirmed:true};
 await call('',{...create,pilot_confirmed:false},400);
 const created=await call('',create,201);assert.equal(created.ledger.event_count,0);assert.equal(created.projection.coverage.statement_complete,false);
 await call('',create,409);
 const lines=[{account_id:accounts[0].id,account_revision:accounts[0].revision,side:'debit',amount_bani:31},{account_id:accounts[1].id,account_revision:accounts[1].revision,side:'credit',amount_bani:31}];
 const post={client:a,revision:created.ledger.revision,pilot_confirmed:true,event:{id:'p1',type:'post',date:'2026-01-10',description:'Fictiv',source_ref:'fic1',lines}};
 const race=await Promise.all([call('/append',post,null),call('/append',{...post,event:{...post.event,id:'p2',source_ref:'fic2'}},null)]);
 assert.deepEqual(race.map(v=>v.status).sort(),[201,409]);
 const saved=race.find(v=>v.status===201),posting=saved.projection.journal[0];
 assert.equal(saved.projection.totals.closing.debit_bani,1031);await call('/append',post,409);
 const closed=await call('/append',{client:a,revision:saved.ledger.revision,pilot_confirmed:true,event:{id:'c1',type:'close',month:'2026-01',review_note:'Închidere fictivă'}},201);
 assert.equal(closed.projection.month,'2026-02');assert.equal((await call('?client='+a+'&month=2026-01')).projection.period_state,'closed_internal');
 const fixed=await call('/append',{client:a,revision:closed.ledger.revision,pilot_confirmed:true,event:{id:'r1',type:'reverse',date:'2026-02-01',target_id:posting.id,reason:'Corecție fictivă'}},201);
 assert.equal(fixed.projection.totals.closing.debit_bani,1000);assert.equal(fixed.ledger.event_count,3);
 assert.equal((await call('?client='+b)).ledger,null);
 for(const q of ['UPDATE native_ledgers SET config=config','DELETE FROM native_ledgers','UPDATE native_ledger_events SET event_json=event_json','DELETE FROM native_ledger_events'])await assert.rejects(db.prepare(q).run(),/native_ledger_immutable/);
 assert.equal((await db.prepare('SELECT count(*) n FROM native_ledger_events').first()).n,3);
 assert.equal((await db.prepare("SELECT count(*) n FROM audit WHERE action LIKE 'native_ledger.%'").first()).n,4);
 // The session is revoked after the API has read and validated the event
 // (just before D1's atomic append), not merely before the request.
 const normal=env.DB;env.DB={batch:async statements=>{await db.prepare('DELETE FROM sessions WHERE user_id=?').bind('owner').run();return normal.batch(statements)}};
 await call('/append',{client:a,revision:fixed.ledger.revision,pilot_confirmed:true,event:{id:'c2',type:'close',month:'2026-02',review_note:'Revocare'}},409);
 env.DB=normal;assert.equal((await db.prepare('SELECT count(*) n FROM native_ledger_events').first()).n,3);
 assert.equal((await db.prepare("SELECT count(*) n FROM audit WHERE action LIKE 'native_ledger.%'").first()).n,4);
 await call('?client='+a,null,403);
 }finally{await mf.dispose();}
});
