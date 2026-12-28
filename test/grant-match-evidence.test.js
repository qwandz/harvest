import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {GRANT_CHECKS} from '../src/grant-reviews.js';
import {grantDeadlineUTC,normalizeGrantMatch,assessGrantMatch} from '../src/grant-match-evidence.js';
const checklist=Object.fromEntries(Object.keys(GRANT_CHECKS).map(k=>[k,{status:'verified',evidence:'Manual reference'}]));
const criteria=(today)=>Object.keys(GRANT_CHECKS).map(category=>({category,criterion:'Synthetic criterion '+category,rule_reference:'Guide section',status:'met',evidence:'Manual fact reference',evidence_reviewed_on:today,reason:''}));
const data=(today,deadline)=>({guide_url:'https://ec.europa.eu/synthetic-guide',guide_version:'Synthetic version 1',full_rules_confirmed:true,call_status:'open',source_checked_on:today,deadline_utc:deadline,deadline_timezone:'UTC',criteria:criteria(today)});
test('strict UTC deadlines, coverage, declared evidence freshness and conditional conclusion',()=>{
 const now=new Date('2027-04-20T12:00:00Z'),today='2027-04-20',d=data(today,'2027-04-21T12:00Z');
 assert.equal(grantDeadlineUTC(d.deadline_utc),'2027-04-21T12:00:00Z');
 for(const x of ['2027-02-30T12:00Z','2027-04-21T24:00Z','2027-04-21T12:60Z','2027-04-21T12:00+00:00','2027-04-21T12:00:01.000Z','2027-04-21 12:00Z'])assert.throws(()=>grantDeadlineUTC(x));
 const r={revision:'r',checklist,deadline:'2027-04-21',archived_at:null},m={review_revision:'r',data:d};
 const status=(changes={},review=r,match=m)=>assessGrantMatch(review,{...match,data:{...d,...changes}},now).status;
 assert.equal(status(),'recommend_prepare');assert.equal(status({deadline_utc:'2027-04-20T12:00Z'}),'not_active');assert.equal(status({call_status:'closed'}),'not_active');
 assert.equal(status({call_status:'unknown'}),'review');assert.equal(status({source_checked_on:'2027-04-19'}),'recommend_prepare');assert.equal(status({source_checked_on:'2027-04-18'}),'review');
 assert.equal(status({criteria:d.criteria.slice(1)}),'review');assert.equal(status({criteria:d.criteria.map(c=>c.category==='guide'?{...c,status:'not_applicable',reason:'Declared exemption'}:c)}),'review');assert.equal(status({full_rules_confirmed:false}),'review');
 assert.equal(status({criteria:d.criteria.map((c,i)=>i?c:{...c,status:'not_met'})}),'not_met');
 assert.equal(status({criteria:d.criteria.map((c,i)=>i?c:{...c,status:'unknown',evidence:'',evidence_reviewed_on:null})}),'review');
 assert.equal(status({criteria:d.criteria.map((c,i)=>i?c:{...c,evidence_reviewed_on:'2027-03-21'})}),'recommend_prepare');
 assert.equal(status({criteria:d.criteria.map((c,i)=>i?c:{...c,evidence_reviewed_on:'2027-03-20'})}),'review');
 assert.equal(status({criteria:d.criteria.map((c,i)=>i===1?{...c,status:'not_applicable',reason:'Rule exemption confirmed'}:c)}),'recommend_prepare');
 assert.equal(status({}, {...r,deadline:'2027-04-22'}),'review');
 assert.equal(status({deadline_utc:'2027-04-21T22:00Z',deadline_timezone:'Europe/Bucharest'}, {...r,deadline:'2027-04-22'}),'recommend_prepare');
 assert.equal(status({}, {...r,revision:'changed'}),'review');assert.equal(status({}, {...r,archived_at:'x'}),'not_active');
 assert.equal(status({}, {...r,checklist:{...checklist,legal:{status:'unknown',evidence:''}}}),'review');
 assert.equal(status({}, {...r,checklist:{...checklist,legal:{status:'does_not_meet',evidence:'Manual blocker'}}}),'not_met');
 for(const bad of [{source_checked_on:'2027-04-21'},{guide_url:'https://evil.invalid'},{deadline_timezone:''},{extra:true},{criteria:d.criteria.map((c,i)=>i?c:{...c,evidence:''})},{criteria:d.criteria.map((c,i)=>i?c:{...c,status:'not_applicable'})}])assert.throws(()=>normalizeGrantMatch({...d,...bad},today));
 assert.equal(assessGrantMatch(r,{...m,data:'not JSON'},now).status,'review');
});
test('native Worker/D1 grant matches tenant scope, role gates, source revision and CAS',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'grant-match-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db},origin='https://example.invalid';
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const w=crypto.randomUUID(),other=crypto.randomUUID(),c1=crypto.randomUUID(),c2=crypto.randomUUID(),c3=crypto.randomUUID();
  for(const id of [w,other])await db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').bind(id,'Synthetic').run();
  for(const [id,ws,cui] of [[c1,w,'12345678'],[c2,w,'23456789'],[c3,other,'12345678']])await db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(id,ws,'Synthetic '+id,cui).run();
  const actors={};
  for(const [name,ws,client,role,char] of [['owner',w,null,'accountant','a'],['client',w,c1,'client','b'],['staff',w,null,'client','c'],['foreign',other,null,'accountant','d']]){
   const id=crypto.randomUUID();actors[name]=id;
   await db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').bind(id,ws,client,name+'@example.invalid',name,name+'-test',role,'unused').run();
   const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');await db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').bind(hash,id,Math.floor(Date.now()/1000)+3600).run();
  }
  await db.prepare('INSERT INTO team_members(user_id,workspace_id,revision) VALUES(?,?,?)').bind(actors.staff,w,crypto.randomUUID()).run();
  await db.prepare('INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES(?,?,?)').bind(actors.staff,w,c1).run();
  let requestNo=0;
  const call=async(path,method='GET',body=null,status=200,who='a')=>{
   const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++requestNo),...(who?{Cookie:'harvest_session='+who.repeat(64)}:{}),'Content-Type':'application/json'},body:body===null?undefined:JSON.stringify(body)}),env);
   if(status!==null)assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return status===null?r:r.json();
  };
  const base='/grant-matches',reviews='/grant-reviews',query=base+'?client='+c1;
  const digest=base+'?scope=portfolio';await call(digest,'GET',null,403,'b');await call(digest,'GET',null,403,'c');assert.deepEqual((await call(digest,'GET',null,200,'d')).rows,[]);
  await call(query,'GET',null,401,'');await call(query,'GET',null,403,'b');await call(query,'GET',null,403,'c');await call(query,'GET',null,404,'d');
  const now=new Date(),today=now.toISOString().slice(0,10),deadline=new Date(now.getTime()+3*86400000).toISOString().slice(0,10);
  const review=(await call(reviews+'/create','POST',{client:c1,title:'Synthetic grant',source_url:'https://ec.europa.eu/synthetic-guide',deadline,confirm:true},201)).id;
  let r=(await call(reviews)).reviews[0];await call(reviews+'/review','POST',{client:c1,review,revision:r.revision,deadline,checklist,confirm:true},201);
  r=(await call(reviews)).reviews[0];const b={client:c1,review,review_revision:r.revision,revision:'',data:data(today,deadline+'T12:00Z'),confirm:true};
  await call(base,'POST',{...b,client:c2},404);await call(base,'POST',{...b,client:c3},404);await call(base,'POST',b,403,'b');await call(base,'POST',b,403,'c');
  assert.equal((await call(query)).rows[0].assessment.status,'review');
  const race=await Promise.all([call(base,'POST',b,null),call(base,'POST',b,null)]);assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);
  let row=(await call(query)).rows[0];assert.equal(row.assessment.status,'recommend_prepare');assert.equal(row.legacy_verified,true);
  const portfolio=(await call(digest)).rows;assert.equal(portfolio.length,1);assert.equal(portfolio[0].assessment.status,'recommend_prepare');assert.equal(portfolio[0].client_id,c1);assert(!Object.hasOwn(portfolio[0],'match'));assert(!JSON.stringify(portfolio).includes('Manual fact reference'));
  assert.deepEqual((await call(base+'?client='+c2)).rows,[]);
  const change={...b,revision:row.match.revision,data:{...b.data,call_status:'unknown'}};
  await call(base,'POST',change);await call(base,'POST',change,409);
  row=(await call(query)).rows[0];assert.equal(row.assessment.status,'review');
  await call(reviews+'/review','POST',{client:c1,review,revision:r.revision,deadline,checklist,confirm:true},201);
  row=(await call(query)).rows[0];assert.equal(row.assessment.status,'review');assert.notEqual(row.review_revision,row.match.review_revision);
  await call(base,'POST',{...b,revision:row.match.revision},409);
  await call(base,'POST',{...b,revision:row.match.revision,review_revision:row.review_revision});
  row=(await call(query)).rows[0];assert.equal(row.assessment.status,'recommend_prepare');
  await call(reviews+'/archive','POST',{client:c1,review,revision:row.review_revision,confirm:true},201);
  assert.equal((await call(query)).rows[0].assessment.status,'not_active');assert.equal((await call(digest)).rows[0].assessment.status,'not_active');
  assert.equal(Number((await db.prepare("SELECT count(*) n FROM audit WHERE action='grant.match_saved'").first()).n),3);
 }finally{await mf.dispose()}
});
