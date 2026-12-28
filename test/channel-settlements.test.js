import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handleChannelSettlements,parseChannelCSV,channelMinor,CHANNEL_SETTLEMENT_HEADERS as headers} from '../src/channel-settlements.js';

const courier=(lines)=>headers.courier+'\n'+lines.join('\n');
const market=(lines)=>headers.marketplace+'\n'+lines.join('\n');
const one=courier(['x;2026-02-01;ORDER;AWB;100.05;3.00;1.02;-0.03']);
test('generic CSV contracts, explicit signed adjustments and exact arithmetic',()=>{
 assert.equal(channelMinor('10.01'),1001);assert.equal(channelMinor('-0.01',true),-1);
 for(const value of ['1e3','1,20','1.234','-1','',1.2])assert.throws(()=>channelMinor(value));
 assert.throws(()=>channelMinor('1',true));assert.throws(()=>channelMinor('1000000001'));
 const c=parseChannelCSV('courier',one);assert.equal(c.totals.expected_cents,9600);assert.equal(c.rows[0].awb,'AWB');
 const m=parseChannelCSV('marketplace',market(['001;2026-02-03;;1.11;0.10;0.01;0.02']));assert.equal(m.totals.expected_cents,98);assert.equal(m.rows[0].source_id,'001');assert.equal(m.rows[0].commission_cents,10);assert.equal(m.rows[0].awb,null);
 const two=courier(['x;2026-02-01;;;0;0;0;+0.01','y;2026-02-01;;;0;0;0;-0.02']);
 assert.equal(parseChannelCSV('courier',two).totals.expected_cents,-1);
 for(const raw of [one.replace('source_id','source'),one.replace('2026-02-01','2026-02-30'),one.replace('-0.03','0.03'),one.replace('100.05','1,23'),one+'\nx;2026-02-01;;;1;0;0;0',one.replace('AWB','\x00'),courier(Array.from({length:101},(_,i)=>i+';2026-02-01;;;1;0;0;0'))])assert.throws(()=>parseChannelCSV('courier',raw));
});

test('native D1: statement snapshots, scoped bank comparison, conservative reuse, immutable review CAS and no external effects',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'channel-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const sql=(env,sql,...args)=>env.DB.prepare(sql).bind(...args);
  const err=(status,message)=>Object.assign(Error(message),{status});
  const sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex');
  const h={sql,err,sha,uuid:()=>crypto.randomUUID(),now:()=>Math.floor(Date.now()/1000),tokenFrom:r=>r.headers.get('X-Token'),accountant:u=>{if(u.role!=='accountant')throw err(403,'Role')},ok:(x,m)=>{if(!x)throw err(400,m)},first:(env,s,...a)=>sql(env,s,...a).first(),all:async(env,s,...a)=>(await sql(env,s,...a).all()).results,checkClient:async(env,u,c)=>{if(!await sql(env,'SELECT id FROM clients WHERE id=? AND workspace_id=?',c,u.workspace_id).first())throw err(404,'Firm')},limit:async()=>{},json:(v,s=200)=>Response.json(v,{status:s})};
  const owner={id:'owner',workspace_id:'w',role:'accountant'},peer={id:'peer',workspace_id:'other',role:'accountant'},client={id:'client',workspace_id:'w',role:'client'};
  const a=crypto.randomUUID(),b=crypto.randomUUID(),foreign=crypto.randomUUID(),aid=crypto.randomUUID(),sid=crypto.randomUUID(),otherSid=crypto.randomUUID(),overlapSid=crypto.randomUUID();
  for(const w of ['w','other'])await sql(env,'INSERT INTO workspaces(id,name) VALUES(?,?)',w,w).run();
  for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[foreign,'other','12345678']])await sql(env,'INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic',cui).run();
  for(const u of [owner,peer,client]){
   await sql(env,'INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',u.id,u.workspace_id,u===client?a:null,u.id+'@example.invalid',u.id,u.id,u.role,'unused').run();
   await sql(env,'INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',await sha(u.id),u.id,h.now()+3600).run();
  }
  await sql(env,"INSERT INTO bank_expected_accounts(id,workspace_id,client_id,account_key,currency,expected_from) VALUES(?,'w',?,'SYNTH','RON','2026-01-01')",aid,a).run();
  const statementRows=[{date:'2026-02-03',cents:6000,description:'Synthetic payout A',reference:'X'},{date:'2026-02-04',cents:3600,description:'Synthetic payout B',reference:'Y'},{date:'2026-02-04',cents:-50,description:'Synthetic debit',reference:'Z'}];
  for(const [id,c] of [[sid,a],[otherSid,b]])await sql(env,"INSERT INTO bank_statements(id,workspace_id,client_id,user_id,account,name,format,signature,source,rows,row_count,date_from,date_to,credit,debit) VALUES(?,'w',?,'owner','SYNTH','Synthetic','csv','signature','synthetic',?,3,'2026-02-03','2026-02-04',9600,50)",id,c,JSON.stringify(statementRows)).run();
  await sql(env,"INSERT INTO bank_statements(id,workspace_id,client_id,user_id,account,name,format,signature,source,rows,row_count,date_from,date_to,credit,debit) VALUES(?,'w',?,'owner','SYNTH','Overlap synthetic','csv','different signature','synthetic overlap',?,1,'2026-02-03','2026-02-03',6000,0)",overlapSid,a,JSON.stringify([{...statementRows[0],description:'  Synthetic   payout A  '}])).run();
  const base='/api/channel-settlements',query='?client='+a;
  const call=async(path,{method='GET',body,u=owner,status=200}={})=>{
   let res;
   try{res=await handleChannelSettlements(new Request('https://example.invalid'+base+path,{method,headers:{'X-Token':u?.id??'none','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,u,h);}
   catch(e){res=Response.json({error:e.message},{status:e.status??500})}
   if(status!==null)assert.equal(res.status,status,path+' '+(res.status===status?'':await res.clone().text()));
   return {status:res.status,data:await res.json()};
  };
  const post=(p,body,status=200,u=owner)=>call(p,{method:'POST',body,status,u});
  const payload={client:a,kind:'courier',channel:'Synthetic Courier',reference:'Batch A',currency:'RON',raw:one};
  const before=async()=>Object.fromEntries(await Promise.all(['documents','bank_statements','bank_links','bank_allocations','invoice_tracking','journal_drafts'].map(async t=>[t,(await db.prepare('SELECT count(*) n FROM '+t).first()).n])));
  const counts=await before();
  await call(query,{u:null,status:401});await call(query,{u:peer,status:404});await call(query,{u:client,status:403});
  await post('/preview',{...payload,currency:'XXX'},400);
  const preview=(await post('/preview',payload)).data;assert.equal(preview.totals.expected_cents,9600);
  const data={...payload,source_hash:preview.source_hash,confirm:true};
  await post('',{...data,raw:one+'\n'},400);
  const s=(await post('',data,201)).data.statement;assert.equal(s.revision,0);assert.equal(s.row_count,1);
  await post('',data,409);
  const duplicate={...payload,reference:'Batch B'},dupPreview=(await post('/preview',duplicate)).data;await post('',{...duplicate,source_hash:dupPreview.source_hash,confirm:true},409);
  const overlapping={...payload,channel:'synthetic courier',reference:'Overlap',raw:courier(['x;2026-02-01;OTHER;AWB-2;55;1;0;0','y;2026-02-01;;;60;0;0;0'])};
  const ov=(await post('/preview',overlapping)).data;
  await post('',{...overlapping,source_hash:ov.source_hash,confirm:true},409);
  const independent={...overlapping,channel:'Other courier'},ip=(await post('/preview',independent)).data;
  await post('',{...independent,source_hash:ip.source_hash,confirm:true},201);
  const bank=(await call('/bank-rows'+query+'&statement='+sid)).data.rows;assert.equal(bank.length,2);
  await call('/bank-rows'+query+'&statement='+otherSid,{status:404});
  const overlapBank=(await call('/bank-rows'+query+'&statement='+overlapSid)).data.rows[0];
  assert.equal(overlapBank.fingerprint,bank[0].fingerprint);assert.notEqual(overlapBank.source_hash,bank[0].source_hash);
  const selection=bank.map(({statement_id,row_index,source_hash})=>({statement_id,row_index,source_hash}));
  const overlapSelection={statement_id:overlapBank.statement_id,row_index:overlapBank.row_index,source_hash:overlapBank.source_hash};
  const path='/'+s.id;
  await post(path+'/compare',{client:a,revision:0,rows:[selection[0],selection[0]],confirm:true},400);
  await post(path+'/compare',{client:a,revision:0,rows:[selection[0],overlapSelection],confirm:true},400);
  await post(path+'/compare',{client:a,revision:0,rows:[{...selection[0],source_hash:'a'.repeat(64)}],confirm:true},409);
  const e=(await post(path+'/compare',{client:a,revision:0,rows:selection,confirm:true},201)).data.event;
  assert.equal(e.comparison.difference_cents,0);assert.equal(e.comparison.bank_cents,9600);
  const review={client:a,revision:1,decision:'reviewed',note:'Synthetic observation',confirm:true};
  const race=await Promise.all([post(path+'/review',review,null),post(path+'/review',review,null)]);assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  const history=(await call(path+'/history'+query)).data.history;assert.deepEqual(history.map(x=>x.kind),['review','comparison']);
  const detail=(await call(path+query)).data;assert.equal(detail.latest.decision,'reviewed');assert.equal(detail.latest_comparison.comparison.difference_cents,0);assert.equal(detail.comparison_stale,false);
  const second={...payload,kind:'marketplace',channel:'Synthetic market',reference:'Marketplace A',raw:market(['x;2026-02-01;;100;2;1;1'])};
  const mp=(await post('/preview',second)).data,m=(await post('',{...second,source_hash:mp.source_hash,confirm:true},201)).data.statement;
  await post('/'+m.id+'/compare',{client:a,revision:0,rows:selection,confirm:true},409);
  await post('/'+m.id+'/compare',{client:a,revision:0,rows:[overlapSelection],confirm:true},409);
  const foreignCurrency={...second,reference:'EUR',currency:'EUR',raw:market(['fx;2026-02-01;;100;2;1;1'])};
  const fp=(await post('/preview',foreignCurrency)).data,fx=(await post('',{...foreignCurrency,source_hash:fp.source_hash,confirm:true},201)).data.statement;
  await post('/'+fx.id+'/compare',{client:a,revision:0,rows:selection,confirm:true},400);
  await sql(env,'UPDATE bank_statements SET name=? WHERE id=?','Changed label',sid).run(); // name is not identity.
  assert.equal((await call(path+query)).data.comparison_stale,false);
  await sql(env,'UPDATE bank_statements SET source=? WHERE id=?','Modified source',sid).run();
  assert.equal((await call(path+query)).data.comparison_stale,true);
  await post(path+'/compare',{client:a,revision:2,rows:selection,confirm:true},409);
  const fresh=(await call('/bank-rows'+query+'&statement='+sid)).data.rows.map(({statement_id,row_index,source_hash})=>({statement_id,row_index,source_hash}));
  await post(path+'/compare',{client:a,revision:2,rows:fresh,confirm:true},201);
  assert.equal((await call(path+query)).data.comparison_stale,false);
  assert.deepEqual(await before(),counts);
  await assert.rejects(sql(env,'UPDATE channel_settlement_statements SET reference=? WHERE id=?','tamper',s.id).run(),/channel_settlement_immutable/);
  await assert.rejects(sql(env,'UPDATE channel_settlement_events SET note=? WHERE id=?','tamper',e.id).run(),/channel_settlement_immutable/);
  assert.ok((await db.prepare("SELECT detail FROM audit WHERE action LIKE 'channel_settlement.%'").all()).results.every(r=>r.detail===''));
  await sql(env,'DELETE FROM sessions WHERE user_id=?',owner.id).run();await call(query,{status:403});
 }finally{await mf.dispose()}
});
