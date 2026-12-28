import test from 'node:test';import assert from 'node:assert/strict';
import {historicalStagingHTML,historicalPageCSV,stagingIntakeHTML,STAGE_NAMESPACE} from '../src/historical-staging-ui.js';
const source={kind:'expense',source_id:'<src>',owner_ref:'F1',file_name:'=history.csv',file_sha256:'a'.repeat(64),table_name:'Expenses',record:2,source_date:'2025-01-02',amount_text:'-10,25',amount_minor:-1025,currency:'RON'};
const owner={source_id:'F1',file_name:'owner.csv',file_sha256:'b'.repeat(64),table_name:'Cabinet',record:2,cui:'12345678'};
const row={...source,id:'staging-id',client_id:'c',client_name:'<Firm>',namespace:'saga-cabinet',owner_cui:'12345678',owner_file_name:owner.file_name,owner_file_sha256:owner.file_sha256,owner_table_name:owner.table_name,owner_record:owner.record,state:'pending',revision:'revision'};
test('staging UI is explicit, no automatic selection or posting, blocks demo and unsafe namespace',()=>{
 const st={tables:[{}],historical:{groups:[{key:'g',owner,client_id:'c',client_name:'<Firm>',source_name:'<Source>',rows:[{key:'r',eligible:true,payload:source,issues:[]},{key:'b',eligible:false,kind:'expense',issues:['Ambiguous']}]}],blocked:[]},stageSaved:new Set(),stageSelection:new Set(),stageGroup:'g',stageNamespace:'',stagePage:0};
 const html=stagingIntakeHTML(st);assert.match(html,/&lt;Firm&gt;/);assert.doesNotMatch(html,/<Firm>/);assert.match(html,/SHA-256 sursă/);assert.match(html,/Nu aprobăm facturi/);assert.match(html,/id="hm-stage-submit" disabled/);assert.match(html,/data-hm-stage-row="b"\s+disabled/);
 assert.match(stagingIntakeHTML({...st,demo:true}),/depunerea este dezactivată/);assert(STAGE_NAMESPACE.test('saga-2025'));assert(!STAGE_NAMESPACE.test('SAGA 2025'));
});
test('review UI displays source lineage, literal amounts and immutable review boundaries; export escapes text and preserves numeric amount',()=>{
 const d={today:'2026-12-27',rows:[row],counts:{pending:1,reviewed:0,rejected:0},filtered:1,matched:1,page:0,next:null,limits:{workspace:2000,versions:50}};
 const html=historicalStagingHTML([{id:'c',name:'<Firm>',cui:'12345678'}],{filters:{client:'',kind:'',state:''},data:d,editor:{row,state:'reviewed'}});assert.match(html,/&lt;src&gt;/);assert.match(html,/Nu validez fiscal/);assert.match(html,/datele sursă rămân imuabile/i);assert.match(html,/Nu este sold/);assert.match(html,/SHA-256 fișier/);
 const csv=historicalPageCSV(d);assert.match(csv,/'=history.csv/);assert.match(csv,/"-1025"/);assert.match(csv,/pagina curentă numai/);
});
