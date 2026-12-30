import test from 'node:test';
import assert from 'node:assert/strict';
import {fiscalEvidenceInput} from '../src/fiscal-account-evidence.js';
import {trackingHTML} from '../src/fiscal-account-evidence-ui.js';

const base={reference:'REF-1',observed_date:'2026-11-01',source_document_id:null,source_hash:null,note:''};
test('SPV message requires evidence for communication and a known deadline plus a response and receipt for closure',()=>{
 const notice={...base,follow_up_date:null,review_date:null,expiry_date:null,outcome:'pending'};
 const tracking={owner:'EC-2',communicated:null,communication_proof:null,deadline:null,response:null,receipt:null};
 const read=(x,outcome='pending')=>fiscalEvidenceInput('notice',{...notice,outcome,tracking:{...tracking,...x}},'2026-12-01').tracking;
 assert.match(trackingHTML('notice',read({})),/Termen de verificat/);
 assert.throws(()=>read({},'reviewed'));assert.throws(()=>read({owner:''}));
 assert.throws(()=>read({communicated:'2026-11-01'}));
 assert.throws(()=>read({communication_proof:'PR-2'}));
 const known={communicated:'2026-11-01',communication_proof:'PR-2',deadline:'2026-12-02'};
 assert.throws(()=>read({...known,deadline:'2026-10-01'}));
 assert.throws(()=>read(known,'closed'));
 const closed=read({...known,response:'R-3',receipt:'ACK-7'},'closed');
 assert.match(trackingHTML('notice',closed),/ACK-7/);
 assert.throws(()=>read({...known,receipt:'ACK-7'}));
 assert.throws(()=>read({...known,communicated:'2026-12-02'}));
});
test('separate debt, payment and confirmed allocation in exact bani, without treating missing amounts as zero',()=>{
 const amounts={...base,external_reference:'R-1',local_reference:'L-1',external_amount:'0',local_amount:'0'};
 for(const mode of ['rol','treasury']){
  const read=(changes={})=>fiscalEvidenceInput(mode,{...amounts,tracking:{obligation:'100,01',paid:'50',allocated:null,allocation_proof:null,...changes}},'2026-12-01').tracking;
  assert.equal(read().balance,null);assert.match(trackingHTML(mode,read()),/neconfirmată/);
  const x=read({allocated:'45,01',allocation_proof:'EXT-1'});
  assert.equal(x.balance,5500);assert.equal(x.unallocated,499);assert.match(trackingHTML(mode,x),/Sold deschis/);
  assert.equal(read({paid:'110',allocated:'100.01',allocation_proof:'EXT-1'}).balance,0);
  assert.throws(()=>read({allocated:'50'}));assert.throws(()=>read({paid:'-1'}));
  assert.throws(()=>read({allocated:'51',allocation_proof:'EXT-2'}));
  assert.throws(()=>read({allocated:'00.001',allocation_proof:'EXT-2'}));
 }
});
