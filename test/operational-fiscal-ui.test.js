import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeOperationalFiscal} from '../src/operational-fiscal-ui.js';
import {readFileSync} from 'node:fs';
test('operational fiscal summary counts only actual saved firm/month records and labels manual evidence',()=>{
 const data={client:{id:'a'},month:'2026-12',documents:[],checks:[{status:'attention',label:'Original lipsă'}],records:[{id:'1',form_code:'D300',report_period:'2026-12',state:'accepted',declaration:{id:'doc'},receipt:{id:'receipt'},validation:{metadata_current:true,result:'reported_pass'}},{id:'2',form_code:'D112',report_period:'2026-12',state:'planned'}]};
 const q=summarizeOperationalFiscal(data,'a','2026-12');assert.equal(q.records.length,2);assert.equal(q.originals,1);assert.equal(q.receipts,1);assert.match(q.records[0].state,/manual/);assert.equal(q.records[1].validation,'Neconfirmată');assert.deepEqual(q.attention,['Original lipsă']);assert.throws(()=>summarizeOperationalFiscal(data,'b','2026-12'));assert.throws(()=>summarizeOperationalFiscal({...data,records:[data.records[0],data.records[0]]},'a','2026-12'));
});
test('normal Connections route mounts operational desk only and never exposes the simulated ledger or generators',()=>{
 const s=readFileSync(new URL('../src/connection-studio-ui.js',import.meta.url),'utf8'),desk=readFileSync(new URL('../src/operational-fiscal-ui.js',import.meta.url),'utf8');assert.match(s,/mountOperationalFiscalStudio/);assert.doesNotMatch(s,/mountStatutoryStudio/);assert.doesNotMatch(desk,/sampleStatutory|generateAnafDeclaration\(|reviewPayrollCase\(|PILOT · Numai exemple/);assert.match(desk,/nu sunt disponibile pentru utilizare operațională/);
});
