import test from 'node:test';import assert from 'node:assert/strict';import {inspectD390Arithmetic as inspect,D390_ARITHMETIC_SOURCE} from '../src/anaf-form-preflight.js';
const context={expectedCui:'9999999999',expectedPeriod:'2026-12'};
const ns='mfp:anaf:dgti:d390:declaratie:v3';
const make=(body,control='62',dRec='0',year='2026',month='12',cui='9999999999')=>'<declaratie390 xmlns="'+ns+'" an="'+year+'" luna="'+month+'" cui="'+cui+'" d_rec="'+dRec+'" totalPlata_A="'+control+'">'+body+'</declaratie390>';
const summary=(count='2',l='100',a='-40',total='60')=>'<rezumat nrOPI="'+count+'" bazaL="'+l+'" bazaT="0" bazaA="'+a+'" bazaP="0" bazaS="0" bazaR="0" total_baza="'+total+'"/>';
const op=(type,base,extra='')=>'<operatie tip="'+type+'" baza="'+base+'" denO="PRIVATE_NAME" codO="PRIVATE_ID" '+extra+'/>';
test('D390 original exact signed whole lei checks, count and +count control, keeps COS separately',()=>{
 const r=inspect(make(summary()+op('L','100')+op('A','-40')),context);assert.equal(r.status,'concordant');assert.equal(r.operations,2);assert.equal(r.consignment_rows,0);assert.equal(r.metrics.length,9);assert.deepEqual(r.metrics.find(x=>x.key==='totalPlata_A'),{key:'totalPlata_A',declared:'62',observed:'62',difference:'0',matches:true});assert.equal(r.official_validation,'not_run');assert.doesNotMatch(JSON.stringify(r),/PRIVATE_NAME|PRIVATE_ID/);
 const cos=inspect(make(summary()+'<cos tip="A" den_m1="PRIVATE_NAME"/>'+op('L','100')+op('A','-40')),context);assert.equal(cos.status,'concordant');assert.equal(cos.consignment_rows,1);
 assert.equal(D390_ARITHMETIC_SOURCE.annex_sha256,'83ff54cee3c1a636e29a9a8556a92d06ef515f9f2424c36eb20c8d17d3f5ffec');
});
test('discrepancies in summary/control and stated sign rule, never XSD or tax validity',()=>{
 const r=inspect(make(summary('3','99','-40','59')+op('L','100')+op('A','-40'),'61'),context);assert.equal(r.status,'differences');assert.equal(r.metrics.find(x=>x.key==='nrOPI').difference,'1');assert.equal(r.metrics.find(x=>x.key==='bazaL').difference,'-1');assert.equal(r.metrics.find(x=>x.key==='totalPlata_A').difference,'-1');
 const rect=inspect(make(summary()+op('L','100')+op('A','-40'),'62','1'),context);assert.equal(rect.condition_issues,1);assert.equal(rect.status,'differences');assert.equal(rect.rectificative,true);
 const zero=inspect(make(summary('2','100','0','100')+op('L','100')+op('A','0'),'102'),context);assert.equal(zero.condition_issues,1);
});
test('unknown/incomplete/unsafe/mismatched forms never yield partial totals',()=>{
 const bad=[make(summary()+op('L','100.20')+op('A','-40')),make(summary()+op('Q','100')+op('A','-40')),make(summary()+summary()+op('A','-40')),make(summary()+op('L','100')+'<unknown/>'),make(summary()+op('L','100')+'<cos><operatie/></cos>'),make(summary()+op('L','100')+'<x:operatie xmlns:x="urn:other" tip="L" baza="2"/>'),make(summary()+op('L','100')+'unexpected text'),make(summary()+op('L','100')+'<![CDATA[unexpected text]]>'),make(summary()+op('L','100'),'1','0','2026','11'),make(summary()+op('L','100'),'1','0','2026','12','87654321'),make(summary()+op('L','1000000000000000')),make(summary()+op('L','1').repeat(501)),make(op('L','100')),make(summary()+op('L','100'),'not-number'),make(summary()+op('L','100'),'1','x')];
 for(const x of bad){const r=inspect(x,context);assert.equal(r.status,'unavailable',x.slice(0,100));assert.equal(r.metrics,undefined)}
 const huge='999999999999999',big=inspect(make(summary('2',huge,'-'+huge,'0')+op('L',huge)+op('A','-'+huge),'2'),context);assert.equal(big.status,'concordant');
});
