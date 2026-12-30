import test from 'node:test';
import assert from 'node:assert/strict';
import {syncInvoices,reportView} from '../src/anaf-sync.js';

const messages=Array.from({length:45},(_,i)=>({id:String(i+1),tip:i%2?'FACTURĂ PRIMITĂ':'FACTURA TRIMISA'}));
test('45 messages in 20/20/5 with exact directions and final state',async()=>{
 const existing=new Set(),download=async id=>{existing.add(id);return {duplicate:false}};
 let previous;
 for(const [imported,remaining] of [[20,25],[20,5],[5,0]]){
  previous=await syncInvoices({messages,existing,previous,download});
  assert.equal(previous.imported,imported);assert.equal(previous.remaining,remaining);
  assert.equal(previous.complete,remaining===0);
  assert.deepEqual(previous.directions,{received:22,sent:23});
 }
 assert.equal(existing.size,45);
});
test('20 errors do not starve later invoices; retries must be selected and listed',async()=>{
 const existing=new Set();
 let previous;
 for(let i=0;i<3;i++)previous=await syncInvoices({messages,existing,previous,download:async id=>{
  if(Number(id)<=20)throw Error('bad zip');existing.add(id);return {duplicate:false};
 }});
 assert.equal(existing.size,25);assert.equal(previous.failed.length,20);
 const seen=[];
 const r=await syncInvoices({messages,existing,previous,retry:['1','7','404'],download:async id=>{seen.push(id);return {duplicate:true}}});
 assert.deepEqual(seen,['1','7']);assert.equal(r.failed.length,18);assert.equal(reportView(r).skipped,27);
 assert.equal(r.complete,false);
});
test('fresh authorization and invalid identifiers fail closed',async()=>{
 await assert.rejects(syncInvoices({messages,existing:new Set(),download:async()=>{throw Object.assign(Error('access'),{httpStatus:403})}}));
 const r=await syncInvoices({messages:[{tip:'FACTURA PRIMITA',id:'invalid'}],existing:new Set()});
 assert.equal(r.invalid,1);assert.equal(r.complete,false);
});

test('incoming and outgoing reconcile separately including selected failures and duplicates',async()=>{
 const r=await syncInvoices({messages,existing:new Set(['1']),download:async(id,x,direction)=>{
  assert.equal(direction,Number(id)%2?'sent':'received');
  if(id==='3')throw Error('ZIP');
  return {duplicate:id==='2'};
 }});
 assert.deepEqual(r.breakdown.sent,{total:23,skipped:1,errors:1,imported:9,remaining:12});
 assert.deepEqual(r.breakdown.received,{total:22,skipped:1,errors:0,imported:9,remaining:12});
});
test('a changed connection or rejected refresh stops subsequent downloads',async()=>{
 for(const reason of [{accessChanged:true},{anafAuthReason:'token_http',httpStatus:400}]){
  let attempts=0;
  await assert.rejects(syncInvoices({messages,existing:new Set(),download:async()=>{attempts++;throw Object.assign(Error('stop'),reason)}}));
  assert.equal(attempts,1);
 }
});
test('a gap starts at the previous complete list and ends at the new window',async()=>{
 const {windowReview}=await import('../src/anaf-sync.js');
 assert.equal(windowReview({},7,'2027-01-10'),null);
 assert.equal(windowReview({lastComplete:'2027-01-04'},7,'2027-01-10'),null);
 assert.deepEqual(windowReview({lastComplete:'2026-12-31'},7,'2027-01-10'),{from:'2026-12-31T00:00:00.000Z',to:'2027-01-03T00:00:00.000Z'});
});
