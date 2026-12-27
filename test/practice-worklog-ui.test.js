import test from 'node:test';import assert from 'node:assert/strict';
import {practiceFeeMinor,practiceHTML,practiceSummaryCSV,practiceLogsCSV} from '../src/practice-worklog-ui.js';
const p={id:'a',client_id:'c',period:'2026-12',planned_minutes:30,fee_minor:10025,currency:'RON',scope:'<Scope>',revision:'r'};
const r={client_id:'c',client_name:'=HYPERLINK("safe")',plan:p,recorded_minutes:60,entry_count:1,archived_count:1,remaining_minutes:-30};
const log={id:'l',client_id:'c',period:p.period,work_date:'2026-12-01',minutes:60,category:'documents',note:'<private note>',revision:'r',archived_at:null};
const d={period:p.period,today:'2026-12-27',client:'c',rows:[r],logs:[log],over_limit:false,limits:{clients:500,logs:200,versions:50},prior_plan:{...p,period:'2026-11'},totals:{planned_minutes:30,recorded_minutes:60,planned_clients:1,entry_count:1,archived_count:1,fees:[{currency:'RON',fee_minor:10025,clients:1}]}};
test('fee input distinguishes unplanned from explicit zero and converts exact minor units without float rounding',()=>{
 assert.equal(practiceFeeMinor(''),null);assert.equal(practiceFeeMinor('0,00'),0);assert.equal(practiceFeeMinor('100,25'),10025);assert.equal(practiceFeeMinor('0.29'),29);assert.equal(practiceFeeMinor('99999999.99'),9999999999);for(const v of ['1e3','-1','1,111','100000000','abc'])assert.throws(()=>practiceFeeMinor(v));
});
test('private practice UI escapes content, shows true differences, distinguishes plans, and bounds exports',()=>{
 const clients=[{id:'c',name:'<Client>',cui:'123'}],filters={client:'c',period:d.period};
 const html=practiceHTML(clients,{filters,data:d,editor:{kind:'plan',item:p}});
 assert.match(html,/&lt;Scope&gt;/);assert.match(html,/&lt;private note&gt;/);assert.doesNotMatch(html,/<private note>/);assert.match(html,/−0 h 30 min/);assert.match(html,/Nu sunt contracte, facturi fiscale/);
 const noPlan={...d,rows:[{...r,plan:null,remaining_minutes:null}]};assert.match(practiceHTML(clients,{filters,data:noPlan,editor:{kind:'plan',item:{}}}),/Preia manual modelul/);
 assert.match(practiceHTML(clients,{filters,data:{...d,over_limit:true}}),/Nu prezentăm totaluri parțiale/);
 const sum=practiceSummaryCSV(d);assert.match(sum,/'=HYPERLINK/);assert.match(sum,/"-30"/);assert.match(sum,/"10025";"RON"/);assert.doesNotMatch(sum,/Scope|private note/);
 const logs=practiceLogsCSV(d);assert.match(logs,/Documente/);assert.doesNotMatch(logs,/private note/);
});
