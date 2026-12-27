import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardSummary,workflowNext,greetingName} from '../src/dashboard.js';
test('dashboard counts true workflow state, not unsupported exports',()=>{
 const s=dashboardSummary([{status:'review'},{status:'approved',kind:'invoice',data:{currency:'RON'}},{status:'approved',kind:'z',data:{currency:'RON'}},{status:'approved',kind:'invoice',data:{currency:'EUR'}},{status:'exported'},{status:'rejected'}],[{}]);
 assert.deepEqual({...s},{review:1,approved:3,exported:1,rejected:1,ready:1,total:6,clients:1,completed:4,completion:67,capped:false});
 assert.equal(workflowNext(s).action,'filter:review');
});
test('empty cabinet prioritizes adding a client rather than fake data',()=>{
 const s=dashboardSummary([],[]);assert.equal(s.completion,0);assert.equal(workflowNext(s).action,'client-add');
 assert.equal(workflowNext(dashboardSummary([{status:'approved',kind:'invoice',data:{currency:'RON'}}],[{}])).action,'nav:exports');
});

test('Romanian greeting uses given name after family name',()=>{assert.equal(greetingName('Ionescu Andrei'),'Andrei');assert.equal(greetingName('  Ionescu   Ana Maria  '),'Ana');assert.equal(greetingName('Ioana'),'Ioana');assert.equal(greetingName(''),'contabil')});
