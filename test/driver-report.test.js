import test from 'node:test';
import assert from 'node:assert/strict';
import {driverReport} from '../src/driver-report.js';
test('one driver, active portion of month, exact gross and no internal notes or future dates',()=>{
 const scope={client:{name:'Test',cui:'1234'},period:'2026-12',today:'2026-12-05',device:{serial:'T1',driver:'Test',first_day:'2026-12-02'},
 days:['verified','verified','conflict','inactive','verified','verified'].map((state,i)=>({date:'2026-12-0'+(i+1),state,reports:2,cents:123456,reason:'PRIVATE'})),
 requests:'Bon',obligations:'Verifică avansul'};
 const report=driverReport(scope);
 assert.match(report,/2\.469,12 lei/);
 assert.match(report,/CLARIFICAT\r\n2026-12-03/);
 assert.match(report,/inactive — 2026-12-04/);
 assert.doesNotMatch(report,/PRIVATE|2026-12-0[16]/);
 assert.match(report,/Bon[\s\S]*Verifică avansul/);
 assert.match(driverReport({...scope,days:[scope.days[2]]}),/Nu sunt disponibile/);
 assert.throws(()=>driverReport({...scope,days:[]}));
});
