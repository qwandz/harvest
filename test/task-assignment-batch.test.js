import test from 'node:test';
import assert from 'node:assert/strict';
import {assignmentBatch,applyAssignments} from '../src/task-assignment-batch.js';
test('ten internal assignments retry only two unresolved revisions',async()=>{
 const rows=Array.from({length:10},(_,id)=>({id,client_id:'firm'+id,status:'open',revision:null,candidates:[{id:'staff'}]}));
 const batch=assignmentBatch(rows,rows.map(x=>x.id),'staff');
 const r=await applyAssignments(batch,async x=>{if([1,5].includes(x.target_id))throw Error('Conflict');return {revision:'saved'}},()=>true);
 assert.equal(r.completed.length,8);
 const ids=[];
 await applyAssignments(r.failed.map(x=>x.item),async x=>{ids.push(x.target_id);return {revision:'saved'}},()=>true);
 assert.deepEqual(ids,[1,5]);
 for(const patch of [{status:'done'},{candidates:[]},{assignee_user_id:'existing'},{candidates_over_limit:true}])
  assert.throws(()=>assignmentBatch([{...rows[0],...patch}],[0],'staff'));
 assert.equal(await applyAssignments(batch,()=>assert.fail(),()=>false),null);
});
