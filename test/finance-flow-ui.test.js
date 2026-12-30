import test from 'node:test';
import assert from 'node:assert/strict';
import {financeFlow,financeScope,financeFold} from '../src/finance-flow-ui.js';
import {invoiceEvidenceHTML} from '../src/invoice-evidence-ui.js';
import {deferredHTML} from '../src/deferred-schedules-ui.js';
import {draftLedgerHTML} from '../src/draft-ledger-reports-ui.js';
import {agingHTML} from '../src/partner-aging-ui.js';

test('finance route flow exposes exactly one current step, contextual explanation and escaped labels',()=>{
 const html=financeFlow({steps:['Alege firma','<Calcul>','CSV'],stage:1,heading:'<Firmă>',copy:'Verifică & confirmă'});
 assert.equal((html.match(/aria-current="step"/g)||[]).length,1);
 assert.match(html,/Pasul 2 din 3/);
 assert.match(html,/&lt;Calcul&gt;/);
 assert.match(html,/&lt;Firmă&gt;/);
 assert.match(html,/Verifică &amp; confirmă/);
 assert.doesNotMatch(html,/<Calcul>/);
 assert.throws(()=>financeFlow({steps:['A','B','C'],stage:3}));
 assert.match(financeScope('Sursă','<confidențial>'),/&lt;confidențial&gt;/);
 assert.match(financeFold('Istoric','<button type="button">Deschide</button>'),/<details class="finance-fold">.*<button type="button">Deschide/);
 assert.match(financeFold('Istoric','', {open:true}),/<details class="finance-fold" open>/);
});
const firm={id:'fictiv',name:'<Fictiv>',cui:'12345678'};
const period='2026-12',from='2026-12-01',to='2026-12-30',filters={client:firm.id,period,from,to};
test('invoice evidence explicitly distinguishes selection, withheld calculations and review without changing export',()=>{
 const initial=invoiceEvidenceHTML([firm],{...filters,client:''},null,false,'');
 assert.match(initial,/Pasul 1 din 3/);assert.match(initial,/Alege firma/);assert.doesNotMatch(initial,/data-evidence-csv/);
 const exceeded=invoiceEvidenceHTML([firm],filters,{over_limit:true,source_limit:500,line_limit:1000},false,'');
 assert.match(exceeded,/Pasul 2 din 3/);assert.match(exceeded,/Lista și subtotalurile sunt indisponibile/);assert.doesNotMatch(exceeded,/data-evidence-csv/);
 const ready=invoiceEvidenceHTML([firm],filters,{client:firm,from,to,period,partial:false,matched:0,included:[],excluded:[],invalid_dates:0,totals:[]},false,'');
 assert.match(ready,/Pasul 3 din 3/);assert.match(ready,/Documente incluse \(0\)/);assert.match(ready,/data-evidence-csv disabled/);
 assert.match(ready,/Nu este jurnal TVA oficial/);
});
test('deferred plan and draft ledger have an explicit context gate and retain their private scope',()=>{
 const deferred=deferredHTML([firm],{filters:{client:'',period},data:null,editor:null});
 assert.match(deferred,/Pasul 1 din 3/);assert.doesNotMatch(deferred,/data-deferred="new"/);
 const ledger=draftLedgerHTML([firm],{client:'',period,page:0,data:null},'balance');
 assert.match(ledger,/Pasul 1 din 3/);assert.match(ledger,/fără efect fiscal/);
 const withheld=draftLedgerHTML([firm],{client:firm.id,period,page:0,data:{withheld:true,active_count:1,valid_count:0,exceptions:[{message:'Dată invalidă',source_id:'T-1'}]}},'balance');
 assert.match(withheld,/Pasul 2 din 3/);assert.match(withheld,/Dată invalidă/);assert.doesNotMatch(withheld,/data-draft-ledger="export-balance"/);
 const aging=agingHTML([firm],{client:firm.id,data:{over_limit:true,source_limit:500},selected:'',query:'',page:0});
 assert.match(aging,/Nu afișăm totaluri parțiale/);assert.doesNotMatch(aging,/aging-csv/);
});
