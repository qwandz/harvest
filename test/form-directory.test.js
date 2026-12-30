import assert from 'node:assert/strict';
import test from 'node:test';
import {covers} from '../src/fiscal-coverage.js';
import {formDirectory,coverageHTML} from '../src/form-directory.js';
import {DECLARATION_FORMS} from '../src/declaration-forms.js';
import {declarationsFor} from '../src/declaration-desk.js';
import {releases} from '../src/anaf-releases.js';
test('year boundary depends on reporting period, independently per operation',()=>{
 assert.equal(covers('payroll','2026-12'),false);
 assert.equal(covers('vat','2027-01'),false);
 assert.equal(covers('candidate','2026-12'),true);
 assert.equal(covers('candidate','2027-01'),false);
 assert.match(coverageHTML('2026-12'),/acoperire parțială/);
 assert.match(coverageHTML('2027-01'),/verificare manuală/);
});
test('reference, header, generation, REST and PDF remain separate capabilities',()=>{
 const rows=formDirectory('2026-12'),d=Object.fromEntries(rows.map(x=>[x.code,x]));
 assert.equal(Object.keys(d).length,rows.length);
 assert(DECLARATION_FORMS.some(x=>x[0]==='D710'));
 assert.deepEqual(rows.filter(r=>r.candidate).map(x=>x.code),['D100','D300']);
 assert(!d.D300.validator&&d.D300.headers.includes('v12'));
 assert(d.D390.validator&&!d.D390.candidate);
 assert(!d.D710.candidate&&!d.D406.candidate);
 assert(d.DAC9.pdf&&!d.DAC9.validator);
 assert(rows.every(r=>!r.sign&&!r.submit&&r.reference.startsWith('https://')));
 assert(!formDirectory('2027-01').some(x=>x.candidate));
});
test('annual package requires explicit year, entity review and available variant',()=>{
 for(const code of ['S1002','S1003','S1004','S1005']){
  const pick=(year,entity)=>formDirectory(year,entity).find(x=>x.code===code);
  for(const x of [pick('2025'),pick('2025','other'),pick('2026','calendar-reviewed'),pick('2025-12','calendar-reviewed')]){
   assert.doesNotMatch(x.reference,/1002_5_2025/);assert.equal(x.candidate,false);
  }
  assert.equal(pick('2025','calendar-reviewed').reference.includes('1002_5_2025'),code!=='S1004');
 }
});
test('supplementary references do not infer a filing or enable generation',()=>{
 const rows=formDirectory('2026-12');
 for(const code of ['D107','D177','D230','D318','D398','D010','D070','S1046']){
  const found=rows.filter(x=>x.code===code);
  assert.equal(found.length,1);assert.equal(found[0].candidate,false);assert.equal(found[0].submit,false);
 }
});
test('every list of forms agrees with the single registry',()=>{
 const rows=formDirectory('2026-12'),codes=new Set(rows.map(x=>x.code)),by=Object.fromEntries(rows.map(x=>[x.code,x]));
 const fact=value=>({value,changed:false,seq:1}),vector={vat:'Înregistrare normală',frequency:'Lunar',staff:'Da',eu:'Da',saft:'Aplicabil'};
 const desk=['Microîntreprindere','Impozit pe profit'].flatMap(regime=>declarationsFor(Object.fromEntries(Object.entries({...vector,regime}).map(([k,v])=>[k,fact(v)])),'2026-12').declarations);
 assert(desk.length>=6);
 for(const d of desk){assert(by[d.form]?.track,d.form);assert.equal(d.mode==='auto',d.form==='D300');if(d.mode==='auto')assert(by[d.form].candidate)}
 for(const r of releases){assert(codes.has(r.code),r.code);assert(r.links.every(l=>l.href.startsWith('https://static.anaf.ro/')));if(r.from<='2026-12'&&r.through>='2026-12')assert.equal(by[r.code].validatorVersion,r.links[1].href.split('/').at(-1))}
 for(const r of rows){for(const k of ['consult','candidate','validator','pdf','sign','submit','track'])assert.equal(typeof r[k],'boolean',r.code+' '+k);assert.equal(r.channel,'extern')}
});
