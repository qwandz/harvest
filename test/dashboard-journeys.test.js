import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {WORKSPACE_SECTIONS} from '../src/workspace-navigation.js';
import {everydaySections} from '../src/everyday-navigation.js';
import {JOURNEY_CATALOG,ROUTE_GUIDANCE,journeyGuide,routeAudit,taskGroupHTML} from '../src/dashboard-journeys.js';

test('each actual dashboard tool and action has actionable route guidance and a valid companion',()=>{
 const expected=new Set([...WORKSPACE_SECTIONS.flatMap(g=>g.items.map(i=>i[0])),'accountant-control']);
 assert.deepEqual(new Set(JOURNEY_CATALOG.keys()),expected);assert.deepEqual(new Set(Object.keys(ROUTE_GUIDANCE)),expected);assert.equal(routeAudit().length,132);
 for(const [id,g] of Object.entries(ROUTE_GUIDANCE)){
  assert(g.start.length>20&&g.finish.length>20,id);assert(JOURNEY_CATALOG.has(g.next),id);assert.notEqual(id,g.next);
  assert.match(journeyGuide(id,()=>'<svg/>',{back:'home',backLabel:'Acasă'}),/Cum lucrez aici\?.*Începe aici.*Verifică înainte de finalizare/);
  assert(!g.start.includes('automat aprobat'));
 }
 assert.equal(journeyGuide('unknown'), '');
});
test('guide never emits mutation, auto-confirmation or unsanitized company values',()=>{
 const html=journeyGuide('documents',()=>'',{back:'clients',backLabel:'<img>',firm:'<UUID>',firmName:'<script>'});
 assert(html.includes('href="#view=clients&amp;firm=%3CUUID%3E"'));
 assert(html.includes('&lt;script&gt;')&&html.includes('&lt;img&gt;'));assert(!html.includes('<script>')&&!html.includes('<img>'));
 assert(html.includes('data-act="nav:exports"'));assert(html.includes('Nu se transferă date sau aprobări automat'));
 assert(!html.includes('data-act="approve'));
});
test('every category exposes its actual leaf tools directly; no unverified new routes',()=>{
 for(const preset of ['accountant','law','business']) for(const section of everydaySections(preset)){
  for(const topic of section.topics){
   const html=taskGroupHTML(topic,()=>'',{index:0,lead:true});
   for(const [route] of topic.items){
    const action=route.startsWith('!')?route.slice(1):'nav:'+route;assert(html.includes('data-act="'+action+'"'),route);
   }
   assert(!html.includes('nav:topic-'));
  }
 }
});
test('core views retain original action wiring and progressive states',()=>{
 const source=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
 assert(source.includes("button('nav:accountant-activity','Activitatea mea'"));assert(source.includes('id="client-activity-home"'));assert(source.includes('id="recent-firms-home"'));
 assert(source.includes('firmWorkspaceHTML'));assert(source.includes('function scopeDocs(){'));assert(source.includes('S.filter===\'invalid\'?!!d.data_issue'));
 assert(source.includes('ux-approved-evidence')&&source.includes('id="approved-doc-evidence"'));
 assert(source.includes('id="work-client"')||source.includes("select('work-client'"));
 assert(source.includes('Sarcini din toate firmele'));assert(source.includes('mountFirmWorkspaceSummary'));
 assert(source.includes('document-lifecycle:'));assert(source.includes("button('review:'"));
});

test('legacy assets, stock, commercial and taxi require intentional company selection before loading',()=>{
 const source=readFileSync(new URL('../src/app.js',import.meta.url),'utf8');
 for(const [loader,view] of [['loadAssets','assetView'],['loadStock','stockView'],['loadCommercial','commercialView'],['loadTaxi','taxiView']]){
  const start=source.indexOf('async function '+loader+'('),end=source.indexOf('function '+view+'(){',start),body=source.slice(start,end);
  assert(body.includes("?client:''"),loader);assert(!body.includes("S.clients[0]?.id"),loader);
  const viewBody=source.slice(end,end+2500);assert(viewBody.includes("[['','Alege firma'],...clientOptions()]"),view);
 }
 assert(source.includes('Schimbă bunul ·'));assert(source.includes('stock-history-disclosure'));assert(source.includes('Date comerciale reutilizabile'));assert(source.includes('Dosarul pe pași'));
});
