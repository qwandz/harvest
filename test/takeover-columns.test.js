import test from 'node:test';
import assert from 'node:assert/strict';
import {readList,guess,inOrder,convert,layout,validLayouts} from '../src/takeover-columns.js';
import {parseTakeover,checkTakeover} from '../src/takeover.js';
import {good} from './takeover-sample.js';
import {openCabinet,PASSWORD,SECRET} from './support/cabinet.js';
// Invented layouts: they show the kinds of tables programs produce, not proof for one edition.
const BALANCE=['Firma Sintetică SRL','','Cont\tDenumire\tSolduri inițiale\t\tRulaj lună\t\tSolduri finale\t','\t\tDebitoare\tCreditoare\tDebitoare\tCreditoare\tDebitoare\tCreditoare',
 '1012\tCapital\t0\t200\t0\t0\t0,00\t200,00','117\tRezultat\t0\t1\t0\t0\t\t12.400,00','Total clasa 1\t\t\t\t\t\t0\t12.600,00',
 '2131\tUtilaje\t0\t0\t0\t0\t12.000,00\t','2813\tAmortizare\t0\t0\t0\t0\t\t2.000,00','401\tFurnizori\t0\t0\t0\t0\t\t700,00','401.0001\tFurnizor\t0\t0\t0\t0\t\t700,00',
 '4111\tClienți\t0\t0\t0\t0\t1.300,00\t','4111.1\tUnu\t0\t0\t0\t0\t1.000,00\t','4111.2\tDoi\t0\t0\t0\t0\t300,00\t','5121\tBancă\t0\t0\t0\t0\t2.000,00\t','6022\tCombustibil\t0\t0\t5\t5\t0\t0','TOTAL\t\t\t\t\t\t15.300,00\t15.300,00'].join('\n');
const read=(part,text,known)=>{const l=readList(text),c=guess(part,l.labels,known);return {l,c,...convert(part,l,c)}};
test('a full trial balance is read as exported: two heading lines, totals and analytic accounts',()=>{
 const r=read('balance',BALANCE);assert.deepEqual(r.c,{account:0,debit:6,credit:7});assert.deepEqual(r.folded,['401','4111']);assert.deepEqual(r.unequal,[]);assert.equal(r.skipped.length,2);assert.match(r.skipped[0],/Total clasa 1/);
 assert.equal(checkTakeover(parseTakeover({...good,balance:r.text,partners:'',open:'',assets:''})).total,1530000);
 const off=read('balance',BALANCE.replace('Unu\t0\t0\t0\t0\t1.000,00','Unu\t0\t0\t0\t0\t900,00'));assert.deepEqual(off.unequal,['4111']);
});
test('an unclear column is asked for, never picked; a bad amount is named',()=>{
 const l=readList('Cont;Debit;Credit;Debit an;Credit an\n401;1;2;3;4');assert.deepEqual(guess('balance',l.labels),{account:0,debit:-1,credit:-1});assert.throws(()=>convert('balance',l,guess('balance',l.labels)),/Sold final debitor/);
 assert.throws(()=>convert('balance',l,{account:0,debit:1,credit:1}),/două ori/);assert.throws(()=>read('balance','Cont;Nume;Sold debitor;Sold creditor\n401;x;1,00;#####'),/401.*#####/);
});
test('partners, open documents and assets keep their meaning in any order',()=>{
 const p=read('partners','Cod;Denumire partener;CIF;Sold debitor;Sold creditor;Cont\n1;Client Unu;RO111;1000;0;4111\n2;Client Doi;222;300;0;4111\n3;Furnizor;333;0;700;401\nTotal;;;1300;700;');
 const o=read('open','Data;Scadența;Nr. factură;CUI;Rest de plată;Cont\n05/10/2026;05/11/2026;F1;111;600;4111\n2026-10-06 00:00:00;;F2;RO111;400;4111\n07-10-2026;;F3;222;300;4111\n01.11.2026;;X9;333;700;401');
 const a=read('assets','Nr. inventar;Denumire;Cont;Cont amortizare;Valoare de intrare;Amortizare lunară;Amortizare cumulată;Valoare rămasă\nU1;Utilaj;2131;2813;12.000,00;100;2.000,00;10.000,00');
 assert.deepEqual(checkTakeover(parseTakeover({...good,partners:p.text,open:o.text,assets:a.text})).issues,[]);
 const l=readList('Denumire;CIF;Sold debitor;Sold creditor\nFurnizor;333;0;700\nTotal;;0;700'),c=guess('partners',l.labels);assert.throws(()=>convert('partners',l,c),/„Cont”/);assert.match(convert('partners',l,c,{account:'401'}).text,/^401\t333\tFurnizor\t0.00\t700.00/);
});
test('a list already in order is left alone; remembered names need every column',()=>{
 for(const k of ['balance','partners','open','assets'])assert(inOrder(k,good[k]),k);assert(!inOrder('balance',BALANCE));assert(!inOrder('balance','Cont;Sold creditor;Sold debitor\n401;700;0'));
 const l=readList('Cont;A;B;Sold debitor;Sold creditor\n401;0;700;1;1'),c={account:0,debit:1,credit:2},known=layout('balance',l.labels,c);assert.deepEqual(known,{account:'Cont',debit:'A',credit:'B'});assert.deepEqual(guess('balance',l.labels,known),c);
 assert.deepEqual(guess('balance',['Cont','A','Sold debitor','Sold creditor'],known),{account:0,debit:2,credit:3});assert.equal(layout('balance',['Cont','D','D'],c),null);
 assert.equal(validLayouts({balance:{x:'A'}}),null);assert.equal(validLayouts({other:{}}),null);assert.deepEqual(validLayouts(undefined),{});
});
test('the layout of a program is remembered for the cabinet, versioned, and never crosses cabinets',{timeout:60000},async()=>{
 const c=await openCabinet();try{
  const owner=await c.enter('/setup',{workspace:'Synthetic',name:'Owner',username:'layouts',email:'layouts@example.invalid',secret:SECRET,password:PASSWORD}),make=async(name,cui)=>(await c.post('/clients',{name,cui},owner,201)).client.id;
  const one=await make('A','12345678'),two=await make('B','23456789'),save=(client,version,layouts,code=201)=>c.post('/takeover',{client,...good,source:'  CIEL  5 ',version,layouts,confirm:true},owner,code),x={balance:{debit:'SFD',account:'Cont',credit:'SFC'}};
  await save(one,0,{balance:{bad:'x'}},400);await save(one,0,x);await save(two,0,x);let r=await c.json('/takeover?client='+two,{cookie:owner});assert.deepEqual(r.layouts,[{program:'ciel 5',part:'balance',version:1,columns:{account:'Cont',credit:'SFC',debit:'SFD'}}]);
  r=await save(two,1,{balance:{...x.balance,debit:'Sold D'}});assert.equal(r.layouts[0].version,2);await assert.rejects(c.DB.prepare("UPDATE takeover_layouts SET columns='{}'").run(),/takeover_guard/);
 }finally{await c.close()}
});
