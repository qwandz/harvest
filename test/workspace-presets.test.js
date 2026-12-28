import test from 'node:test';import assert from 'node:assert/strict';
import {WORKSPACE_SECTIONS,DASHBOARD_NAV,routeAction,workspaceSection} from '../src/workspace-navigation.js';
import {DEFAULT_PRESET,PRESET_IDS,WORKSPACE_PRESETS,PRESET_TOOL_COUNT,normalizePreset,getWorkspacePreset,presetSections,presetNavigation,presetSection} from '../src/workspace-presets.js';

const allItems=WORKSPACE_SECTIONS.flatMap(g=>g.items);
const allRoutes=allItems.map(i=>i[0]);
test('accountant is the exact existing default and unknown presets do not alter navigation',()=>{
 assert.equal(DEFAULT_PRESET,'accountant');
 assert.deepEqual(PRESET_IDS,['accountant','law','business']);
 for(const value of [undefined,null,'','LAW','unknown',{},42,'accountant']){
  assert.equal(normalizePreset(value),'accountant');assert.equal(getWorkspacePreset(value),WORKSPACE_PRESETS.accountant);
  assert.strictEqual(presetSections(value),WORKSPACE_SECTIONS);assert.strictEqual(presetNavigation(value),DASHBOARD_NAV);
 }
 assert.equal(PRESET_TOOL_COUNT,allRoutes.length);
 assert.equal(new Set(allRoutes).size,allRoutes.length);
});
test('law and business presets are coherent, different, and use only real unique original tool tuples',()=>{
 const results={};
 for(const preset of ['law','business']){
  const sections=presetSections(preset),nav=presetNavigation(preset);
  const routes=sections.flatMap(g=>g.items.map(i=>i[0]));
  results[preset]=routes;
  assert(routes.length>0&&routes.length<allRoutes.length);
  assert.equal(new Set(routes).size,routes.length);
  assert.equal(new Set(sections.map(g=>g.id)).size,sections.length);
  assert.equal(new Set(nav.map(n=>n[0])).size,nav.length);
  assert.equal(nav[0][0],'home');
  for(const group of sections){
   const original=WORKSPACE_SECTIONS.find(g=>g.id===group.id);assert(original);
   assert.equal(group.icon,original.icon);assert.equal(group.tone,original.tone);
   assert(nav.some(x=>x[0]===group.id));
   assert.equal(presetSection(preset,group.id).id,group.id);
   for(const item of group.items){
    const originalItem=original.items.find(x=>x[0]===item[0]);if(preset==='law'&&item[0]==='work')assert.deepEqual(item,[originalItem[0],originalItem[1],'Sarcini și dosare lunare',originalItem[3]]);else assert.deepEqual(item,originalItem);
    assert.equal(presetSection(preset,item[0]).id,group.id);
    assert.equal(nav.some(x=>x[0]===item[0]),!item[0].startsWith('!'));
   }
  }
 }
 assert.notDeepEqual(results.law,results.business);
 assert(results.law.includes('practice-worklog'));assert(results.law.includes('archive'));assert(results.law.includes('!reminders-open'));assert(!results.law.includes('stock-recipes'));
 assert(results.business.includes('stock-recipes'));assert(results.business.includes('stock-replenishment'));assert(results.business.includes('tracker'));
 assert.equal(presetSections('law')[0].id,'space-clients');assert.equal(presetSections('business')[0].id,'space-accounting');
 assert.match(WORKSPACE_PRESETS.law.homeDescription,/Nu este registru profesional/);
 assert.match(WORKSPACE_PRESETS.business.homeDescription,/fără emitere fiscală/);
});
test('explicit all-tools view preserves every original group, route and modal action exactly once',()=>{
 for(const preset of PRESET_IDS){
  assert.strictEqual(presetSections(preset,true),WORKSPACE_SECTIONS);
  assert.strictEqual(presetNavigation(preset,true),DASHBOARD_NAV);
  const full=presetSections(preset,true).flatMap(g=>g.items.map(i=>i[0]));
  assert.deepEqual(full,allRoutes);
  assert.equal(new Set(full).size,full.length);
  for(const g of WORKSPACE_SECTIONS){assert.strictEqual(presetSection(preset,g.id,true),g);for(const i of g.items)assert.strictEqual(presetSection(preset,i[0],true),g);}
 }
 // A non-curated route remains valid for deep links; this is presentation
 // only, and must never turn preset choices into authorization checks.
 assert.strictEqual(presetSection('law','stock-recipes'),workspaceSection('stock-recipes'));
 assert.strictEqual(presetSection('business','taxi-desk'),workspaceSection('taxi-desk'));
 assert.strictEqual(presetSection('law','!reminders-open',true),workspaceSection('!reminders-open'));
 assert.equal(presetSection('law','not-a-module'),undefined);
});
test('recommendations use actual existing actions, without duplicating or mutating original navigation',()=>{
 const original=JSON.stringify(WORKSPACE_SECTIONS);
 for(const id of PRESET_IDS){
  const p=getWorkspacePreset(id),curated=presetSections(id).flatMap(g=>g.items.map(i=>i[0]));
  assert.equal(p.id,id);for(const key of ['title','shortLabel','description','homeTitle','homeDescription'])assert.equal(typeof p[key],'string');
  assert.equal(new Set(p.recommended.map(r=>r.route)).size,p.recommended.length);
  for(const rec of p.recommended){
   assert(curated.includes(rec.route));assert(allRoutes.includes(rec.route));assert.equal(rec.action,routeAction(rec.route));assert.equal(rec.icon,allItems.find(i=>i[0]===rec.route)[1]);
   assert(rec.label&&rec.description);
  }
 }
 const law=presetSections('law');law[0].title='changed';law[0].items[0][2]='changed';
 assert.equal(JSON.stringify(WORKSPACE_SECTIONS),original);
 assert.notEqual(presetSections('law')[0].title,'changed');
 assert.equal(getWorkspacePreset('law').title,'Cabinet de avocatură');assert.equal(getWorkspacePreset('law').shortLabel,'Avocatură');assert.equal(getWorkspacePreset('law').recommended[0].route,'documents');assert(getWorkspacePreset('business').recommended.some(r=>r.route==='bank'));assert(getWorkspacePreset('business').recommended.some(r=>r.route==='invoice-evidence'));
 assert.equal(getWorkspacePreset('law').recommended.find(r=>r.route==='!reminders-open').action,'reminders-open');
});
