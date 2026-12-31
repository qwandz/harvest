import test from 'node:test';
import assert from 'node:assert/strict';
import {procurementHTML,procurementQuantity,procurementMoney} from '../src/procurement-work-ui.js';
const clients=[{id:'firm',name:'Firmă <script>',cui:'123'}];
const offer={id:'o',product_id:'p',product_name:'Șurub',sku:'S1',unit:'BUC',supplier:'Furnizor <x>',reference:'OF1',currency:'RON',quantity_milli:1250,unit_price_minor:899,total_minor:1124,valid_until:'2027-01-01',expired:false,selected:false};
const commitment={...offer,id:'c',state:'open',expected_on:'2027-01-02',accepted_milli:1000,rejected_milli:250,remaining_milli:250,billed_milli:1000,billed_net_minor:950,revision:'r1'};
const d={today:'2027-01-01',products:[{id:'p',name:'Șurub',sku:'S1',unit:'BUC'}],offers:[offer,{...offer,id:'o2',currency:'EUR',total_minor:999}],commitments:[commitment]};
const state=(mode,extra={})=>({mode,client:'firm',data:d,product:'',editor:null,...extra});
test('exact integer display does not use floating point currency rounding',()=>{
 assert.equal(procurementQuantity(1250),'1,250');
 assert.equal(procurementMoney(899),'8,99');
 assert.equal(procurementMoney(-1),'−0,01');
 assert.equal(procurementMoney(null),'—');
});
test('quote mode compares groups separately and escapes data',()=>{
 const html=procurementHTML(clients,state('quote'));
 assert.match(html,/Comparație oferte/);
 assert.match(html,/Firmă &lt;script&gt;/);
 assert.match(html,/Furnizor &lt;x&gt;/);
 assert.doesNotMatch(html,/<script>/);
 assert.match(html,/1,250 BUC · RON/);
 assert.match(html,/1,250 BUC · EUR/);
 assert.match(html,/data-proc-act="offer:0"/);
 assert.match(html,/data-proc-act="offer:1"/);
});
test('offer selection copies fixed terms and requires confirmation',()=>{
 const html=procurementHTML(clients,state('quote',{editor:{type:'commitment',offer}}));
 assert.match(html,/Termenii se preiau exact/);
 assert.match(html,/data-proc-form="commitment"/);
 assert.match(html,/name="confirm" required/);
 assert.doesNotMatch(html,/name="unit_price"/);
});
test('receipt and match are distinct screens with evidence-only wording',()=>{
 assert.match(procurementHTML(clients,state('receipt')),/nu este NIR/);
 assert.match(procurementHTML(clients,state('match')),/Nu confirmă că factura este corectă sau plătită/);
 const detail={commitment,receipts:[{id:'r',reference:'R1',date:'2027-01-01',accepted_milli:1000,rejected_milli:250}],matches:[{id:'m',number:'F1',date:'2027-01-01',description:'Șurub',quantity_milli:1000,net_minor:950,expected_net_minor:899}]};
 const html=procurementHTML(clients,state('match',{detail,editor:{type:'match'},billPeriod:'2027-01',billLines:[]}));
 assert.match(html,/Diferență netă de verificat/);
 assert.match(html,/0,51 RON/);
 assert.match(html,/data-proc-form="bill-period"/);
 assert.match(html,/name="confirm" required/);
});
