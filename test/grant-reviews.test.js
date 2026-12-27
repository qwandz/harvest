import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';
import {GRANT_CHECKS,grantChecklist,grantOfficialUrl} from '../src/grant-reviews.js';
import {grantReviewsHTML,preferredGrantCategories} from '../src/grant-reviews-ui.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('grant evidence checklist, official URLs and cabinet preferences are explicit and bounded',()=>{
 assert.equal(grantOfficialUrl('https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/calls-for-proposals'),'https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/calls-for-proposals');
 for(const u of ['https://ec.europa.eu.evil.invalid/','https://ec.europa.eu@evil.invalid/','https://user:pass@ec.europa.eu/','http://ec.europa.eu/','javascript:alert(1)','https://ec.europa.eu/?access_token=secret'])assert.throws(()=>grantOfficialUrl(u));
 let checks=Object.fromEntries(Object.keys(GRANT_CHECKS).map(k=>[k,{status:'unknown',evidence:''}]));assert.deepEqual(grantChecklist(checks),checks);assert.throws(()=>grantChecklist({}));checks.guide={status:'verified',evidence:''};assert.throws(()=>grantChecklist(checks));checks.guide.evidence='Ghid, capitolul 2';assert.deepEqual(grantChecklist(checks),checks);
 assert.deepEqual(preferredGrantCategories([{id:'all'},{id:'energy'},{id:'industry'},{id:'sme'}],{sme:'helpful',energy:'not_relevant'}).map(x=>x.id),['all','sme','industry','energy']);
 const html=grantReviewsHTML({reviews:[{id:'r',client_id:'c',client_name:'<img src=x>',title:'<script>bad</script>',source_url:'javascript:alert(1)',checklist:checks,revision:'r'}],feedback:{sme:'helpful'}},[{id:'c',name:'<b>x</b>'}]);assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));assert.ok(!html.includes('javascript:'));assert.ok(html.includes('Priorități confirmate: IMM'));
});
test('grant dossiers and discovery preferences are owner-only, scoped and CAS-protected',async()=>{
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
 const base='/grant-reviews';
 const call=async(path,method='GET',data=null,status=200,who='a')=>{
  const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json();
 };
 const entry={client:'c1',title:'Demo call',source_url:'https://ec.europa.eu/info/funding-tenders/opportunities/portal/screen/opportunities/calls-for-proposals',deadline:'',confirm:true};
 await call(base,'GET',null,401,'');await call(base,'GET',null,403,'b');await call(base,'GET',null,403,'c');await call(base+'/create','POST',{...entry,client:'c3'},404);await call(base+'/create','POST',entry,403,'b');await call(base+'/create','POST',{...entry,source_url:'https://evil.invalid/'},400);
 const id=(await call(base+'/create','POST',entry,201)).id;
 await call(base+'/create','POST',entry,409);let state=await call(base);assert.equal(state.reviews.length,1);assert.equal(state.reviews[0].client_id,'c1');assert.deepEqual((await call(base,'GET',null,200,'d')).reviews,[]);
 const rev=state.reviews[0].revision,checklist=state.reviews[0].checklist;
 checklist.guide={status:'verified',evidence:''};const update={client:'c1',review:id,revision:rev,deadline:'2027-04-20',checklist,confirm:true};
 await call(base+'/review','POST',update,400);checklist.guide.evidence='Ghid synthetic § 2';
 await call(base+'/review','POST',{...update,client:'c2'},404);await call(base+'/review','POST',update,201);await call(base+'/review','POST',update,409);
 state=await call(base);assert.equal(state.reviews[0].checklist.guide.evidence,'Ghid synthetic § 2');assert.equal(state.reviews[0].deadline,'2027-04-20');
 const feedback={category:'sme',preference:'helpful',confirm:true};await call(base+'/feedback','POST',{...feedback,category:'private company'},400);await call(base+'/feedback','POST',feedback,201);
 assert.equal((await call(base)).feedback.sme,'helpful');assert.deepEqual((await call(base,'GET',null,200,'d')).feedback,{});await call(base+'/feedback','POST',{...feedback,preference:'neutral'},201);assert.deepEqual((await call(base)).feedback,{});
 await call(base+'/archive','POST',{client:'c1',review:id,revision:state.reviews[0].revision,confirm:true},201);state=await call(base);assert.ok(state.reviews[0].archived_at);await call(base+'/review','POST',{...update,revision:state.reviews[0].revision},409);
 assert.throws(()=>db.prepare("DELETE FROM grant_reviews WHERE id=?").run(id),/grant_review_guard/);
 assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action='grant.review_created'").get().n,1);
 }finally{db.close()}
});
