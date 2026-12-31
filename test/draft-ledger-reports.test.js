import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {projectDraftLedger,DRAFT_LEDGER_LIMITS} from '../src/draft-ledger-reports.js';
import {draftActivityCSV,draftBalanceCSV} from '../src/draft-ledger-reports-ui.js';

const id=()=>crypto.randomUUID();
const a=id(),b=id(),rev=id();
const line=(account_id,code,name,side,amount)=>({account_id,account_revision:rev,code,name,side,amount});
const draft=(date,lines,extra={})=>({id:id(),entry_date:date,description:'Synthetic',revision:id(),shape_ok:1,archived_at:null,lines:JSON.stringify(lines),...extra});
test('draft source validation fails closed; exact saved snapshots, no partial aggregates or opening balance',()=>{
 const valid=draft('2026-01-03',[line(a,'401','Old','debit',101),line(b,'512','Bank','credit',101)]);
 const rename=draft('2026-01-04',[line(a,'401A','New','debit',2),line(b,'512','Bank','credit',2)]);
 let r=projectDraftLedger([valid,rename,draft('2026-01-05',[line(a,'401A','New','debit',4),line(b,'512','Bank','credit',4)],{archived_at:'2026'})],[a,b],'2026-01');
 assert.equal(r.totals.debit,103);assert.equal(r.totals.credit,103);assert.equal(r.accounts.length,3);assert.deepEqual(r.accounts.filter(x=>x.account_id===a).map(x=>[x.code,x.name,x.debit]),[['401','Old',101],['401A','New',2]]);
 const oldKey=r.accounts.find(x=>x.code==='401').key;r=projectDraftLedger([valid,rename],[a,b],'2026-01',oldKey);assert.equal(r.activity[0].cumulative_movement,101);assert.equal(r.activity[0].opposite_accounts[0].account_id,b);
 for(const [bad,reason] of [
  [draft('2026-02-30',[line(a,'401','Old','debit',1),line(b,'512','Bank','credit',1)]),'invalid_date'],
  [draft('2026-01-05',[line(a,'401','Old','debit',1),line(b,'512','Bank','credit',2)]),'unbalanced'],
  [draft('2026-01-05',[line(a,'401','Old','debit',1),line(id(),'512','Other tenant','credit',1)]),'invalid_account'],
  [draft('2026-01-05',[],{lines:'{malformed',shape_ok:0}),'invalid_lines'],
  [draft('2026-01-05',[line(a,'401','Old','debit',1),line(b,'512','Bank','credit',1)],{shape_ok:0}),'invalid_lines'],
  [draft('2026-01-05',[line(a,'401','Old','debit',1.5),line(b,'512','Bank','credit',1.5)]),'invalid_lines']
 ]){const withheld=projectDraftLedger([valid,bad],[a,b],'2026-01',oldKey);assert.equal(withheld.withheld,true);assert.equal(withheld.totals,null);assert.deepEqual(withheld.accounts,[]);assert.deepEqual(withheld.activity,[]);assert.equal(withheld.exceptions[0].reason,reason);assert.throws(()=>draftBalanceCSV(withheld));}
 const over=projectDraftLedger(Array.from({length:DRAFT_LEDGER_LIMITS.drafts+1},()=>valid),[a,b],'2026-01');assert.equal(over.over_limit,true);assert.equal(over.totals,null);
 const zero=projectDraftLedger([valid],[a,b],'2026-02');assert.deepEqual(zero.totals,{debit:0,credit:0,difference:0,lines:0,drafts:0});
 const balance=draftBalanceCSV({...r,period:'2026-01'},'=DANGEROUS');
 assert.match(balance,/'=DANGEROUS/);assert.match(balance,/TOTAL CONTROL/);assert.match(balance,/"101"/);
 const activity=draftActivityCSV({...r,period:'2026-01',activity:[{...r.activity[0],description:'=IMPORT("x")'}]},'Synthetic');
 assert.match(activity,/'=IMPORT/);assert.match(activity,/Cumul D-C în luna selectată/);assert.match(activity,/fără alocare/);
});

test('native D1 current drafts only: account rename snapshots, source detail, exact control and tenant isolation',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'draft-ledger-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db,BOOTSTRAP_SECRET:'ledger-synthetic-secret-12345678'},origin='http://127.0.0.1:8147',password='Synthetic-ledger-password-42';
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  let requestNo=0;const call=async(path,{method='GET',body,cookie,code=200}={})=>{
   const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++requestNo)};if(cookie)headers.Cookie=cookie;if(body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return r;
  };
  const post=(p,b,cookie,code=200)=>call(p,{method:'POST',body:b,cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0];
  const owner=session(await post('/setup',{workspace:'Synthetic draft ledger',name:'Test Owner',username:'ledgerowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password}));
  const peer=session(await post('/register',{workspace:'Other synthetic',name:'Other Owner',username:'ledgerpeer',password,password_confirmation:password,pilot_ack:true}));
  const u=(await(await call('/me',{cookie:owner})).json()).user;
  const client=async(cookie,name,cui)=>(await(await post('/clients',{name,cui},cookie,201)).json()).client;
  const firm=await client(owner,'Synthetic firm','12345678'),otherFirm=await client(owner,'Other firm','23456789'),foreign=await client(peer,'Foreign tenant','12345678');
  const inv=(await(await post('/invite',{client_id:firm.id,email:'client@example.invalid'},owner)).json()),portal=session(await post('/invite/redeem',{code:new URL(inv.link).hash.split('=')[1],username:'ledgerclient',name:'Synthetic client',password}));
  const account=async(client,code,name)=>(await(await post('/work-accounts',{client,code,name,classification:'',confirm:true},owner,201)).json()).account;
  let old=await account(firm.id,'401','Furnizor vechi'),bank=await account(firm.id,'512','@Bancă'),cost=await account(firm.id,'601','Materiale');
  const otherA=await account(otherFirm.id,'401','Other A'),otherB=await account(otherFirm.id,'512','Other B');
  const l=(x,side,amount)=>({account_id:x.id,account_revision:x.revision,side,amount});
  const entry=async(client,entry_date,description,lines)=>(await(await post('/journal-drafts',{client,entry_date,description,lines,confirm:true},owner,201)).json()).draft;
  const d1=await entry(firm.id,'2026-01-05','=Synthetic A',[l(old,'debit','10.01'),l(bank,'credit','4.01'),l(cost,'credit','6.00')]);
  const d2=await entry(firm.id,'2026-01-06','Synthetic B',[l(old,'credit','3.01'),l(bank,'debit','3.01')]);
  const renamed=(await(await call('/work-accounts/'+old.id,{method:'PATCH',body:{revision:old.revision,code:'401A',name:'Furnizor nou',classification:'',confirm:true},cookie:owner})).json()).account;
  const d3=await entry(firm.id,'2026-01-15','Synthetic new',[l(renamed,'debit','5.00'),l(bank,'credit','5.00')]);
  const d4=await entry(firm.id,'2026-01-16','OLD VERSION',[l(renamed,'debit','1.00'),l(bank,'credit','1.00')]);
  const edited=(await(await call('/journal-drafts/'+d4.id,{method:'PATCH',cookie:owner,body:{revision:d4.revision,entry_date:'2026-01-16',description:'CURRENT VERSION',lines:[l(renamed,'debit','2.00'),l(bank,'credit','2.00')],confirm:true}})).json()).draft;
  const archived=await entry(firm.id,'2026-01-20','ARCHIVED',[l(renamed,'debit','100'),l(bank,'credit','100')]);
  await post('/journal-drafts/'+archived.id+'/archive',{revision:archived.revision,confirm:true},owner);
  await entry(firm.id,'2026-02-01','OTHER PERIOD',[l(renamed,'debit','999'),l(bank,'credit','999')]);
  await entry(otherFirm.id,'2026-01-10','OTHER FIRM',[l(otherA,'debit','1000'),l(otherB,'credit','1000')]);
  await post('/work-accounts/'+renamed.id+'/archive',{revision:renamed.revision,confirm:true},owner);
  const base='/draft-ledger-reports',path=(mode='balance',client=firm.id,period='2026-01',account='')=>base+'?'+new URLSearchParams({client,period,mode,...(account?{account}:{})});
  const fetchReport=async(mode='balance',client=firm.id,period='2026-01',account='')=>(await(await call(path(mode,client,period,account),{cookie:owner})).json());
  const before=await db.prepare('SELECT (SELECT count(*) FROM journal_drafts) AS drafts,(SELECT count(*) FROM journal_draft_versions) AS versions,(SELECT count(*) FROM audit) AS audit').first();
  let r=await fetchReport();assert.equal(r.currency,'RON');assert.equal(r.active_count,5);assert.equal(r.selected_count,4);assert.equal(r.valid_count,4);assert.equal(r.withheld,false);
  assert.deepEqual(r.totals,{debit:2002,credit:2002,difference:0,lines:9,drafts:4});assert.equal(r.accounts.length,4);
  const oldGroup=r.accounts.find(x=>x.code==='401'),newGroup=r.accounts.find(x=>x.code==='401A');assert.equal(oldGroup.account_id,newGroup.account_id);assert.notEqual(oldGroup.key,newGroup.key);
  assert.deepEqual([oldGroup.name,oldGroup.debit,oldGroup.credit,oldGroup.net_movement],['Furnizor vechi',1001,301,700]);assert.deepEqual([newGroup.name,newGroup.debit,newGroup.credit,newGroup.net_movement],['Furnizor nou',700,0,700]);
  const csv=draftBalanceCSV(r,'Synthetic firm');assert.match(csv,/'@Bancă/);assert.match(csv,/"2002"/);
  r=await fetchReport('activity',firm.id,'2026-01',oldGroup.key);assert.equal(r.activity.length,2);
  assert.deepEqual(r.activity.map(x=>[x.source_id,x.line_no,x.movement,x.cumulative_movement]),[[d1.id,1,1001,1001],[d2.id,1,-301,700]]);
  assert.deepEqual(r.activity[0].opposite_accounts.map(x=>x.code),['512','601']);assert(!Object.hasOwn(r.activity[0].opposite_accounts[0],'amount'));
  assert.match(draftActivityCSV(r,'Synthetic firm'),/'=Synthetic A/);
  // The account's row in the balance, its sheet and the file carry the same totals.
  assert.deepEqual([r.selected_account.debit,r.selected_account.credit,r.selected_account.net_movement],[oldGroup.debit,oldGroup.credit,oldGroup.net_movement]);assert.equal(r.activity.at(-1).cumulative_movement,oldGroup.net_movement);assert.match(draftActivityCSV(r,'x'),/"TOTAL CONTROL";"";"";"";"";"";"1001";"301";"700"/);assert.equal(r.activity[0].document_id,null);
  r=await fetchReport('activity',firm.id,'2026-01',newGroup.key);assert.equal(r.activity.length,2);
  assert.equal(r.activity[1].source_id,edited.id);assert.equal(r.activity[1].source_revision,edited.revision);assert.equal(r.activity[1].amount,200);assert.equal(r.activity[1].description,'CURRENT VERSION');assert.doesNotMatch(JSON.stringify(r),/OLD VERSION|ARCHIVED|OTHER FIRM|OTHER PERIOD/);
  assert.equal((await fetchReport('balance',firm.id,'2026-02')).totals.debit,99900);assert.equal((await fetchReport('balance',otherFirm.id)).totals.debit,100000);
  await call(path(),{cookie:peer,code:404});await call(path(),{cookie:portal,code:403});await call(path(),{code:401});await call(path(),{method:'POST',body:{},cookie:owner,code:405});
  await call(path('balance',firm.id,'2026-13'),{cookie:owner,code:400});await call(path('unknown'),{cookie:owner,code:400});await call(path()+'&period=2026-01',{cookie:owner,code:400});await call(path('balance',firm.id,'2026-01','x'),{cookie:owner,code:400});await call(path('activity',firm.id,'2026-01','x'),{cookie:owner,code:404});
  assert.deepEqual(await db.prepare('SELECT (SELECT count(*) FROM journal_drafts) AS drafts,(SELECT count(*) FROM journal_draft_versions) AS versions,(SELECT count(*) FROM audit) AS audit').first(),before);
  // A corrupt date cannot be assigned to any month. The original journal
  // schema does not validate dates in SQL; inject synthetic legacy evidence.
  const badId=id(),badRev=id(),safeLines=[{...l(bank,'debit','1'),amount:100,code:bank.code,name:bank.name},{...l(cost,'credit','1'),amount:100,code:cost.code,name:cost.name}];
  const insert='INSERT INTO journal_drafts(id,workspace_id,client_id,created_by,entry_date,description,lines,revision) VALUES(?,?,?,?,?,?,?,?)';
  await db.prepare(insert).bind(badId,u.workspace_id,firm.id,u.id,'2026-02-31','Synthetic damaged date',JSON.stringify(safeLines),badRev).run();
  r=await fetchReport();assert.equal(r.withheld,true);assert.equal(r.totals,null);assert.deepEqual(r.accounts,[]);assert.equal(r.exceptions[0].source_id,badId);assert.equal(r.exceptions[0].reason,'invalid_date');
  await post('/journal-drafts/'+badId+'/archive',{revision:badRev,confirm:true},owner);assert.equal((await fetchReport()).totals.debit,2002);
  // Simulate a legacy shape problem only in this throwaway native database.
  await db.prepare('DROP TRIGGER journal_drafts_insert_validate').run();
  const shapeId=id(),shapeRev=id(),realAmounts=JSON.stringify(safeLines).replaceAll('"amount":100','"amount":100.0');
  await db.prepare(insert).bind(shapeId,u.workspace_id,firm.id,u.id,'2026-01-29','Synthetic noninteger JSON token',realAmounts,shapeRev).run();
  r=await fetchReport();assert.equal(r.withheld,true);assert.equal(r.totals,null);assert.equal(r.exceptions[0].reason,'invalid_lines');assert.equal(r.exceptions[0].source_id,shapeId);
 }finally{await mf.dispose()}
});
