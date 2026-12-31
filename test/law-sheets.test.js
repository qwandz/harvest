import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {getFiscalNews} from '../src/public-intelligence.js';
import {briefingHTML} from '../src/briefing-ui.js';
import {sheetLine} from '../src/law-sheets-ui.js';
import {accountingDay} from '../src/workflow.js';
import {openCabinet,seedCabinet} from './support/cabinet.js';
const now=Date.parse('2026-12-31T10:00:00Z')/1000;
function cache(){const db=new DatabaseSync(':memory:');db.exec(readFileSync(new URL('../migrations/0038_public_intelligence.sql',import.meta.url),'utf8')+';ALTER TABLE public_intelligence_cache ADD COLUMN reason TEXT;');return {prepare:sql=>({bind:(...a)=>({first:async()=>db.prepare(sql).get(...a)??null,run:async()=>db.prepare(sql).run(...a)})})}}
const rss=(link,title)=>'<?xml version="1.0"?><rss version="2.0"><channel><title>x</title><item><title>'+title+'</title><link>'+link+'</link><pubDate>Wed, 30 Dec 2026 10:00:00 +0200</pubDate></item></channel></rss>';
test('one channel down or changed leaves the other nine readable and says which problem it is',async()=>{
 const r=await getFiscalNews(cache(),{now,fetcher:async url=>{
  if(url.includes('canal=legislatie'))throw Error('timeout');if(url.includes('canal=calendar'))return new Response('<html><body>pagină nouă</body></html>');
  const u=new URL(url);return new Response(rss('https://'+u.hostname+'/tva-'+(u.searchParams.get('canal')||'x'),'Modificări TVA '+url.slice(-12).replace(/[^a-z]/g,'')))}});
 const by=Object.fromEntries(r.sources.map(s=>[s.id,s]));assert.equal(r.sources.length,10);
 assert.deepEqual([by.legislatie.problem,by.calendar.problem,by.noutati.problem],['network','format',null]);assert(by.legislatie.checkedAt);assert.equal(by.legislatie.successAt,null);
 assert.equal(r.sources.filter(s=>s.status==='ok').length,8);assert(r.items.some(i=>i.sourceId==='ghiduri'));
 const html=briefingHTML(r,new Set(),{now:new Date(now*1000),channel:'ghiduri'});assert.match(html,/Formatul sursei s-a schimbat/);assert.match(html,/Sursa nu a răspuns/);assert.equal(html.match(/<article class="panel briefing-item/g).length,1);
});
test('only a published act sets a date; a draft cannot put a deadline on a client',{timeout:90000},async()=>{
 const c=await openCabinet();try{
  const s=await seedCabinet(c),url='https://www.anaf.ro/stire-1',due=new Date(Date.parse(accountingDay())+40*86400000).toISOString().slice(0,10),base={url,title:'Modificări privind TVA',version:0,confirm:true,taxpayers:'Plătitori de TVA',action:'Verifică profilul firmei',status:'draft'};
  const save=(x,code)=>c.post('/law-sheets',{...base,...x},s.owner,code),task=code=>c.post('/news-tasks',{title:base.title,url,clients:[s.clients[0].id],due_date:due,confirm:true},s.owner,code);
  await save({confirm:false},400);await save({applies:'2027-01-01'},400);await save({status:'published'},400);await save({},201);await task(400);await save({},409);
  const law={version:1,status:'published',act:'Legea 12/2027',gazette:'10/2027',official_url:'https://monitoruloficial.ro/x',article:'art. 291',published:'2027-01-05',applies:'2027-02-01',reviewer:'Ana'};
  await save({...law,official_url:'https://exemplu.ro/x'},400);await save(law,201);await task(201);
  const [sheet]=(await c.json('/law-sheets',{cookie:s.owner})).sheets;assert.equal(sheet.version,2);assert.match(sheetLine(sheet),/^Publicat oficial · se aplică din 01\.02\.2027 · Plătitori de TVA · autor .+ · revizor Ana$/);assert.equal(sheetLine(null),'Necesită lectură');
  await assert.rejects(c.DB.prepare("UPDATE law_sheets SET action='alta'").run(),/law_sheet_fixed/);await c.json('/law-sheets',{cookie:s.client,code:403});
  // A title that says draft is refused even when nobody wrote a sheet.
  await c.post('/news-tasks',{title:'Proiect de ordin privind TVA',url:url+'2',clients:[s.clients[0].id],due_date:due,confirm:true},s.owner,400);
 }finally{await c.close()}
});
