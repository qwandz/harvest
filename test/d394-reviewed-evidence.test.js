import test from 'node:test';
import assert from 'node:assert/strict';
import {d394Candidates,d394Review,D394_RATE_SOURCE} from '../src/d394-reviewed-evidence.js';
import {d394CSV} from '../src/d394-reviewed-ui.js';
const id=n=>String(n).padStart(8,'0')+'-1111-1111-1111-111111111111';
const line=(rate,net_cents,vat_cents)=>({rate,net_cents,vat_cents});
const invoice=(n,lines,override={})=>({id:id(n),number:'INV-'+n,date:'2026-12-20',direction:'sale',party_id:'RO:1234',currency:'RON',rate_lines:lines,source_stamp:'fixture',...override});
const source=(included,excluded=[])=>({included,excluded,matched:included.length+excluded.length,over_limit:false});
test('ordinary D394 evidence groups by partner, direction and observed rate with one invoice counted per rate',()=>{
 const p=d394Candidates(source([invoice(1,[line('21',1000,210),line('21.0',1000,210),line('11',1000,110)]),invoice(2,[line('21',1000,210)]),invoice(3,[line('21',1000,210)],{direction:'purchase'})]));
 assert.equal(p.candidates.length,3);const r=d394Review(p,[id(1),id(2),id(3)]);
 assert.equal(r.partial,false);assert.equal(r.rows.length,3);
 const a=r.rows.find(x=>x.direction==='sale'&&x.rate===21);assert.equal(a.local.count,2);assert.equal(a.local.net_cents,3000);assert.equal(a.local.vat_cents,630);assert.deepEqual(a.local.source_ids,[id(1),id(2)]);
 const control=r.rows.map(x=>({direction:x.direction,party_id:x.party_id,rate:x.rate,count:x.local.count,net_cents:x.local.net_cents,vat_cents:x.local.vat_cents}));
 control[0].net_cents++;const result=d394Review(p,[id(1),id(2),id(3)],control);assert.equal(result.rows.filter(x=>x.comparison==='different').length,1);assert.equal(result.rows.filter(x=>x.comparison==='equal').length,2);
 assert.equal(D394_RATE_SOURCE.annex_sha256.length,64);
 assert.match(d394CSV({report_period:'2026-12',official_validation:'not_run',source_hash:'a'.repeat(64),review:result}),/3000|30,00/);
});
test('exclusions are explicit and partial control never compares complete totals',()=>{
 const p=d394Candidates(source([invoice(1,[line('21',999,210)]),invoice(2,[line('0',1000,0)]),invoice(3,[line(null,1000,210)]),invoice(4,[line('21',1000,210)],{currency:'EUR'}),invoice(5,[line('21',1000,210)],{party_id:'RO:1234567890123'}),invoice(6,[line('21',1000,210)],{source_stamp:null}),invoice(7,[line('21',1000,210)])],[{id:id(8),number:'x',date:null,reasons:['duplicate']}]));
 assert.equal(p.candidates.length,2);assert.equal(p.exceptions.length,6);
 const c={direction:'sale',party_id:'RO:1234',rate:21,count:1,net_cents:999,vat_cents:210};
 const r=d394Review(p,[id(1)],[c]);assert.equal(r.partial,true);assert.equal(r.unconfirmed_count,1);assert.equal(r.rows[0].differences,null);
 assert.throws(()=>d394Review(p,[id(2)]));assert.throws(()=>d394Review(p,[id(1),id(1)]));assert.throws(()=>d394Review(p,[]));assert.throws(()=>d394Review(p,[id(1)],[c,c]));
 assert.throws(()=>d394Review(p,[id(1)],[{...c,rate:0}]));
 assert.throws(()=>d394Review(p,[id(1)],[{...c,net_cents:0.001}]));
 assert.equal(d394Candidates({over_limit:true,matched:501}).over_limit,true);
});
test('snapshot populations and exact integer arithmetic fail closed',()=>{
 assert.throws(()=>d394Candidates({...source([invoice(1,[line('21',100,21)])]),matched:2}));
 assert.throws(()=>d394Candidates(source([invoice(1,[line('21',100,21)]),invoice(1,[line('21',100,21)])])));
 assert.throws(()=>d394Candidates(source([invoice(1,[line('21',Number.MAX_SAFE_INTEGER,21),line('21',1,1)])])));
});
