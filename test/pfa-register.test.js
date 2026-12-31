import test from 'node:test';
import assert from 'node:assert/strict';
import {registerLines,registerTotals,suggest} from '../src/pfa-register.js';
import {pfaRegisterCSV} from '../src/pfa-register-ui.js';
import {openCabinet,PASSWORD,SECRET} from './support/cabinet.js';
const row=(cents,description='X',x={})=>({date:'2026-12-05',cents,description,reference:'',...x}),line=(category,amount,x={})=>({category,amount,vat:0,evidence:true,direction:['income'].includes(category)?'in':'out',...x});
test('overlapping statements list a payment once and keep its document; till card lines wait for the bank',()=>{
 const r=registerLines({period:'2026-12',statements:[{id:'s1',account:'RO1',rows:[row(-500),row(-500),row(100,'NOV',{date:'2026-11-30'})]},{id:'s2',account:'RO1',rows:[row(-500)]}],links:[{statement_id:'s2',row_index:0,document_id:'d'}],cash:[{id:'p',kind:'pos',entry_date:'2026-12-05',direction:'in',amount:900},{id:'q',kind:'cash',entry_date:'2026-12-06',direction:'out',amount:70,description:'Bon',reference:'7'}]});
 assert.deepEqual(r.map(l=>[l.source,l.amount,l.evidence]),[['bank',500,true],['bank',500,false],['cash',70,true]]);assert.equal(new Set(r.map(l=>l.raw)).size,3);
});
test('withdrawals never reduce the income; an expense without a document is not deducted; a car counts half',()=>{
 const l=[line('income',100000),line('expense',20000),line('expense',5000,{evidence:false}),line('car',3001),line('personal',40000),line('limited',700),line('loan_out',900),line('transfer',9999),line(null,1)],t=registerTotals(l,'real');
 assert.deepEqual([t.income,t.deductible,t.car_half,t.personal,t.no_document,t.limited,t.excluded_out,t.undecided],[100000,20000,1500,40000,5000,700,900,1]);assert.equal(t.difference,100000-20000-1500);assert.equal(registerTotals(l,'norma').difference,null);
 assert.equal(registerTotals([line('income',12100,{vat:2100})],'real').income,10000);
});
test('hints are cautious',()=>{
 const s=(text,direction='out',x={})=>suggest({text,direction,evidence:false,...x});
 assert.equal(s('Retragere titular'),'personal');assert.equal(s('Plată furnizor'),null);assert.equal(s('Plată','out',{evidence:true}),'expense');assert.equal(s('Aport titular','in'),'owner_in');assert.equal(s('Retragere numerar ATM'),'transfer');assert.equal(s('Plata CASS'),'separate');assert.equal(s('Virament','in'),null);assert.equal(s('Încasare','in'),null);
});
test('regime and form come first; decisions are versioned and stay in the firm',{timeout:60000},async()=>{
 const c=await openCabinet();try{
  const owner=await c.enter('/setup',{workspace:'Synthetic',name:'Owner',username:'pfa',email:'pfa@example.invalid',secret:SECRET,password:PASSWORD}),make=async(name,cui)=>(await c.post('/clients',{name,cui},owner,201)).client.id;
  const a=await make('A','12345678'),b=await make('B','23456789'),ws=(await c.DB.prepare('SELECT id FROM workspaces').first()).id,me=(await c.DB.prepare('SELECT id FROM users').first()).id,sql=(q,...x)=>c.DB.prepare(q).bind(...x).run();
  const get=(x=a,o={cookie:owner})=>c.json('/pfa-register?client='+x+'&period=2026-12',o),send=(p,x,code=201,client=a)=>c.post('/pfa-register/'+p,{client,period:'2026-12',confirm:true,...x},owner,code);
  assert.equal((await get()).eligible,false);await send('regime',{regime:'real',vat:false,version:0},409);
  for(const [id,f] of [[a,'pfa'],[b,'professional']])await sql("INSERT INTO client_profiles(workspace_id,client_id,legal_form,activity,caen,registration,vat_id,phone,address,source,revision) VALUES(?,?,?,'','','','','','','manual',?)",ws,id,f,crypto.randomUUID());
  await send('regime',{regime:'norma',vat:false,version:0},400,b);await assert.rejects(sql("INSERT INTO pfa_regimes(workspace_id,client_id,year,version,regime,vat,actor) VALUES(?,?,2026,1,'norma',0,?)",ws,b,me),/pfa_guard/);
  await sql("INSERT INTO cash_workbooks(id,workspace_id,client_id,period,opening,revision,created_by) VALUES('b',?,?,'2026-12',0,'r',?)",ws,a,me);
  for(const [i,dir,sum,ref] of [[1,'in',100000,'F1'],[2,'out',30000,null]])await sql("INSERT INTO cash_work_entries(id,book_id,ordinal,entry_date,direction,amount,description,reference,created_by,kind) VALUES(?,'b',?,'2026-12-02',?,?,?,?,?,'cash')",'e'+i,i,dir,sum,i===1?'Încasare':'Retragere titular',ref,me);
  let r=await send('regime',{regime:'real',vat:false,version:0});assert.deepEqual(r.lines.map(l=>[l.suggested,l.category]),[['income',null],['personal',null]]);assert.equal(r.totals.income,0,'a hint is not counted');
  const [x,y]=r.lines,d=(l,category,version=0,vat=0)=>({key:l.key,category,version,vat});await send('lines',{lines:[d(x,'expense')]},400);await send('lines',{lines:[d(x,'income',0,5)]},400);await send('lines',{lines:[d({key:'c:strain000000'},'income')]},409);
  r=await send('lines',{lines:[d(x,'income'),d(y,'personal')]});assert.deepEqual([r.totals.income,r.totals.personal,r.totals.difference],[100000,30000,100000]);await send('lines',{lines:[d(x,'owner_in')]},409);
  assert.equal((await send('lines',{lines:[d(x,'owner_in',1)]})).totals.income,0);await assert.rejects(sql("UPDATE pfa_lines SET category='income'"),/pfa_guard/);
  const csv=pfaRegisterCSV(await get(),'=A');assert(csv.includes('Aport al titularului'));assert(!/(^|;)"?=A/m.test(csv),'no formulas');await get(a,{code:401});
 }finally{await c.close()}
});
