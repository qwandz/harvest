import test from 'node:test';
import assert from 'node:assert/strict';
import {previewMigration} from '../src/harvest-migration-model.js';
import {buildHistoricalCandidates} from '../src/historical-staging-projection.js';

const text=value=>({type:'text',value}),typed=(value,type='number')=>({type,value});
const table=(id,name,headers,rows,sha)=>({id,name,headers,file_name:name+'.csv',file_sha256:sha.repeat(64),format:'csv',rows:rows.map(([record,...cells])=>({record,cells:cells.map(v=>typeof v==='string'?text(v):v)}))});
const conf=(role,mapping,targets={},confirmed=true)=>({role,mapping,targets,confirmed});
const client={id:'00000000-0000-4000-8000-000000000001',name:'Destinație',cui:'12345678'};
const other={id:'00000000-0000-4000-8000-000000000002',name:'Altă firmă',cui:'23456789'};
const today='2026-12-27';
const fixture=()=>{
 const owners=table('owners','Firme',['id','name','cui'],[[2,'001','Sursă','RO0012345678'],[5,'002','Altă sursă','23456789']],'a');
 const invoices=table('invoices','Facturi',['id','owner','date','amount','currency','number','status'],[[3,'INV-A','001','2026-02-28','-001,25','EUR','N-1','plătită']],'b');
 const payments=table('payments','Plăți',['id','owner','date','amount','currency','invoice','reference'],[[7,'PAY-A','001','2026-03-01','0.25','EUR','INV-A','P-1']],'c');
 const expense=table('expense','Cheltuieli',['id','owner','date','amount','currency','reference'],[[4,'E-1','001','2025-01-01','0','RON','R-1']],'d');
 return {tables:[owners,invoices,payments,expense],owners,invoices,payments,expense,configs:{
  owners:conf('cabinet_client',{id:0,name:1,cui:2}),
  invoices:conf('invoice',{id:0,client_ref:1,date:2,amount:3,currency:4,number:5,source_status:6},{client_ref:'owners'}),
  payments:conf('payment',{id:0,client_ref:1,date:2,amount:3,currency:4,invoice_ref:5,reference:6},{client_ref:'owners',invoice_ref:'invoices'}),
  expense:conf('expense',{id:0,client_ref:1,date:2,amount:3,currency:4,reference:5},{client_ref:'owners'})
 }};
};
const run=(f,clients=[client,other])=>buildHistoricalCandidates(f.tables,f.configs,previewMigration(f.tables,f.configs,clients),clients,today);
const rows=r=>[...r.groups.flatMap(g=>g.rows),...r.blocked];
const find=(r,id)=>rows(r).find(x=>x.source_id===id);
const clone=v=>structuredClone(v);

test('staging candidate group exposes exact source owner and matched existing client, no selection, statuses or inferred totals',()=>{
 const f=fixture(),r=run(f);
 assert.equal(r.groups.length,1);assert.equal(r.blocked.length,0);
 const g=r.groups[0];assert.equal(g.client_id,client.id);assert.equal(g.client_name,client.name);
 assert.equal(g.client_cui,client.cui);assert.equal(g.source_name,'Sursă');
 assert.deepEqual(g.owner,{source_id:'001',file_name:'Firme.csv',file_sha256:'a'.repeat(64),table_name:'Firme',record:2,cui:'12345678'});
 assert(g.rows.every(x=>x.eligible));assert(!g.rows.some(x=>x.selected));
 const i=find(r,'INV-A'),p=find(r,'PAY-A');
 assert.deepEqual(i.payload,{kind:'invoice',source_id:'INV-A',owner_ref:'001',file_name:'Facturi.csv',file_sha256:'b'.repeat(64),table_name:'Facturi',record:3,source_date:'2026-02-28',amount_text:'-001,25',currency:'EUR',reference:'N-1'});
 assert.equal(p.payload.invoice_ref,'INV-A');assert.equal(p.invoice_key,i.key);assert.equal(p.payload.reference,'P-1');
 assert.doesNotMatch(JSON.stringify(r),/plătită|source_status|source_namespace|email/);
 assert.deepEqual(buildHistoricalCandidates(f.tables,f.configs,null,[client],today),{groups:[],blocked:[]});
});

test('only exact CUI text and unique preexisting cabinet destination; no fuzzy name, numeric CUI or duplicate source owners',()=>{
 for(const [name,mutate,clients] of [
  ['name not CUI',f=>f.owners.rows[0].cells[2]=text('99999999'),[{...client,name:'Sursă'}]],
  ['typed CUI',f=>f.owners.rows[0].cells[2]=typed('12345678'),[client]],
  ['destination duplicate',()=>{},[client,{...other,cui:'RO12345678'}]],
  ['source duplicate',f=>f.owners.rows[1].cells[2]=text('12345678'),[client]],
  ['owner not confirmed',f=>f.configs.owners.confirmed=false,[client]],
  ['owner source hash missing',f=>delete f.owners.file_sha256,[client]]
 ]){
  const f=fixture();mutate(f);const r=run(f,clients);
  assert.equal(r.groups.length,0,name);assert.equal(r.blocked.length,3,name);assert(r.blocked.every(x=>!x.eligible&&x.payload===null&&x.issues.length),name);
 }
});

test('strict source type, ISO non-future calendar date and plain literal amount, reference and currency; invalid invoice also blocks payment',()=>{
 for(const [column,value] of [
  [0,typed('INV-A')],[0,text(' ')],[1,typed('001')],[2,typed('2026-02-28','date')],
  [2,text('2026-02-30')],[2,text('28.02.2026')],[2,text('2026-12-28')],
  [3,typed('1.25')],[3,text('1.234')],[3,text('1 234,50')],[3,text('1e2')],[3,text(' 1.25')],
  [4,text('eur')],[4,typed('EUR')],[4,text('XXX')],[5,typed('1')]
 ]){
  const f=fixture();f.invoices.rows[0].cells[column]=value;const r=run(f);
  assert.equal(rows(r).find(x=>x.kind==='invoice').eligible,false,column+': '+value.value);
  assert.equal(find(r,'PAY-A').eligible,false);
  assert.equal(find(r,'E-1').eligible,true);
 }
 const f=fixture();f.payments.rows[0].cells[5]=text('INV-A ');assert.equal(find(run(f),'PAY-A').eligible,false);
 f.payments.rows[0].cells[5]=text('INV-A');f.payments.rows[0].cells[1]=text('002');assert.equal(find(run(f),'PAY-A').eligible,false);
});

test('duplicates across tables and exact file SHA/table/record block every occurrence, including when one is otherwise invalid',()=>{
 const f=fixture(),duplicate=clone(f.invoices);
 duplicate.id='dup';duplicate.name='Facturi 2';duplicate.file_sha256='e'.repeat(64);duplicate.rows[0].cells[2]=text('bad date');
 f.tables.push(duplicate);f.configs.dup=clone(f.configs.invoices);
 let r=run(f),invoices=rows(r).filter(x=>x.kind==='invoice');
 assert.equal(invoices.length,2);assert(invoices.every(x=>!x.eligible&&x.issues.some(y=>y.includes('duplicat'))));assert(!find(r,'PAY-A').eligible);
 const g=fixture(),duplicateLocator=clone(g.expense);
 duplicateLocator.id='duplicate-locator';duplicateLocator.rows[0].cells[0]=text('OTHER');
 g.tables.push(duplicateLocator);g.configs[duplicateLocator.id]=clone(g.configs.expense);
 r=run(g);assert(rows(r).filter(x=>x.kind==='expense').every(x=>!x.eligible&&x.issues.some(y=>y.includes('Localizator sursă duplicat'))));
});

test('mapped optional counterparty must resolve; stale projection cannot authorize an unconfirmed table or old links',()=>{
 const f=fixture(),party=table('party','Parteneri',['id','name'],[[2,'P1','Parteneri']],'f');
 f.tables.push(party);f.configs.party=conf('counterparty',{id:0,name:1});
 f.invoices.headers.push('party');f.invoices.rows[0].cells.push(text('P9'));
 f.configs.invoices.mapping.counterparty_ref=7;f.configs.invoices.targets.counterparty_ref='party';
 let r=run(f);assert(!find(r,'INV-A').eligible);assert(!find(r,'PAY-A').eligible);
 f.invoices.rows[0].cells[7]=text('P1');r=run(f);assert(find(r,'INV-A').eligible);assert(find(r,'PAY-A').eligible);
 const old=previewMigration(f.tables,f.configs,[client,other]);f.configs.invoices.confirmed=false;
 r=buildHistoricalCandidates(f.tables,f.configs,old,[client,other],today);
 assert(!rows(r).find(x=>x.kind==='invoice').eligible);assert(!find(r,'PAY-A').eligible);
});
