import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {cadencePeriod,declarationSource} from '../src/declaration-profiles.js';
import {declarationProfilesHTML} from '../src/declaration-profiles-ui.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('profile cadence, official links and escaped HTML',()=>{
 assert.equal(cadencePeriod('monthly','2026-12'),true);assert.equal(cadencePeriod('monthly','2026-T4'),false);assert.equal(cadencePeriod('quarterly','2026-T4'),true);assert.equal(cadencePeriod('semiannual','2026-S2'),true);assert.equal(cadencePeriod('annual','2026'),true);assert.equal(cadencePeriod('ad_hoc','2026-13'),false);
 assert.equal(declarationSource('https://static.anaf.ro/doc'),'https://static.anaf.ro/doc');for(const url of ['http://anaf.ro','https://anaf.ro.example.invalid/','https://user:pass@anaf.ro','https://anaf.ro/?token=private'])assert.throws(()=>declarationSource(url));
 const html=declarationProfilesHTML({profiles:[{id:'x',form_code:'D100',title:'<script>alert(1)</script>',variant:'initiala',applicability:'required',cadence:'monthly',note:'<img src=x onerror=x>',source_url:'javascript:alert(1)'}]},{client:'c1',clients:[{id:'c1',name:'<x>',cui:'1'}]});
 assert.doesNotMatch(html,/<script>|<img src=x|href="javascript:/);assert.match(html,/Previzualizează fișa/);
});
test('profile preview and generation preserve originals, CAS, history and tenant isolation',async()=>{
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
  const base='/declaration-profiles',query=base+'?client=c1',call=async(path,method='GET',data=null,status=200,who='a')=>{
   const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
  };
  const input={client:'c1',form_code:'D100',title:'',variant:'Initiala',applicability:'required',cadence:'monthly',source_url:'https://static.anaf.ro/fixture',note:'Synthetic manual profile',confirm:true};
  await call(base+'/create','POST',{...input,client:'c3'},404);await call(base+'/create','POST',{...input,source_url:'https://evil.example.invalid'},400);
  const id=(await call(base+'/create','POST',input,201)).id;
  await call(base+'/create','POST',input,409);await call(query,'GET',null,403,'b');await call(query,'GET',null,403,'c');await call(query,'GET',null,404,'d');
  let p=(await call(query)).profiles[0];assert.equal(p.id,id);assert.equal(p.variant,'initiala');
  const draft={client:'c1',profile:id,revision:p.revision,report_period:'2026-12',work_month:'2027-01',due_date:'2027-01-25',note:'Synthetic manual deadline'};
  await call(base+'/preview','POST',{...draft,report_period:'2026-T4'},400);await call(base+'/preview','POST',{...draft,due_date:'2027-02-30'},400);
  const preview=await call(base+'/preview','POST',draft);assert.equal(preview.existing,null);assert.equal(preview.draft.due_date,'2027-01-25');assert.equal(db.prepare('SELECT count(*) n FROM declaration_work').get().n,0);
  const result=await call(base+'/generate','POST',{...draft,confirm:true},201);assert.equal(result.created,true);
  const existing=await call(base+'/generate','POST',{...draft,work_month:'2027-02',due_date:'2027-02-20',confirm:true});assert.equal(existing.created,false);assert.equal(existing.id,result.id);assert.equal(existing.existing.due_date,draft.due_date);
  assert.equal(db.prepare('SELECT count(*) n FROM declaration_history').get().n,1);
  const current=(await call('/declaration-work?client=c1&month=2027-01')).records[0];assert.equal(current.id,result.id);assert.equal(current.state,'planned');
  const modify={client:'c1',profile:id,revision:p.revision,applicability:'not_required',cadence:'monthly',source_url:input.source_url,note:'Synthetic new facts',confirm:true};
  await call(base+'/update','POST',modify,201);await call(base+'/update','POST',modify,409);
  p=(await call(query)).profiles[0];assert.equal(p.generated_count,1);assert.equal(p.applicability,'not_required');await call(base+'/preview','POST',{...draft,revision:p.revision},400);await call(base+'/generate','POST',{...draft,revision:p.revision,confirm:true},400);
  await call(base+'/archive','POST',{client:'c1',profile:id,revision:p.revision,confirm:true},201);assert.ok((await call(query)).profiles[0].archived_at);assert.equal(db.prepare('SELECT count(*) n FROM declaration_profile_history').get().n,3);assert.equal(db.prepare('SELECT count(*) n FROM declaration_work').get().n,1);
  assert.throws(()=>db.prepare('DELETE FROM declaration_profile_history WHERE profile_id=?').run(id),/declaration_profile_immutable/);
  assert.throws(()=>db.prepare("UPDATE declaration_profile_generated SET profile_revision='fake' WHERE record_id=?").run(result.id),/declaration_profile_immutable/);
 }finally{db.close()}
});
