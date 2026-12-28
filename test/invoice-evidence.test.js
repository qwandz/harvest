import test from 'node:test';
import assert from 'node:assert/strict';
import {summarizeInvoiceEvidence,evidenceCents,invoiceEvidenceCSV,handleInvoiceEvidence} from '../src/invoice-evidence.js';
import {invoiceEvidenceHTML} from '../src/invoice-evidence-ui.js';
const id='00000000-0000-4000-8000-000000000001';
const row=(n,extra={})=>{const r={id:String(n),name:'Factura '+n,number:'N'+n,issue_date:'2026-10-03',status:'approved',seller_name:'Furnizor',seller_cui:'RO23456789',buyer_name:'Firma',buyer_cui:'RO0012345678',currency:'RON',net:'100.01',vat:19.01,total:119.02,reverse:'no',cash_vat:'no',...extra};if(!Object.hasOwn(r,'line_values'))r.line_values=[{net:r.net,vat:r.vat}];return r};
test('exact net VAT gross by own single side and currency, no cross-currency or purchase/sales netting',()=>{
 const r=summarizeInvoiceEvidence([row(1),row(2,{seller_cui:'12345678',buyer_cui:'RO23456789',currency:'EUR'}),row(3,{status:'exported',net:'0',vat:0,total:0})],'12345678');
 assert.equal(r.included.length,3);assert.equal(r.partial,false);
 assert.deepEqual(r.totals,[{direction:'purchase',currency:'RON',count:2,net_cents:10001,vat_cents:1901,gross_cents:11902},{direction:'sale',currency:'EUR',count:1,net_cents:10001,vat_cents:1901,gross_cents:11902}]);
});
test('exceptions never included, duplicate both records, missing fields not inferred, special credit and precision',()=>{
 const inputs=[row(1,{vat:null}),row(2,{vat:'19.001'}),row(3,{total:119.03}),row(4,{total:-1}),row(5,{reverse:'yes'}),row(6,{invoice_type:'381'}),row(7,{buyer_cui:12345678}),row(8,{seller_cui:'12345678'}),row(9,{issue_date:'2026-02-30'}),row(10,{number:'A'}),row(11,{number:'a'}),row(12,{cash_vat:null}),row(13,{currency:'ron'}),row(14,{seller_country:'DE',seller_cui:'DE123'}),row(15,{negative_lines:1}),row(16,{line_values:[{net:'100.00',vat:'19.01'}]}),row(17,{line_values:[]}),row(18,{line_values:[{net:'100.01',vat:'19.010'}]})];
 const r=summarizeInvoiceEvidence(inputs,'12345678');
 assert.deepEqual(r.included.map(x=>x.id),['14']);assert.equal(r.excluded.length,17);assert(r.partial);
 for(const [id,why] of [['1','missing'],['2','precision'],['3','mismatch'],['4','credit'],['5','special'],['6','credit'],['7','direction'],['8','direction'],['9','date'],['10','duplicate'],['11','duplicate'],['12','special'],['13','currency'],['15','credit'],['16','lines'],['17','lines'],['18','lines']])assert(r.excluded.find(x=>x.id===id).reasons.includes(why),id);
 assert.equal(r.excluded[0].vat_cents,null);
 for(const a of [null,true,'1e2',' 1.00','1.234','1\n',-1])assert.equal(evidenceCents(a),null);
});
test('CSV and UI expose source exceptions, neutralize formulas, escape labels and distinguish partial subtotals',()=>{
 const s=summarizeInvoiceEvidence([row(1,{name:'<script>',number:'=formula',vat:null})],'12345678'),r={...s,client:{name:'Firma'},from:'2026-10-01',to:'2026-10-31',period:'2026-10',matched:1,invalid_dates:0,over_limit:false};
 const csv=invoiceEvidenceCSV(r);assert.match(csv,/"'=formula"/);assert.match(csv,/Exclus/);assert.match(csv,/Net, TVA sau total lipsă/);
 const html=invoiceEvidenceHTML([],r,r,false,'');assert.match(html,/&lt;script&gt;/);assert.match(html,/Situație parțială/);assert.match(html,/ID 1/);assert.match(html,/Nu este jurnal TVA oficial/); const many={...r,matched:26,included:Array.from({length:26},(_,i)=>({...s.excluded[0],id:'row-'+i,reasons:[]})),excluded:[],partial:false};assert.match(invoiceEvidenceHTML([],many,many,false,''),/Pagina 1 \/ 2/);assert.doesNotMatch(invoiceEvidenceHTML([],many,many,false,''),/ID row-25/);assert.match(invoiceEvidenceHTML([],many,many,false,'',{included:1,excluded:0}),/ID row-25/);
});
test('owner-only GET and client scope, invalid dates and overflow no subtotal',async()=>{
 const req=()=>new Request('https://example.invalid/api/invoice-evidence?client='+id+'&period=2026-10&from=2026-10-01&to=2026-10-31'),err=(status,m)=>Object.assign(Error(m),{status});
 const h={err,ok:(v,m)=>{if(!v)throw err(400,m)},accountant:u=>{if(u.role!=='accountant')throw err(403,'role')},checkClient:async(_e,u,c)=>{assert.equal(u.workspace_id,'w');assert.equal(c,id);return {id,name:'Firmă',cui:'12345678'}},json:x=>x,all:async(_e,sql,...args)=>{assert.match(sql,/workspace_id=\? AND client_id=\?/);assert.deepEqual(args,['w',id,'2026-10-01','2026-10-31']);return [{matched:501,invalid_dates:1,id:null}]}};
 await assert.rejects(handleInvoiceEvidence(req(),{},null,h),{status:401});await assert.rejects(handleInvoiceEvidence(req(),{},{role:'client'},h),{status:403});
 const r=await handleInvoiceEvidence(req(),{},{role:'accountant',workspace_id:'w'},h);assert(r.over_limit);assert.deepEqual(r.totals,[]);
});
