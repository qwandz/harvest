import test from 'node:test';
import assert from 'node:assert/strict';
import {commerceWorkflowRoutes,commerceWorkflowHTML} from '../src/commerce-workflow-ui.js';
import {WORKSPACE_SECTIONS} from '../src/workspace-navigation.js';
import {mountStockCounts} from '../src/stock-counts-ui.js';
import {mountStockRecipes} from '../src/stock-recipes-ui.js';

test('every local commerce workflow belongs to a real catalog route and has exactly one active accessible step',()=>{
 const routes=new Set(WORKSPACE_SECTIONS.flatMap(s=>s.items.map(([id])=>id)));
 assert.equal(commerceWorkflowRoutes.length,29);
 for(const route of commerceWorkflowRoutes){
  assert.ok(routes.has(route),route);
  for(const stage of [1,2,3]){
   const html=commerceWorkflowHTML(route,stage);
   assert.equal((html.match(/aria-current="step"/g)||[]).length,1,route);
   assert.equal((html.match(/data-completed="true"/g)||[]).length,stage-1,route);
   assert.match(html,/role="status"/);
   assert.match(html,/Alege contextul/);
   assert.match(html,/Verifică și consultă/);
  }
 }
 assert.equal(commerceWorkflowHTML('unknown',1),'');
 assert.doesNotMatch(commerceWorkflowHTML('stock-counts',1,'<script>x</script>'),/<script>/);
});

test('stock count and recipe mounts do not preselect or read an unconfirmed firm',async()=>{
 for(const mount of [mountStockCounts,mountStockRecipes]){
  const events=new Set();
  const root={isConnected:true,innerHTML:'',addEventListener(event){events.add(event)},removeEventListener(event){events.delete(event)}};
  let read=0,write=0;
  const dispose=mount(root,{clients:[{id:'firm-1',name:'First firm',cui:'123'},{id:'firm-2',name:'Second firm',cui:'456'}],api:async()=>{read++;return{}},post:async()=>{write++;return{}}});
  await new Promise(resolve=>setTimeout(resolve,0));
  assert.equal(read,0);
  assert.equal(write,0);
  assert.match(root.innerHTML,/Alege firma/);
  assert.doesNotMatch(root.innerHTML,/value="firm-1" selected/);
  assert.doesNotMatch(root.innerHTML,/id="count-create"|id="recipe-edit-form"/);
  dispose();
  assert.equal(events.size,0);
 }
});
