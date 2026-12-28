import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {accountingDay} from '../src/workflow.js';
import {advanceMinor} from '../src/advance-settlement.js';
import {advanceSettlementCSV} from '../src/advance-settlement-ui.js';

test('advance money exact minor units and CSV protects private source labels',()=>{
 assert.equal(advanceMinor('000012,34'),1234);assert.equal(advanceMinor('0.01'),1);assert.equal(advanceMinor('9999999999.99'),999999999999);
 for(const bad of [1,'0','-1','1e3','1.001','1,000.0','1\n','10000000000'])assert.throws(()=>advanceMinor(bad));
 const csv=advanceSettlementCSV({advance:{client_name:'=formula',reference:'@ref',holder:'"Test"',currency:'RON',amount_minor:100,expense_minor:10,return_minor:0,remaining_minor:90},entries:[{kind:'expense',reference:'+formula',date:'2025-01-01',amount_minor:-10}]});
 assert(csv.includes("'=formula"));assert(csv.includes("'@ref"));assert(csv.includes("'+formula"));assert(csv.includes('"-10"'));
});
test('native D1 private advances exact declarations, scope, CAS, reversal and zero accounting side effects',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'advance-synthetic'},host:'127.0.0.1',port:0}));
 try{
 const db=await mf.getD1Database('DB'),env={DB:db},origin='https://example.invalid';
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
 for(const w of ['w','other'])await db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').bind(w,w).run();
 for(const [id,w,cui] of [['c1','w','12345678'],['c2','w','23456789'],['c3','other','12345678']])await db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(id,w,'Synthetic '+id,cui).run();
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w','c1','client','b'],['staff','w',null,'client','c'],['foreign','other',null,'accountant','d']]){
  await db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').bind(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused').run();
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');await db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').bind(hash,id,Math.floor(Date.now()/1000)+3600).run();
 }
 await db.batch([db.prepare("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')"),db.prepare("INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','c1')")]);
 let n=0;const call=async(path,method='GET',data=null,status=200,who='a')=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++n),...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  if(status!==null)assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return {status:r.status,...await r.json()};
 };
 const base='/advance-settlement',query=base+'?client=c1',today=accountingDay(),tomorrow=new Date(Date.parse(today+'T00:00:00Z')+86400000).toISOString().slice(0,10);
 const official=['documents','exports','journal_drafts','invoice_tracking','invoice_tracking_payments','bank_allocations','stock_moves'];
 const counts=async()=>Object.fromEntries(await Promise.all(official.map(async t=>[t,(await db.prepare('SELECT count(*) n FROM '+t).first()).n])));
 const before=await counts(),create={client:'c1',holder:'Private holder code',reference:'A-01',issued_on:'2025-01-01',amount:'100,01',currency:'RON',confirm:true};
 for(const bad of [{amount:'0'},{amount:100},{amount:'1e3'},{issued_on:'2025-02-30'},{issued_on:tomorrow},{holder:'x\x00'},{holder:'1234567890123'},{holder:'RO49 AAAA 1B31 0075 9384 0000'},{currency:'JPY'},{confirm:false},{cnp:'not-allowed'},{iban:'not-allowed'}])await call(base,'POST',{...create,...bad},400);
 await call(base,'POST',{...create,client:'c3'},404);await call(base,'POST',create,403,'b');await call(base,'POST',create,403,'c');
 const a=(await call(base,'POST',create,201)).advance,path=base+'/'+a.id;
 assert.equal(a.amount_minor,10001);assert.equal(a.amount_text,'100,01');assert.equal(a.state,'open');assert.equal(a.revision,'');
 await call(base,'POST',{...create,reference:' a-01 '},409);
 const b=(await call(base,'POST',{...create,reference:'A-02'},201)).advance,bpath=base+'/'+b.id;
 await call(query,'GET',null,403,'b');await call(query,'GET',null,403,'c');await call(query,'GET',null,401,'');await call(query,'GET',null,404,'d');
 await call(path,'GET',null,404,'d');
 const expense={revision:'',kind:'expense',reference:'Proof 001',date:'2025-01-02',amount:'60,01',confirm:true};
 for(const bad of [{kind:'payment'},{date:'2024-12-31'},{date:tomorrow},{amount:'1.001'},{amount:1},{currency:'EUR'},{reference:'\n'},{confirm:false}])await call(path+'/entries','POST',{...expense,...bad},400);
 await call(path+'/entries','POST',{...expense,amount:'100,02'},409);
 const x=await call(path+'/entries','POST',expense,201);assert.equal(x.advance.remaining_minor,4000);assert.equal(x.advance.expense_minor,6001);
 await call(path+'/entries','POST',expense,409);await call(bpath+'/entries','POST',{...expense,reference:' proof 001 '},409);
 const entry={revision:x.advance.revision,kind:'return',reference:'Return 01',date:today,amount:'40',confirm:true};
 const attempts=await Promise.all([call(path+'/entries','POST',entry,null),call(path+'/entries','POST',entry,null)]);
 assert.deepEqual(attempts.map(v=>v.status).sort(),[201,409]);const settled=attempts.find(v=>v.status===201);
 assert.equal(settled.advance.state,'covered');assert.equal(settled.advance.return_minor,4000);assert.equal(settled.advance.remaining_minor,0);
 assert.equal((await call(query+'&state=covered')).advances[0].id,a.id);
 await call(path+'/entries','POST',{...entry,revision:settled.advance.revision,reference:'Return 02',amount:'0.01'},409);
 const reversal={revision:settled.advance.revision,entry_id:x.entries[0].id,reason:'PRIVATE correction',confirm:true};
 await call(bpath+'/reverse','POST',{...reversal,revision:b.revision},409);
 const reversed=await call(path+'/reverse','POST',reversal,201);
 assert.equal(reversed.advance.expense_minor,0);assert.equal(reversed.advance.return_minor,4000);assert.equal(reversed.advance.remaining_minor,6001);assert.equal(reversed.advance.state,'open');
 assert.equal(reversed.entries[0].amount_minor,-6001);assert.equal(reversed.entries[0].amount_text,'60,01');assert.equal(reversed.entries[0].reversal_of,x.entries[0].id);assert.equal(reversed.entries.find(e=>e.id===x.entries[0].id).reversed,1);
 await call(path+'/reverse','POST',{...reversal,revision:reversed.advance.revision},409);
 await call(path+'/reverse','POST',{...reversal,revision:reversed.advance.revision,entry_id:reversed.entries[0].id},409);
 await call(bpath+'/entries','POST',expense,201); // exact reversal frees source reference
 assert.equal((await call(query+'&state=open')).advances.length,2);
 await assert.rejects(db.prepare('UPDATE advance_settlements SET amount_minor=1 WHERE id=?').bind(a.id).run(),/advance_settlement_immutable/);
 await assert.rejects(db.prepare('UPDATE advance_settlement_entries SET amount_minor=1 WHERE id=?').bind(x.entries[0].id).run(),/advance_settlement_immutable/);
 await assert.rejects(db.prepare('DELETE FROM advance_settlement_entries WHERE id=?').bind(x.entries[0].id).run(),/advance_settlement_immutable/);
 const audit=(await db.prepare("SELECT action,detail FROM audit WHERE action LIKE 'advance_settlement.%'").all()).results;
 assert.equal(audit.length,6);assert(audit.every(v=>v.detail===''));
 assert.deepEqual(await counts(),before);
 }finally{await mf.dispose()}
});
