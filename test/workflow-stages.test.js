import test from 'node:test';
import assert from 'node:assert/strict';
import {WORKSPACE_SECTIONS,routeAction} from '../src/workspace-navigation.js';
import {PRESET_IDS,presetSections} from '../src/workspace-presets.js';
import {WORKFLOW_STAGES,stageGroups,homeRoutes,relatedRoutes} from '../src/workflow-stages.js';
test('all canonical tools appear exactly once in an explicit workflow stage; no fallback',()=>{
 assert.deepEqual(new Set(Object.keys(WORKFLOW_STAGES)),new Set(WORKSPACE_SECTIONS.map(g=>g.id)));
 for(const g of WORKSPACE_SECTIONS){
  const stages=stageGroups(g);assert(stages.length);
  assert(!stages.some(s=>s.title==='Alte instrumente'),g.id);
  const routes=stages.flatMap(s=>s.items.map(i=>i[0]));
  assert.deepEqual(new Set(routes),new Set(g.items.map(i=>i[0])));assert.equal(routes.length,g.items.length);
  for(const [title,desc,ids] of WORKFLOW_STAGES[g.id]){assert(title&&desc);for(const id of ids.split(' '))assert(g.items.some(i=>i[0]===id),id)}
 }
});
test('curated stages preserve every preset tool and route labels; home actions and related routes are valid',()=>{
 for(const preset of PRESET_IDS){
  const current=presetSections(preset),flat=current.flatMap(g=>g.items);
  for(const group of current){const items=stageGroups(group).flatMap(s=>s.items);assert.deepEqual(new Set(items.map(i=>i[0])),new Set(group.items.map(i=>i[0])));assert.equal(items.length,group.items.length);for(const item of items)assert.deepEqual(item,group.items.find(i=>i[0]===item[0]))}
  for(const has of [false,true])for(const [route,title,description] of homeRoutes(preset,has)){assert(flat.some(i=>i[0]===route));assert(title&&description&&routeAction(route))}
  for(const item of WORKSPACE_SECTIONS.flatMap(g=>g.items)){const related=relatedRoutes(preset,item[0]);assert(related.length<=3);assert.equal(new Set(related.map(i=>i[0])).size,related.length);for(const i of related){assert(i[0]!==item[0]);assert(flat.some(x=>x[0]===i[0]))}}
 }
 assert.deepEqual(stageGroups({id:'constructor',items:[['unknown','doc','Title','Description']]}).map(x=>x.title),['Alte instrumente']);
 assert.deepEqual(relatedRoutes('law','none'),[]);
});
