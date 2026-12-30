import test from 'node:test';
import assert from 'node:assert/strict';
import {declarationsFor,d300Draft,monthsOf} from '../src/declaration-desk.js';
import {buildD300,d300Evidence} from '../src/declaration-desk-ui.js';
import {unknown} from '../src/tax-vector.js';
const facts=o=>Object.fromEntries(Object.entries({vat:unknown,frequency:unknown,regime:unknown,staff:unknown,eu:unknown,saft:unknown,...o}).map(([k,value])=>[k,{value,changed:false,seq:0}]));
const all={vat:'Înregistrare normală',frequency:'Trimestrial',regime:'Microîntreprindere',staff:'Da',eu:'Nu',saft:'Aplicabil'};
test('unknown facts are asked and never become an obligation',()=>{
 const r=declarationsFor(facts({}),'2026-12');assert.deepEqual(r.declarations,[]);assert.deepEqual(r.ask.map(x=>x.key),['vat','eu','staff','regime','saft']);
});
test('quarterly forms appear only at the end of the quarter, with real calendar dates',()=>{
 assert.deepEqual(declarationsFor(facts(all),'2026-11').declarations.map(x=>x.form),['D112']);
 const r=declarationsFor(facts(all),'2026-12');assert.deepEqual(r.ask,[]);
 assert.deepEqual(Object.fromEntries(r.declarations.map(x=>[x.form,x.period+' '+x.due])),{D112:'2026-12 2027-01-25',D300:'2026-T4 2027-01-25',D100:'2026-T4 2027-01-25',D394:'2026-T4 2027-01-30',D406:'2026-T4 2027-01-31'});
 const jan=declarationsFor(facts({...all,frequency:'Lunar'}),'2026-01').declarations;assert.equal(jan.find(x=>x.form==='D394').due,'2026-02-28');
 const nov=declarationsFor(facts({...all,frequency:'Lunar'}),'2026-11').declarations.find(x=>x.form==='D300');assert.equal(nov.due,'2026-12-21');assert.match(nov.due_note,/25 decembrie/);
 assert.equal(declarationsFor(facts({...all,vat:'Neînregistrat'}),'2026-12').declarations.some(x=>['D300','D394'].includes(x.form)),false);
 assert.deepEqual(monthsOf('2026-12','Trimestrial'),['2026-10','2026-11','2026-12']);
});
const client={cui:'87654321',name:'DEMO CLIENT SRL'};
const doc=(o={},status='approved')=>({id:Math.random()+'',name:'x',status,last:'2026-12',data:JSON.stringify({number:'1',date:'2026-12-05',currency:'RON',reverse:'no',cashVAT:'no',seller:{cui:'12345678',name:'F'},buyer:{cui:'87654321',name:'D'},lines:[{net:100,vat:21,vatRate:21,deduction:''}],...o})});
const sale={seller:{cui:'RO87654321'},buyer:{cui:'12345678',name:'B'}};
test('only clear invoices reach a row; the rest is listed with its reason',()=>{
 const r=d300Draft([doc(),doc({lines:[{net:200,vat:42,vatRate:21,deduction:'N50'},{net:50,vat:5.5,vatRate:11,deduction:''}]}),doc({...sale,lines:[{net:1000,vat:210,vatRate:21}]}),doc({},'review'),doc({currency:'EUR'}),doc({reverse:'yes'}),doc({cashVAT:'yes'}),doc({lines:[{net:1,vat:0,vatRate:0}]}),doc({date:'2027-01-02'})],client);
 assert.equal(r.used,3);assert.deepEqual(r.fields,{R9_1:'1000',R9_2:'210',R10_1:'0',R10_2:'0',R22_1:'300',R22_2:'63',R23_1:'50',R23_2:'6',R28_2:'48'});
 assert.deepEqual(r.left.map(x=>x.reason.split(':')[0]),['Neaprobată','În valută','Taxare inversă','TVA la încasare','Cota 0%','Dată în afara perioadei']);
});
const identity={address:'Str. Exemplu 1',bank:'BANCA DEMO',iban:'RO49AAAA1B31007593840000',caen:'6920',surname:'Exemplu',given:'Ana',role:'Administrator',prorata:'0'};
const fields={R9_1:'1000',R9_2:'210',R10_1:'0',R10_2:'0',R22_1:'300',R22_2:'63',R23_1:'0',R23_2:'0',R28_2:'63',R35_2:'0',R38_2:'20'};
test('the XML carries the totals of the official annex and refuses inconsistent VAT',()=>{
 const xml=buildD300({client,month:'2026-12',quarterly:true,identity,fields}).xml,a=k=>xml.match(new RegExp(' '+k+'="([^"]*)"'))?.[1];
 assert.deepEqual(['R17_2','R27_2','R32_2','R34_2','R37_2','R40_2','R41_2','R42_2','tip_decont'].map(a),['210','63','63','147','147','20','127','0','T']);
 const sum=[...xml.matchAll(/ R\d\w*="(-?\d+)"/g)].reduce((s,m)=>s+Number(m[1]),0);assert.equal(a('totalPlata_A'),String(sum));
 assert.equal(a('nr_evid'),d300Evidence('2026-12','T'));assert.match(d300Evidence('2026-12','T'),/^10302011226250127\d{6}$/);
 assert.throws(()=>buildD300({client,month:'2026-12',identity,fields:{...fields,R9_2:'300'}}),/nu corespunde/);
 assert.throws(()=>buildD300({client,month:'2026-12',identity,fields:{...fields,R35_2:''}}),/toate sumele/);
 assert.throws(()=>buildD300({client,month:'2027-01',identity,fields}));
});
