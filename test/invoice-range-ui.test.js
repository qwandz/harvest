import test from 'node:test';
import assert from 'node:assert/strict';
import {mountInvoiceBatch} from '../src/invoice-batch-ui.js';

test('range totals need explicit confirmation, changing the selection invalidates it and repeated submit posts once',async t=>{
 function element(tag){return {tag,setAttribute(){},style:{},children:[],replaceChildren(){this.children=[]},append(...items){this.children.push(...items)},addEventListener(key,fn){this[key]=fn}}}
 const form=element('form'),confirm={},submit={},box=element('div'),firm=element('select'),month=element('input');
 Object.assign(form,{elements:{confirm},querySelector:q=>q==='[data-invoices]'?box:submit});
 firm.value='firm';month.value='2026-12';
 const root={isConnected:true,querySelector:q=>({'#export-form':form,'#saga-company':firm,'#saga-receipt-month':month})[q]};
 globalThis.document={createElement:element};t.after(()=>delete globalThis.document);
 const calls=[],items=['2026-12','2027-01'].map((period,i)=>({id:String(i),period,net:10,vat:2,total:12,version:'v'}));
 const ui=mountInvoiceBatch(root,{api:async()=>({items}),post:async(_,data)=>{calls.push(data);throw Error('Conflict')}});
 await ui.show('firm',month.value,0,'2027-01');
 const range=box.children.find(x=>x.tag==='label').children[0],list=box.children.find(x=>x.tag==='div'),summary=box.children.at(-1);
 assert.equal(submit.disabled,true);assert.equal(summary.children.length,2);
 assert.match(summary.children[0].textContent,/2026-12.*12,00 RON/);
 range.checked=true;range.onchange();assert.equal(submit.disabled,false);
 const invoice=list.children[0].children[0];invoice.checked=false;invoice.onchange();
 assert.equal(range.checked,false);assert.equal(submit.disabled,true);
 range.checked=true;range.onchange();confirm.checked=true;
 const event={preventDefault(){},stopImmediatePropagation(){}};
 await Promise.all([form.submit(event),form.submit(event)]);
 assert.equal(calls.length,1);assert.equal(calls[0].items.length,1);assert.equal(calls[0].confirmRange,true);
 assert.equal(calls[0].end,'2027-01');
});
