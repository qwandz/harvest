import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {projectDraftLedger} from '../src/draft-ledger-reports.js';
import {handleCurrentCloseEvidence,closeSignedCents,closeViewSelection,closeFilterView,closeRollSnapshot} from '../src/current-close-evidence.js';
const period='2026-02',date=period+'-03',client='11111111-1111-4111-8111-111111111111',foreign='22222222-2222-4222-8222-222222222222',same='33333333-3333-4333-8333-333333333333';
const aId='44444444-4444-4444-8444-444444444444',bId='55555555-5555-4555-8555-555555555555',cId='66666666-6666-4666-8666-666666666666',dId='77777777-7777-4777-8777-777777777777';
const aRev='10000000-0000-4000-8000-000000000001',bRev='10000000-0000-4000-8000-000000000002',cRev='10000000-0000-4000-8000-000000000003',dRev='10000000-0000-4000-8000-000000000004';
const account={account_id:aId,code:'411.X',name:'Synthetic customer'},other={account_id:bId,code:'701',name:'Synthetic revenue'},zeroAccount={account_id:cId,code:'512',name:'Synthetic idle'};
const accounts=[{id:aId,code:account.code,name:account.name,revision:aRev,archived_at:null},{id:bId,code:other.code,name:other.name,revision:bRev,archived_at:null},{id:cId,code:zeroAccount.code,name:zeroAccount.name,revision:cRev,archived_at:null}];
const lines=[{...account,account_revision:aRev,side:'debit',amount:1001},{...other,account_revision:bRev,side:'credit',amount:1001}];
const draft={id:dId,revision:dRev,entry_date:date,description:'Synthetic draft',lines:JSON.stringify(lines),shape_ok:1,archived_at:null};
const declaration={account,opening:'-1,01',closing:'9',opening_reference:'Synthetic opening export',closing_reference:'Synthetic closing export'};
test('draft report filter and exact signed roll-forward independent evidence',()=>{
 for(const [input,output] of [['0',0],['-0,01',-1],['+12.34',1234],['',null],[null,null]])assert.equal(closeSignedCents(input),output);
 for(const v of [0,undefined,'1.000,00','1e3','1.001',' 1','-1.000','10000000000'])assert.throws(()=>closeSignedCents(v));
 const report=projectDraftLedger([draft],accounts.map(a=>a.id),period);
 assert.equal(report.withheld,false);
 const selection=closeViewSelection({mode:'snapshots',snapshots:[account,zeroAccount]});
 const filtered=closeFilterView(report,accounts,selection);
 assert.deepEqual(filtered.subset_totals,{debit:1001,credit:0,net:1001});assert.equal(filtered.accounts.length,1);assert.equal(filtered.missing.length,0);
 assert.throws(()=>closeViewSelection({mode:'snapshots',snapshots:[account,account]}));
 assert.throws(()=>closeViewSelection({mode:'range',from:'701',to:'411'}));
 assert.deepEqual(closeFilterView(report,accounts,closeViewSelection({mode:'prefix',prefix:'41'})).subset_totals,{debit:1001,credit:0,net:1001});
 assert.equal(closeFilterView(report,accounts,closeViewSelection({mode:'range',from:'410',to:'419'})).accounts.length,1);
 const changed=accounts.map(a=>a.id===aId?{...a,name:'Changed account'}:a);
 assert.equal(closeFilterView(report,changed,selection).changed[0].current.name,'Changed account');
 const missing=closeFilterView(report,accounts.filter(a=>a.id!==cId),selection);
 assert.deepEqual(missing.missing,[zeroAccount]);
 let snap=closeRollSnapshot(report,accounts,declaration);
 assert.equal(snap.opening_cents,-101);assert.equal(snap.movement.net,1001);assert.equal(snap.predicted_cents,900);assert.equal(snap.difference_cents,0);assert.equal(snap.comparison,'matched');
 snap=closeRollSnapshot(report,accounts,{...declaration,opening:null});
 assert.equal(snap.predicted_cents,null);assert.equal(snap.closing_cents,900);assert.equal(snap.difference_cents,null);assert.equal(snap.comparison,'incomplete');
 snap=closeRollSnapshot(report,accounts,{...declaration,account:zeroAccount,closing:'-1,01'});
 assert.equal(snap.movement.line_count,0);assert.equal(snap.movement.net,0);assert.equal(snap.comparison,'matched');
 assert.equal(closeRollSnapshot(report,changed,declaration).account_changed,true);
 assert.throws(()=>closeRollSnapshot(report,accounts,{...declaration,closing_reference:declaration.opening_reference.toUpperCase()}));
 const invalid=projectDraftLedger([{...draft,shape_ok:0}],accounts.map(a=>a.id),period);
 assert.equal(closeFilterView(invalid,accounts,selection).subset_totals,null);assert.throws(()=>closeRollSnapshot(invalid,accounts,declaration));
});
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
const sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex'),err=(status,message)=>Object.assign(Error(message),{status}),now=()=>Math.floor(Date.now()/1000);
test('D1-shaped native handler: owner scope, saved views, roll-forward source/CAS race, immutable histories, no posted effects',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 try{
  const env={DB:adapter(db)},h={sha,err,now,tokenFrom:req=>req.headers.get('X-Test-Session'),uuid:()=>crypto.randomUUID(),limit:async()=>{},ok:(v,m)=>{if(!v)throw err(400,m)},accountant:u=>{if(u.role!=='accountant')throw err(403,'Forbidden')},checkClient:async(e,u,c)=>{const r=db.prepare('SELECT * FROM clients WHERE workspace_id=? AND id=?').get(u.workspace_id,c);if(!r)throw err(404,'Not found');return r},first:async(e,s,...a)=>e.DB.prepare(s).bind(...a).first(),all:async(e,s,...a)=>(await e.DB.prepare(s).bind(...a).all()).results,sql:(e,s,...a)=>e.DB.prepare(s).bind(...a),json:(v,s=200)=>new Response(JSON.stringify(v),{status:s})};
  const users={a:{id:'owner',workspace_id:'w',role:'accountant'},b:{id:'client',workspace_id:'w',role:'client'},c:{id:'foreign',workspace_id:'other',role:'accountant'}};
  for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
  for(const [id,w,cui] of [[client,'w','12345678'],[same,'w','12345679'],[foreign,'other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic',cui);
  for(const [token,u] of Object.entries(users)){
   db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(u.id,u.workspace_id,u.role==='client'?client:null,u.id+'@example.invalid',u.id,u.id+'-test',u.role,'unused');
   db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(await sha(token),u.id,now()+3600);
  }
  for(const a of accounts)db.prepare("INSERT INTO work_accounts(id,workspace_id,client_id,created_by,name,code,revision) VALUES(?,'w',?,'owner',?,?,?)").run(a.id,client,a.name,a.code,a.revision);
  db.prepare("INSERT INTO journal_drafts(id,workspace_id,client_id,created_by,entry_date,description,lines,revision) VALUES(?,'w',?,'owner',?,?,?,?)").run(dId,client,date,draft.description,JSON.stringify(lines),dRev);
  const base='/api/current-close-evidence',preview=base+'/preview?client='+client+'&period='+period,views=base+'/views',rolls=base+'/rollforwards',rollList=rolls+'?client='+client+'&period='+period;
  const call=async(p,method='GET',data=null,status=200,who='a')=>{
   const req=new Request('https://example.invalid'+p,{method,headers:{'Content-Type':'application/json','X-Test-Session':who},body:data?JSON.stringify(data):undefined});
   let response;try{response=await handleCurrentCloseEvidence(req,env,users[who],h)}catch(e){if(!e.status)throw e;response=h.json({error:e.message},e.status)}
   assert.equal(response.status,status,p+' '+(response.status===status?'':await response.clone().text()));return response.json();
  };
  await call(preview,'GET',null,403,'b');await call(preview,'GET',null,404,'c');
  await call(preview+'&client='+same,'GET',null,400);await call(views+'?client='+client+'&page=4','GET',null,400);
  let live=await call(preview);assert.equal(live.report.totals.debit,1001);
  const viewPayload={client,period,source_hash:live.source_hash,name:'Synthetic report',selection:{mode:'prefix',prefix:'41'},confirm:true};
  await call(views,'POST',{...viewPayload,source_hash:'0'.repeat(64)},409);
  const madeView=(await call(views,'POST',viewPayload,201)).row;assert.equal(madeView.version,1);
  await call(views,'POST',{...viewPayload,name:'synthetic REPORT'},409);
  let filtered=await call(preview+'&view='+madeView.id);assert.equal(filtered.filtered.subset_totals.net,1001);assert.equal(filtered.filtered.accounts.length,1);
  await call(base+'/preview?client='+same+'&period='+period+'&view='+madeView.id,'GET',null,404);
  const editedView=(await call(views,'POST',{...viewPayload,id:madeView.id,version:1,selection:{mode:'snapshots',snapshots:[account,zeroAccount]}})).row;
  assert.equal(editedView.version,2);
  await call(views,'POST',{...viewPayload,id:madeView.id,version:1},409);
  const viewHistory=views+'/'+madeView.id+'/history?client='+client,viewArchive=views+'/'+madeView.id+'/archive';
  assert.equal((await call(viewHistory)).versions.length,2);
  const payload={client,period,source_hash:live.source_hash,...declaration,confirm:true};
  await call(rolls,'POST',{...payload,account:{...account,code:'999'}},400);
  const roll=(await call(rolls,'POST',payload,201)).row;
  assert.equal(roll.version,1);assert.equal(roll.snapshot.comparison,'matched');assert.equal(roll.stale,false);
  await call(rolls,'POST',payload,409);
  const review=rolls+'/'+roll.id+'/review',history=rolls+'/'+roll.id+'/history?client='+client;
  await call(review,'POST',{client,version:1,state:'acknowledged',reason:'Synthetic',confirm:true},400);
  const reviewed=(await call(review,'POST',{client,version:1,state:'reviewed',reason:'Agreed draft movement',confirm:true})).row;
  assert.equal(reviewed.version,2);
  const corrected=(await call(rolls,'POST',{...payload,id:roll.id,version:2,closing:null})).row;
  assert.equal(corrected.version,3);assert.equal(corrected.snapshot.comparison,'incomplete');assert.equal(corrected.state,'pending');
  await call(review,'POST',{client,version:3,state:'reviewed',reason:'Incomplete',confirm:true},400);
  const ack=(await call(review,'POST',{client,version:3,state:'acknowledged',reason:'Missing closing observation',confirm:true})).row;
  assert.equal(ack.version,4);
  const origBatch=env.DB.batch;
  // Modify a current source after preflight but before the guarded SQL mutation.
  env.DB.batch=async function(stmts){db.prepare("UPDATE work_accounts SET name='Renamed synthetic',revision=? WHERE id=?").run(crypto.randomUUID(),aId);return origBatch.call(this,stmts)};
  await call(review,'POST',{client,version:4,state:'pending',reason:'Source race',confirm:true},409);
  env.DB.batch=origBatch;
  assert.equal((await call(rollList)).rows[0].stale,true);assert.equal((await call(history)).versions.length,4);
  live=await call(preview+'&view='+madeView.id);assert.equal(live.filtered.changed[0].current.name,'Renamed synthetic');
  const fresh=(await call(rolls,'POST',{...payload,id:roll.id,version:4,source_hash:live.source_hash,closing:'8,99'})).row;
  assert.equal(fresh.version,5);assert.equal(fresh.snapshot.comparison,'mismatch');assert.equal(fresh.snapshot.account_changed,true);
  // Session expires after preflight; bound application time cannot permit mutation.
  h.now=()=>now()-7200;env.DB.batch=async function(stmts){db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()-60);return origBatch.call(this,stmts)};
  await call(review,'POST',{client,version:5,state:'acknowledged',reason:'Expired during write',confirm:true},409);
  env.DB.batch=origBatch;await call(rollList,'GET',null,403);
  db.prepare("UPDATE sessions SET expires=? WHERE user_id='owner'").run(now()+3600);h.now=now;
  const hist=await call(history);assert.equal(hist.versions.length,5);assert.equal(hist.versions.at(-1).snapshot.closing_cents,900);
  assert.throws(()=>db.prepare("UPDATE current_close_roll_versions SET reason='tampered' WHERE record_id=?").run(roll.id));
  const archived=(await call(viewArchive,'POST',{client,version:2,confirm:true})).row;assert.equal(archived.state,'archived');
  await call(preview+'&view='+madeView.id,'GET',null,404);
  assert.equal((await call(viewHistory)).versions.length,3);
  // A malformed date on any active source withholds the projection, not just the selected rows.
  const renamed={...account,name:'Renamed synthetic',account_revision:db.prepare('SELECT revision FROM work_accounts WHERE id=?').get(aId).revision,side:'debit',amount:1001};
  db.prepare("INSERT INTO journal_drafts(id,workspace_id,client_id,created_by,entry_date,description,lines,revision) VALUES(?,'w',?,'owner',?,?,?,?)").run(crypto.randomUUID(),client,'bad-date','Synthetic malformed date',JSON.stringify([renamed,lines[1]]),crypto.randomUUID());
  live=await call(preview);assert.equal(live.report.withheld,true);assert.equal(live.source_hash,null);
  await call(rolls,'POST',{...payload,id:roll.id,version:5},409);
  assert.equal((await call(rollList)).rows[0].stale,true);
  const cancelled=(await call(review,'POST',{client,version:5,state:'cancelled',reason:'Source invalid',confirm:true})).row;assert.equal(cancelled.version,6);
  assert.equal((await call(history)).versions.length,6);
  assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE action LIKE 'current_close.%' AND detail=''").get().n,9);
  for(const table of ['bank_links','bank_allocations','invoice_tracking'])assert.equal(db.prepare('SELECT count(*) AS n FROM '+table).get().n,0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM journal_draft_versions').get().n,2);
 }finally{db.close()}
});
