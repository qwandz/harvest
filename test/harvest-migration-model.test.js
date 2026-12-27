import test from 'node:test';import assert from 'node:assert/strict';
import {suggestMigrationTable,validateMigrationMapping,previewMigration,literalAmountMinor,MIGRATION_FIELDS} from '../src/harvest-migration-model.js';

const text=value=>({type:'text',value}),typed=(value,type='number')=>({type,value}),blank=()=>({type:'blank',value:''});
const table=(id,name,headers,rows,file_index=0)=>({id,name,headers,file_index,file_name:name+'.csv',format:'csv',rows:rows.map(([record,...cells])=>({record,cells:cells.map(v=>typeof v==='string'?text(v):v)}))});
const conf=(role,mapping,targets={},confirmed=true)=>({role,mapping,targets,confirmed});

test('roles and fields are explainable names/headers only; ambiguous generic clients never become cabinet firm imports',()=>{
 const generic=table('f0-t0','clienti',['denumire','cui'],[[2,'Firmă SRL','12345678']]);
 assert.equal(suggestMigrationTable(generic).role,null);
 const explicit=table('f0-t1','firme cabinet',['Denumire','CUI','Cod intern','Email'],[[2,'Firmă A',typed('12345678'),'X','a@example.invalid']]);
 let s=suggestMigrationTable(explicit);assert.equal(s.role,'cabinet_client');assert.deepEqual(s.mapping,{id:2,name:0,cui:1,email:3});assert.match(s.reason,/Confirmă manual/);
 const noCuiAlias=table('f0-t2','firme cabinet',['Denumire','Cod','Număr intern'],[[2,'Firmă','12345678','23456789'],[3,'Altă firmă','34567890','45678901']]);
 s=suggestMigrationTable(noCuiAlias);assert.equal(s.role,'cabinet_client');assert.equal(s.mapping.cui,null,'numeric-looking codes must not suggest CUI');
 const ambiguous=table('f0-t3','facturi și plăți',['id','amount'],[[2,'1','10']]);assert.equal(suggestMigrationTable(ambiguous).role,null);
 const conflicting=table('f0-t4','facturi',['payment id','payment date'],[[2,'PAY-1','2026-01-01']]);assert.equal(suggestMigrationTable(conflicting).role,null);
 const tie=table('f0-t5','firme cabinet',['Nume','Denumire','CUI'],[[2,'A','B','12345678']]);assert.equal(suggestMigrationTable(tie).mapping.name,null);
 assert.equal(validateMigrationMapping(explicit,conf('cabinet_client',{name:0,cui:0})).valid,false);
 const unsafe=table('f0-t6','firme cabinet',['Nume','Parolă','IBAN','CNP','apiToken'],[[2,'A','12345678','RO01','123456789','12345678']]);
 for(const i of [1,2,3,4]){assert.equal(validateMigrationMapping(unsafe,conf('cabinet_client',{name:0,cui:i})).valid,false);const r=previewMigration([unsafe],{'f0-t6':conf('cabinet_client',{name:0,cui:i})});assert.equal(r.eligible_clients.length,0);assert.deepEqual(r.tables[0].rows,[]);}
 const unknown=table('f0-t7','gol',[],[]);assert.equal(suggestMigrationTable(unknown).role,null);
 assert.equal(validateMigrationMapping(unknown,conf('unknown',{})).valid,true);const q=previewMigration([unknown],{'f0-t7':conf('unknown',{})});assert.equal(q.summary.quarantined_tables,1);assert.deepEqual(q.tables[0].rows,[]);
 assert.equal(validateMigrationMapping(generic,conf('wrong_role',{name:0,cui:1})).valid,false);
 assert(MIGRATION_FIELDS.payment.includes('source_status'));
});

test('exact text IDs across explicit target tables; payment invoice links require independent matched owner scope',()=>{
 const firms=table('f0-t0','firme cabinet',['id','name','cui'],[[2,'F1','Firma A','12345678'],[5,'F2','Firma B','23456789']]);
 const third=table('f1-t0','terti',['id','name'],[[2,'P1','Partener A'],[3,'P2','Partener B'],[4,'P2','Dublură']],1);
 const inv=table('f2-t0','facturi',['id','owner','party','number','amount','currency','status'],[
  [2,'I1','F1','P1','INV-A','100,25','RON','Stare sursă brută'],
  [3,'I2','F2','P2','INV-B','-0.25','RON','Aprobata?'],
  [5,'I3','F1','P9','INV-C','2.5','EUR','Nesigur'],
  [6,'I4','F1','P1','INV-D','0','RON','Text'],
  [7,'I4','F1','P1','INV-E','0','RON','Text']],2);
 const pay=table('f3-t0','plati',['id','owner','invoice','amount','currency'],[
  [2,'A','F1','I1','1.00','RON'],[3,'B','F2','I1','2','RON'],[4,'C',blank(),'I1','3','RON'],
  [5,'D','F1','I4','4','RON'],[6,'E','F1','i1','5','RON'],[7,'F','F1',typed('1'),typed('6'),'RON'],
  [8,'G','F1',' I1','7','RON'],[10,'H','F1',blank(),'8','RON']],3);
 const configs={
  [firms.id]:conf('cabinet_client',{id:0,name:1,cui:2}),
  [third.id]:conf('counterparty',{id:0,name:1}),
  [inv.id]:conf('invoice',{id:0,client_ref:1,counterparty_ref:2,number:3,amount:4,currency:5,source_status:6},{client_ref:firms.id,counterparty_ref:third.id}),
  [pay.id]:conf('payment',{id:0,client_ref:1,invoice_ref:2,amount:3,currency:4},{client_ref:firms.id,invoice_ref:inv.id})
 };
 let r=previewMigration([firms,third,inv,pay],configs),p=r.tables.find(x=>x.id===pay.id),i=r.tables.find(x=>x.id===inv.id);
 assert.deepEqual(p.rows.map(x=>x.relationships.invoice_ref.status),['resolved','scope_mismatch','scope_unverified','ambiguous','not_found','unsupported_reference','not_found','missing_reference']);
 assert.equal(p.rows[0].relationships.invoice_ref.target_row_index,2);assert.equal(p.rows[0].record,2);assert.equal(p.rows[7].index,10);
 assert.deepEqual(i.rows.map(x=>x.relationships.counterparty_ref.status),['resolved','ambiguous','not_found','resolved','resolved']);
 assert.equal(i.rows[1].relationship,undefined);assert(i.rows[3].issues.some(x=>x.includes('ID sursă duplicat')));
 assert.equal(i.rows[0].fields.source_status.value,'Stare sursă brută');
 assert.equal(i.rows[0].fields.amount.precision,'text_decimal_exact');assert.equal(p.rows[5].fields.amount.precision,'number_uncertain');
 assert.deepEqual(i.amount_totals,[{currency:'EUR',minor:250},{currency:'RON',minor:10000}]);assert.equal(i.amount_totals_reason,null);
 assert.equal(p.amount_summary.status,'withheld');assert.deepEqual(p.amount_totals,[]);assert(p.amount_totals_reason);
 assert.equal(r.summary.recognized_tables,4);assert.equal(r.summary.links.scope_mismatch,1);assert.equal(r.summary.links.scope_unverified,1);assert.equal(r.eligible_clients.length,2);
 r=previewMigration([firms,third,inv,pay],{...configs,[pay.id]:{...configs[pay.id],targets:{client_ref:firms.id}}});
 assert.equal(r.tables.find(x=>x.id===pay.id).rows[0].relationships.invoice_ref.status,'target_unselected');
 r=previewMigration([firms,third,inv,pay],{...configs,[inv.id]:{...configs[inv.id],confirmed:false}});
 assert.equal(r.tables.find(x=>x.id===pay.id).rows[0].relationships.invoice_ref.status,'target_invalid');
 assert.deepEqual(r.tables.find(x=>x.id===inv.id).rows,[]);
 // Explicitly chosen firm target differs even if same opaque text occurs.
 const other=table('f4-t0','firme cabinet',['id','name','cui'],[[2,'F1','Different owner','34567890']],4);
 r=previewMigration([firms,third,inv,pay,other],{...configs,[other.id]:conf('cabinet_client',{id:0,name:1,cui:2}),[pay.id]:{...configs[pay.id],targets:{client_ref:other.id,invoice_ref:inv.id}}});
 assert.equal(r.tables.find(x=>x.id===pay.id).rows[0].relationships.invoice_ref.status,'scope_mismatch');
});

test('typed, missing, grouped, ambiguous or unsupported values withhold every literal sum; no cross-table netting',()=>{
 for(const invalid of [typed('12.30'),text('1.234'),text('1,234'),text('1 234,56'),text(' 12.00'),text('+12.00'),text('1e2'),blank()])assert.equal(literalAmountMinor(invalid),null);
 assert.equal(literalAmountMinor(text('-0,01')),-1);assert.equal(literalAmountMinor(text('0')),0);assert.equal(literalAmountMinor(text('001.2')),120);
 const cases=[['bad currency',text('12.00'),text('JPY')],['numeric amount',typed('12.00'),text('EUR')],['blank',blank(),text('RON')],['currency typed',text('12'),typed('RON','number')],['bad precision',text('1.234'),text('RON')],['missing currency',text('5'),blank()]];
 for(const [name,amount,currency] of cases){
  const t=table('f0-t0','facturi',['amount','currency'],[[2,'10','RON'],[3,amount,currency]]),r=previewMigration([t],{[t.id]:conf('invoice',{amount:0,currency:1})}).tables[0];
  assert.deepEqual(r.amount_totals,[],name);assert.equal(r.amount_summary.status,'withheld',name);
 }
 const a=table('f0-t0','facturi',['amount','currency'],[[2,'10.25','RON']]),b=table('f1-t0','plati',['amount','currency'],[[2,'-10.25','RON']],1);
 const p=previewMigration([a,b],{[a.id]:conf('invoice',{amount:0,currency:1}),[b.id]:conf('payment',{amount:0,currency:1})});
 assert.deepEqual(p.tables.map(x=>x.amount_totals),[[{currency:'RON',minor:1025}],[{currency:'RON',minor:-1025}]]);assert(!Object.hasOwn(p.summary,'amount_totals'));
});

test('client projection requires explicit confirmed role and text CUI, uses destination validator across tables and batches',()=>{
 const a=table('f0-t0','clienti',['name','cui','email','opaque'],[
  [2,'A','RO0012345678','a@example.invalid','UNMAPPED SECRET'],[4,'B','23456789','b@example.invalid','UNMAPPED SECRET'],
  [7,'C',typed('34567890'),'c@example.invalid','UNMAPPED SECRET'],[9,'D','45678901','d@example.invalid','UNMAPPED SECRET']]);
 const b=table('f1-t0','firme cabinet',['name','cui'],[[3,'Duplicate','12345678'],[8,'E','56789012']],1);
 const third=table('f2-t0','terti',['name','cui'],[[2,'Terț','67890123']],2);
 const configs={[a.id]:conf('cabinet_client',{name:0,cui:1,email:2}),[b.id]:conf('cabinet_client',{name:0,cui:1}),[third.id]:conf('counterparty',{name:0,cui:1})};
 let r=previewMigration([a,b,third],configs,[{cui:'RO23456789'}]);
 assert.equal(r.client_rows.length,6);assert.equal(r.eligible_clients.length,2);assert.deepEqual(r.eligible_clients.map(x=>x.cui),['45678901','56789012']);
 assert(r.client_rows.find(x=>x.index===2&&x.table_id===a.id).errors.some(e=>/duplicat/i.test(e)));
 assert(r.client_rows.find(x=>x.index===4&&x.table_id===a.id).errors.some(e=>/existent/i.test(e)));
 assert(r.client_rows.find(x=>x.index===7&&x.table_id===a.id).errors.some(e=>/text exact/i.test(e)));
 assert.doesNotMatch(JSON.stringify(r),/UNMAPPED SECRET/);assert(!r.eligible_clients.some(x=>x.cui==='67890123'));
 r=previewMigration([a,b,third],{...configs,[a.id]:{...configs[a.id],confirmed:false}},[],true);
 assert.equal(r.client_rows.length,2);assert.equal(r.tables[0].rows.length,0);assert(r.eligible_clients.every(x=>x.email===''));
 // Duplicate spanning two validator chunks must exclude both occurrences.
 const many=table('f0-t0','firme cabinet',['name','cui'],Array.from({length:51},(_,i)=>[i+2,'Firmă '+i,i===50?'80000000':String(80000000+i)]));
 r=previewMigration([many],{[many.id]:conf('cabinet_client',{name:0,cui:1})});
 assert.equal(r.eligible_clients.length,49);assert.equal(r.client_rows.filter(x=>x.errors.length).length,2);
});
