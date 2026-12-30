import test from 'node:test';import assert from 'node:assert/strict';
import {openCabinet,seedCabinet} from './support/cabinet.js';import {accountingDay} from '../src/workflow.js';
import {boardHTML} from '../src/today-board-ui.js';
test('an SPV notice reaches the daily list until its answer and proof are recorded',{timeout:90000},async()=>{
 const cab=await openCabinet();try{
  const s=await seedCabinet(cab),{json,post}=cab,today=accountingDay(),board=async(who=s.owner)=>(await json('/daily-alerts?mode=board',{cookie:who})).rows.filter(x=>x.kind==='notice');
  const client=(await json('/clients',{cookie:s.owner})).clients[0].id,tracking={owner:'COLEG-1',communicated:null,communication_proof:null,deadline:null,response:null,receipt:null};
  const data={reference:'SPV-100',observed_date:today,source_document_id:null,source_hash:null,note:'Pas',follow_up_date:null,review_date:null,expiry_date:null,outcome:'pending',tracking};
  let r=(await post('/fiscal-account-evidence',{client,mode:'notice',data,confirm:true},s.owner,201)).record;
  let [x]=await board();assert.equal(x.due,null);assert.equal(x.priority,4);assert.deepEqual(await board(s.foreign),[]);
  // A closed state without a verified deadline is refused.
  await post('/fiscal-account-evidence/'+r.id+'/revision',{client,revision:1,data:{...data,outcome:'closed'},confirm:true},s.owner,400);
  const revise=async(change,outcome='pending')=>{r=(await post('/fiscal-account-evidence/'+r.id+'/revision',{client,revision:r.revision,data:{...data,outcome,tracking:{...tracking,communicated:today,communication_proof:'CONF-1',deadline:today,...change}},confirm:true},s.owner,201)).record};
  await revise({});[x]=await board();assert.equal(x.due,today);assert.equal(x.priority,2);
  assert.match(boardHTML({counts:{all:1},filter:'all',size:16,page:0,today,rows:[x]}),/Vezi notificarea/);
  const alerts=await json('/daily-alerts',{cookie:s.owner});assert.ok(alerts.rows.some(a=>a.kind==='notice'&&a.due===today));
  await revise({response:'R-1'});assert.equal((await board())[0].state,'answered');
  await revise({response:'R-1',receipt:'REC-1'},'closed');assert.deepEqual(await board(),[]);
 }finally{await cab.close()}
});
