import test from 'node:test';
import assert from 'node:assert/strict';
import {dashboardSummary,workflowNext,greetingName} from '../src/dashboard.js';
test('dashboard counts true workflow state, not unsupported exports',()=>{
 const s=dashboardSummary([{status:'review'},{status:'approved',kind:'invoice',data:{currency:'RON'}},{status:'approved',kind:'z',data:{currency:'RON'}},{status:'approved',kind:'invoice',data:{currency:'EUR'}},{status:'exported'},{status:'rejected'}],[{}]);
 assert.deepEqual({...s},{review:1,approved:3,exported:1,rejected:1,invalid:0,ready:1,total:6,clients:1,completed:4,completion:67,capped:false});
 assert.equal(workflowNext(s).action,'filter:review');
});
test('empty cabinet prioritizes adding a client rather than fake data',()=>{
 const s=dashboardSummary([],[]);assert.equal(s.completion,0);assert.equal(workflowNext(s).action,'client-add');
 assert.equal(workflowNext(dashboardSummary([{status:'approved',kind:'invoice',data:{currency:'RON'}}],[{}])).action,'nav:exports');
});

test('Romanian greeting uses given name after family name',()=>{assert.equal(greetingName('Ionescu Andrei'),'Andrei');assert.equal(greetingName('  Ionescu   Ana Maria  '),'Ana');assert.equal(greetingName('Ioana'),'Ioana');assert.equal(greetingName(''),'contabil')});

test('damaged rows are not counted as ready or completed',()=>{const s=dashboardSummary([{status:'approved',kind:'invoice',data_issue:'invalid_json',data:null},{status:'exported',data_issue:'invalid_json'},{status:'review'}],[{}]);assert.equal(s.invalid,2);assert.equal(s.completed,0);assert.equal(s.ready,0);assert.equal(workflowNext(s).action,'filter:invalid')});
