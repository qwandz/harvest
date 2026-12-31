import test from 'node:test';
import assert from 'node:assert/strict';
import {zoned,deadlineText,sheetFresh} from '../src/grant-calls.js';
import {callFacts} from '../src/grant-call-ui.js';
import {catalogCards} from '../src/intelligence-ui.js';
import {applyNewGuide,emptyGrantStudio,validateGrantStudio} from '../src/grant-studio-model.js';
import {matchGroupsHTML} from '../src/grant-match-ui.js';
import {openCabinet,seedCabinet} from './support/cabinet.js';
import {accountingDay} from '../src/workflow.js';
const url='https://ec.europa.eu/apel-1',sheet={url,version:1,authority:'Comisia Europeană',guide_url:'https://ec.europa.eu/ghid.pdf',guide_version:'2.0',corrigenda:'Corrigendum 1',region:'UE',caen:'6201',cofinancing:'30%',deadline:'2027-01-15T17:00',timezone:'Europe/Brussels',checked_on:accountingDay(),author:'Ana'};
test('a deadline keeps the zone of the guide and shows the Romanian hour; ambiguous hours are refused',()=>{
 assert.equal(zoned('2027-01-15T17:00','Europe/Brussels'),'2027-01-15T16:00:00.000Z');assert.equal(zoned('2027-07-15T17:00','Europe/Bucharest'),'2027-07-15T14:00:00.000Z');
 for(const [l,z] of [['2027-03-28T03:30','Europe/Bucharest'],['2027-10-31T03:30','Europe/Bucharest'],['2027-02-30T10:00','UTC'],['2027-01-15T17:00','Asia/Tokyo'],['2027-01-15','UTC']])assert.equal(zoned(l,z),null);
 assert.match(deadlineText(sheet),/17:00 \(ora Bruxelles\) = .*18:00 \(ora României\)/);assert.equal(deadlineText({}),'');
});
test('a card shows what the guide says, and asks for a new reading when the sheet is old',()=>{
 assert(sheetFresh({checked_on:'2027-01-01'},'2027-01-08'));assert(!sheetFresh({checked_on:'2027-01-01'},'2027-01-09'));
 const none=callFacts({sourceTitle:'AFIR',region:null},undefined);assert.equal(none.facts[0][1],'AFIR');assert.equal(none.facts[4][1],'De verificat în ghid');assert(!none.known);
 const data={items:[{id:'A',title:'Apel',url,status:'open',sourceTitle:'x',deadlines:[]}],sources:[]};
 let html=catalogCards(data,{sheets:[{...sheet,caen:'<b>62</b>'}]});for(const t of ['Corrigendum 1','&lt;b&gt;62','30%','ora Bruxelles','Actualizează fișa'])assert(html.includes(t),t);assert(!html.includes('<b>62'));
 html=catalogCards(data,{sheets:[{...sheet,checked_on:'2026-01-01'}]});assert.match(html,/De reconfirmat · ghid citit la 01\.01\.2026/);
});
test('a new guide clears only the marked answers and never the amounts of the firm',()=>{
 const d=emptyGrantStudio(),g=d.budget.guide;Object.assign(g,{url:'https://ec.europa.eu/v1',version:'1',rateBps:7000,rateReference:'p. 3',capRule:'uncapped',capReference:'p. 4',verified:true,requirementsComplete:true,currentReviewConfirmed:true});
 d.budget.lines=[1,2].map(n=>({id:'l'+n,label:'Utilaj '+n,netCents:n*100,vatCents:0,eligibility:'eligible',reference:'p. '+n,evidenceReferences:[]}));d.checklist=[1,2].map(n=>({id:'c'+n,label:'Act '+n,status:'confirmed',reference:'p. '+n,rationale:'',evidenceReferences:[]}));
 const n=applyNewGuide(d,{url:'https://ec.europa.eu/v2',version:'2',parts:['rate'],lines:['l2'],checks:['c1']});validateGrantStudio(n);
 assert.equal(n.budget.guide.rateBps,null);assert.equal(n.budget.guide.capReference,'p. 4');assert.deepEqual(['verified','requirementsComplete','currentReviewConfirmed'].map(k=>n.budget.guide[k]),[false,false,false]);
 assert.deepEqual(n.budget.lines.map(l=>[l.eligibility,l.netCents]),[['eligible',100],['unknown',200]]);assert.deepEqual(n.checklist.map(c=>c.status),['pending','confirmed']);assert.equal(d.budget.guide.rateBps,7000);
 assert.throws(()=>applyNewGuide(d,{url:g.url,version:g.version}));assert.throws(()=>applyNewGuide(d,{url:'https://x.ro',version:'3',parts:['altceva']}));
});
test('a match explains what fits, what does not and what is unknown',()=>{
 const c=(criterion,status)=>({criterion,status,rule_reference:'p. 1',evidence:'',reason:''}),html=matchGroupsHTML({criteria:[c('IMM','met'),c('Vechime <2 ani>','not_met'),c('Regiune','unknown')]});
 assert(html.indexOf('Nu se potrivește · 1')<html.indexOf('Necunoscut, de verificat · 1')&&html.includes('Se potrivește · 1')&&html.includes('&lt;2 ani&gt;'));assert.equal(matchGroupsHTML(null),'');
});
test('call sheets keep versions; filing needs a prepared file, a number and stays separate',{timeout:90000},async t=>{
 const c=await openCabinet();t.after(()=>c.close());const s=await seedCabinet(c),{author,...facts}=sheet,save=(x,code)=>c.post('/grant-calls',{...facts,title:'Apel digital',version:0,confirm:true,...x},s.owner,code);
 for(const bad of [{confirm:false},{guide_version:''},{authority:''},{guide_url:'http://x.ro'},{checked_on:'2099-01-01'},{timezone:'Asia/Tokyo'},{deadline:'2027-02-30T10:00'}])await save(bad,400);
 await save({},201);await save({},409);await save({version:1,deadline:'',timezone:''},201);
 const [x]=(await c.json('/grant-calls',{cookie:s.owner})).sheets;assert.deepEqual([x.version,x.deadline,x.guide_version],[2,null,'2.0']);assert.deepEqual((await c.json('/grant-calls',{cookie:s.foreign})).sheets,[]);await c.json('/grant-calls',{cookie:s.client,code:403});
 await assert.rejects(c.DB.prepare("UPDATE grant_call_sheets SET caen='1'").run(),/grant_sheet_fixed/);
 const firm=s.clients[0].id,run=(q,...a)=>c.DB.prepare(q).bind(...a).run(),one=q=>c.DB.prepare(q).first(),[rev,frozenRev,review]=[1,2,3].map(()=>crypto.randomUUID()),me=await one("SELECT id,workspace_id FROM users WHERE username='contabil'");
 await run("INSERT INTO grant_reviews(id,workspace_id,client_id,title,source_url,revision,created_by) VALUES(?,?,?,'Apel',?,?,?)",review,me.workspace_id,firm,url,rev,me.id);
 const file=(o={},code=201,cookie=s.owner)=>c.post('/grant-studio/submission',{client:firm,review,revision:frozenRev,submitted_on:'2026-12-01',place:'MySMIS',number:'123/2026',confirm:true,...o},cookie,code);
 await file({},409);
 await assert.rejects(run("INSERT INTO grant_submissions(id,workspace_id,client_id,review_id,studio_revision,submitted_on,place,number,created_by) VALUES('x',?,?,?,?,'2026-12-01','MySMIS','1',?)",me.workspace_id,firm,review,frozenRev,me.id),/grant_submission_scope/);
 await file({confirm:false},400);await file({number:' '},400);await file({submitted_on:'2099-01-01'},400);await file({},403,s.client);
});
