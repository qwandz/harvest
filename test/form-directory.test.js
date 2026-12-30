import assert from 'node:assert/strict';
import test from 'node:test';
import {covers} from '../src/fiscal-coverage.js';
import {formDirectory,coverageHTML} from '../src/form-directory.js';
import {DECLARATION_FORMS} from '../src/declaration-forms.js';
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
