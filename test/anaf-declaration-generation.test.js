import test from 'node:test';
import assert from 'node:assert/strict';
import {generateAnafDeclaration,ANAF_GENERATION_CATALOG,D300_GENERATION_FIELDS,D100_CANDIDATE_CODES} from '../src/anaf-declaration-generation.js';
const header={period:'2026-03',reviewed:true,company:{cui:'12345678',name:'FICTIV & TEST SRL',address:'Str Fictiva 1'},declarant:{surname:'Model',givenName:'Ana',role:'Contabil'}};
const d100=(obligations=[{code:'121',amount:'1000'}])=>({...structuredClone(header),form:'D100',obligations});
const evidence=(code='301',period='0326',due='250426')=>{const stem='10'+code+'01'+period+due+'0000';return stem+String([...stem].reduce((n,c)=>n+Number(c),0)%100).padStart(2,'0')};
const d300=(fields={})=>({...structuredClone(header),form:'D300',fields:{
 depusReprezentant:'0',bifa_interne:'0',temei:'0',banca:'Banca fictiva',cont:'Cont fictiv',caen:'4941',tip_decont:'L',pro_rata:'100.00',bifa_cereale:'N',bifa_mob:'N',bifa_disp:'N',bifa_cons:'N',solicit_ramb:'N',nr_evid:evidence(),totalPlata_A:'0',
 R17_1:'0',R17_2:'0',R27_1:'0',R27_2:'0',R28_2:'0',R29_2:'0',R30_2:'0',R31_2:'0',R32_2:'0',R33_2:'0',R34_2:'0',R35_2:'0',R36_2:'0',R37_2:'0',R38_2:'0',R39_2:'0',R40_2:'0',R41_2:'0',R42_2:'0',...fields
}});
test('D100 candidate contains current published namespace and explicitly reviewed values only',()=>{
 const r=generateAnafDeclaration(d100([{code:'121',amount:'1000'},{code:'604',amount:'50'}]));
 assert.equal(r.filename,'D100_2026-03_CANDIDAT.xml');
 assert.equal(r.validation_status,'schema-candidate-needs-official-validation');
 assert.match(r.xml,/xmlns="mfp:anaf:dgti:d100:declaratie:v2"/);
 assert.match(r.xml,/den="FICTIV &amp; TEST SRL"/);
 assert.match(r.xml,/totalPlata_A="2100"/);
 assert.match(r.xml,new RegExp('cod_oblig="121" cod_bugetar="5503XXXXXX" scadenta="25.04.2026" nr_evid="'+evidence('121')+'" suma_dat="1000" suma_ded="0" suma_plata="1000" suma_rest="0" cota="1" suma_redu="0"'));
 assert.match(r.xml,/cod_oblig="604"[^\n]+suma_plata="50"/);
 assert.ok(r.warnings.some(x=>x.includes('bifa_impozit_minim')));
});
test('D100 December carries into January 2027 with nominal payment evidence; never a due-date promise',()=>{
 const r=generateAnafDeclaration({...d100(),period:'2026-12'});
 assert.match(r.xml,new RegExp('scadenta="25.01.2027" nr_evid="'+evidence('121','1226','250127')+'"'));
 assert.ok(r.warnings.some(x=>x.includes('nominală')));
});
test('D100 rejects unsupported period, obligations, duplicates, non-integer or overflow and scope injection',()=>{
 const invalid=[
 {...d100(),period:'2027-03'},{...d100(),period:'2026-02'},
 d100([{code:'103',amount:'1'}]),d100([{code:'121',amount:'1'},{code:'121',amount:'2'}]),
 d100([{code:'121',amount:'1.00'}]),d100([{code:'121',amount:1}]),
 d100([{code:'121',amount:'-1'}]),d100([{code:'121',amount:'999999999999999'}]),
 d100([{code:'121',amount:'1',suma_ded:'3'}]),{...d100(),reviewed:false},
 {...d100(),company:{...header.company,cui:'RO12345678'}},{...d100(),declarant:{...header.declarant,surname:'A\u0000B'}}
 ];for(const i of invalid)assert.throws(()=>generateAnafDeclaration(i));
});
test('D300 exact official XSD field names and namespace; no inferred zero entries',()=>{
 const r=generateAnafDeclaration(d300());
 assert.match(r.xml,/xmlns="mfp:anaf:dgti:d300:declaratie:v12"/);
 assert.match(r.xml,/\bcaen="4941"/);
 assert.match(r.xml,/\bR42_2="0"/);
 assert.doesNotMatch(r.xml,/\bR1_1=/);
 assert.equal(r.validation_status,'schema-candidate-needs-official-validation');
 assert.equal(D300_GENERATION_FIELDS.length,122);
 assert.ok(r.warnings.some(x=>x.includes('R69_1')));
});
test('D300 rejects wrong fields/types, missing XSD-required, missing explicit aggregate, invalid CAEN and evidence',()=>{
 const missing=d300();delete missing.fields.banca;
 const missingRow=d300();delete missingRow.fields.R35_2;
 for(const i of [missing,missingRow,d300({luna:'4'}),d300({R69_1:'10'}),d300({caen:'0000'}),d300({solicit_ramb:'Y'}),d300({pro_rata:'100.1'}),d300({R28_2:0}),d300({R28_2:'1000000000000000'}),d300({nr_evid:'10301010326250426000099'}),d300({nr_evid:evidence('302')}),d300({nr_evid:evidence('301','0226')}),d300({nr_evid:evidence('301','0326','310426')}),d300({depusReprezentant:'1'}),d300({temei:'2'}),d300({cuiSuccesor:'1234567890123'}),d300({bifa_interne:'1',R1_1:'0'})]){
  assert.throws(()=>generateAnafDeclaration(i));
 }
});
test('D300 checks explicit declared arithmetic with exact signed integer math',()=>{
 const valid=d300({R17_2:'200',R28_2:'100',R32_2:'100',R34_2:'100',R37_2:'100',R41_2:'100'});
 assert.match(generateAnafDeclaration(valid).xml,/\bR41_2="100"/);
 for(const bad of [{R34_2:'99'},{R41_2:'99'},{R35_2:'10',R38_2:'1'},{solicit_ramb:'D'}])assert.throws(()=>generateAnafDeclaration({...valid,fields:{...valid.fields,...bad}}));
});
test('catalog complete as reference not falsely implemented; immutably distinct coverage',()=>{
 for(const form of ['D100','D101','D112','D212','D300','D390','D394','D406','D700','D710','A4202','F4109','S1002','S1003','S1004','S1005'])assert.ok(ANAF_GENERATION_CATALOG.some(c=>c.form===form&&c.source_url.startsWith('https://')));
 assert.deepEqual(ANAF_GENERATION_CATALOG.filter(c=>c.coverage==='xml-candidate').map(c=>c.form),['D100','D300']);
 assert.deepEqual(D100_CANDIDATE_CODES.map(c=>c.code),['121','150','604','605']);
 assert.throws(()=>generateAnafDeclaration({...d100(),form:'D406'}));
});
