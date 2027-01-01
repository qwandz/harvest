import test from 'node:test';import assert from 'node:assert/strict';
import {openCabinet,seedCabinet,PASSWORD} from './support/cabinet.js';
import {readList,readDates,classify,asProgramme,instant,refreshNational,nationalPrograms,PARTS} from '../src/national-calls.js';
import {scanAllFirms,euLead,analyse} from '../src/funding-match.js';import {contactFor,stepsFor} from '../src/funding-contacts.js';import {PROGRAMMES} from '../src/funding-programmes.js';
const link=code=>'<a href="javascript&#x3A;apex.navigation.dialog&#x28;&#x27;&#x5C;u002Fords&#x5C;u002Frepo_bo&#x5C;u002Fr&#x5C;u002Fmysmis-2021&#x5C;u002Fdetaliu-apel&#x3F;p201_cod_apel&#x3D;'+code.replaceAll('/','&#x5C;u00252F')+'&#x5C;u0026clear&#x3D;Y&#x27;,&#x7B;title&#x3A;&#x27;x&#x27;&#x7D;&#x29;">i</a>';
const row=(programme,title,code,state='DESCHIS')=>'<tr ><td class="a">'+[programme,'Competitiv',title,state,'1','2','3','0','0','74.497.051','9','100.869.262',link(code)].join('</td><td class="a">')+'</td></tr>';
const DIGITAL='Acțiunea 2.2 - Întreprinderi digitale pentru o economie avansată, Apel 2';
test('the national list gives code, budget and a link only to its own detail page',()=>{
 const {rows,seen}=readList('<table>'+row('Program Regional Centru',DIGITAL,'PRC/1059/PRC_P2/OP1')+row('Program Regional Vest','Închis','PRV/1','INCHIS')+row('Program Regional Vest','Rău','A/1').replace('ords&#x5C;u002Frepo_bo','altceva')+'</table>');
 assert.equal(seen,3);assert.equal(rows.length,1);assert.deepEqual([rows[0].code,rows[0].budget,rows[0].asked],['PRC/1059/PRC_P2/OP1',74497051,100869262]);assert.match(rows[0].link,/^https:\/\/resurse\.mysmis2021\.gov\.ro\/ords\/repo_bo\/r\/mysmis-2021\/detaliu-apel\?p201_cod_apel=PRC%2F1059/);
 assert.deepEqual(readDates('<b>Status:</b>\n DESCHIS (02.12.2026 12:00:00 / 02.02.2027 12:00:00)'),{opens:'2026-12-02',closes:'2027-02-02 12:00'});assert.equal(readDates('Dialog page 201 cannot be rendered'),null);
 assert.equal(instant('2027-02-02 12:00'),'2027-02-02T10:00:00.000Z');assert.equal(instant('2027-06-30 14:00'),'2027-06-30T11:00:00.000Z');
});
test('calls for public bodies are left out; calls with unknown applicants are listed but never matched',()=>{
 const k=(title,programme='Program Regional Centru')=>classify({title,programme});
 for(const t of ['Sprijinirea infrastructurii educationale - invatamantul primar','Asigurarea AT necesare derulării','Formare pentru persoane','Parcuri științifice și tehnologice'])assert.equal(k(t),null,t);
 assert.equal(k('PRNV/2026/114/1 - Sprijin pentru ecosistemul de inovare','Program Regional Nord-Vest'),null,'already a checked programme');
 assert.equal(k('Clustere inovative, Apel 2').rules,null);const res=k('Dezvoltarea capacităților mici de producție din RES, PTJ - Prioritatea 3 Dolj','Program Dezvoltare Durabilă și Tranziție Justă (fost PTJ)');assert.deepEqual([res.rules,res.counties],[null,['Dolj']]);
 const p=asProgramme({code:'PRC/1',programme:'Program Regional Centru',title:DIGITAL,closes:'2027-02-02 12:00',budget:100e6,asked:150e6,seen_at:1798794000}),base={form:'srl',trouble:'no',size:'micro',digital:'yes'},hit=f=>analyse({...base,...f},[p],Date.parse('2027-01-02')).leads.length;
 assert.equal(hit({county:'Sibiu'}),1);assert.equal(hit({county:'Cluj'}),0);assert.equal(hit({county:'Sibiu',size:'large'}),0);assert.equal(hit({}),0,'an unknown county is not a match');assert.match(p.demand,/mai mult decât bugetul/);
 const fish=asProgramme({code:'PAP/1',programme:'Program pentru Acvacultură și Pescuit',title:'Investiții în acvacultură-APELUL 4',closes:'2027-01-31 17:00',seen_at:1}),f=c=>analyse({form:'srl',trouble:'no',...c},[fish],Date.parse('2027-01-02')).leads.length;assert.deepEqual([f({caen:'0322'}),f({caen:'4711'}),f({})],[1,0,0]);
 assert.equal(euLead({id:'1',title:'Open call for SMEs',project:'X',closes:'2027-03-01'}).alert,false);assert.deepEqual(euLead({id:'1',title:'AI for SMEs',project:'X',closes:'2027-03-01'}).rules.at(-1).in,['digital']);
});
test('every checked programme says who to call and ends with filing',()=>{
 for(const p of PROGRAMMES){const c=contactFor(p),s=stepsFor(p,'Plan');assert(c.name&&/^https:\/\//.test(c.url),p.id);assert(c.phone||c.email||c.note||c.url);assert.equal(s[0].contact.name,c.name);assert.equal(s.at(-2).title,'Depune cererea');assert.match(s.at(-2).items[0],/^Termen: /)}
});
test('the daily round finds a call, matches firms, alerts once and shows a colleague only their firm',{timeout:90000},async()=>{
 const cab=await openCabinet();try{
  const s=await seedCabinet(cab),{json,post,DB}=cab,firm=s.clients[0].id;let clock=Math.floor(Date.parse('2027-01-02T01:00:00Z')/1000);
  const h={now:()=>clock,all:async(e,q,...a)=>(await DB.prepare(q).bind(...a).all()).results,first:(e,q,...a)=>DB.prepare(q).bind(...a).first(),run:(e,q,...a)=>DB.prepare(q).bind(...a).run(),sql:(e,q,...a)=>DB.prepare(q).bind(...a)},env={...cab.env,DB};
  assert((await DB.prepare('SELECT count(*) n FROM national_calls').first()).n>=30,'the list starts with what was open on the day it was built');
  await DB.prepare('DELETE FROM national_calls').run();let rows=[row('Program Regional Centru',DIGITAL,'PRC/1059'),row('Program Regional Centru','Școli pentru viitor','PRC/2')],status=200;const cookies=[];
  const fetcher=async(u,o)=>{cookies.push(o.headers.Cookie||'');if(status!==200)return new Response('',{status});u=String(u);if(u.includes('detaliu-apel'))return new Response('Status: DESCHIS (02.12.2026 12:00:00 / 02.12.2030 12:00:00)');return new Response('<table>'+(u.endsWith('Centru')?rows.join(''):row('Program Altul','Altceva','X/12'))+'</table>',{headers:{'Set-Cookie':'S=1; path=/'}})};
  assert.deepEqual(await refreshNational(env,h,fetcher,1),{total:PARTS[1].length,failed:0});assert(cookies.includes('S=1'));assert.deepEqual((await nationalPrograms(env,h)).map(p=>p.id),['ro:PRC/1059']);
  status=503;assert.equal((await refreshNational(env,h,fetcher,1)).failed,5);assert.equal((await nationalPrograms(env,h)).length,1,'an outage removes nothing');status=200;
  const fresh=async()=>(await json('/notifications',{cookie:s.owner})).items.filter(i=>i.id.startsWith('fund'));
  await scanAllFirms(env,h);assert.equal((await fresh()).length,0);
  let d=await json('/funding?client='+firm,{cookie:s.owner});await DB.prepare("INSERT INTO funding_facts(workspace_id,client_id,facts,revision,updated_by) SELECT workspace_id,id,?,1,(SELECT id FROM users WHERE username='contabil') FROM clients WHERE id=?").bind(JSON.stringify({form:'srl',county:'Sibiu',size:'micro',trouble:'no',digital:'yes'}),firm).run();
  clock+=86400;await scanAllFirms(env,h);let n=await fresh();assert.equal(n.length,1);assert.match(n[0].title,/DEMO CLIENT SRL · 1 finanțare nouă/);assert.match(n[0].text,/de verificat/);assert.equal(n[0].client,firm);
  clock+=86400;await scanAllFirms(env,h);assert.equal((await fresh())[0].id,n[0].id,'the same match is not a new alert');
  assert.equal((await json('/notifications',{cookie:s.foreign})).items.filter(i=>i.id.startsWith('fund')).length,0);
  d=await json('/funding?client='+firm,{cookie:s.owner});assert.deepEqual([d.leads,d.fresh],[['ro:PRC/1059'],['ro:PRC/1059']]);const p=d.programmes.find(x=>x.id==='ro:PRC/1059');assert.equal(p.steps[0].title,'Întreabă și confirmă');assert(p.why.includes('Sibiu'));
  assert.equal((await fresh()).length,0,'opened, so no longer news');clock+=86400;await scanAllFirms(env,h);assert.equal((await fresh()).length,0);
  const list=await json('/funding',{cookie:s.owner});assert.equal(list.catalogue.find(x=>x.id==='ro:PRC/1059').firms,1);
  // A call that left the list stops matching, but a file already started stays open.
  const o=await post('/funding/open',{client:firm,programme:'ro:PRC/1059'},s.owner,201);await post('/funding/open',{client:s.clients[1].id,programme:'ro:PRC/1059'},s.owner,400);
  clock+=86400;rows=[row('Program Regional Centru','Școli pentru viitor','PRC/2')];await refreshNational(env,h,fetcher,1);assert.equal((await nationalPrograms(env,h)).length,0);
  await DB.prepare("UPDATE national_calls SET closes='2020-01-01 10:00'").run();d=await json('/funding?client='+firm,{cookie:s.owner});assert.equal(d.leads.length,0);assert(d.programmes.some(x=>x.id==='ro:PRC/1059'));assert.equal(d.cases[0].id,o.case);
  await DB.prepare("UPDATE national_calls SET closes='2030-01-01 10:00'").run();
  const invite=await post('/team/invite',{email:'coleg@example.invalid',client_ids:[firm],confirm:true},s.owner,201),staff=await cab.enter('/team/redeem',{code:new URL(invite.link).hash.split('=')[1],username:'coleg',name:'Ion Coleg',password:PASSWORD,password_confirmation:PASSWORD},'192.0.2.40');
  const mine=(await json('/staff/funding?client='+firm,{cookie:staff})).rows;assert.equal(mine.length,1);assert.equal(mine[0].lead,true);assert(mine[0].steps.length>5);
  await json('/staff/funding?client='+s.clients[1].id,{cookie:staff,code:404});await json('/funding?client='+firm,{cookie:staff,code:403});await json('/staff/funding?client='+firm,{cookie:s.client,code:403});
 }finally{await cab.close()}
});
