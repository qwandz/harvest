import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectHeader,inspectXML,mountAmef,amefPanel} from '../src/amef-check.js';
import {DECLARATION_FORMS} from '../src/declaration-forms.js';
const ns='mfp:anaf:dgti:a4202:declaratie:v1';
const scope={period:'2026-02',cui:'RO12345678'};
const element=(localName,attrs,children=[])=>({namespaceURI:ns,localName,getAttribute:k=>attrs[k]??null,children});
const report=element('rT',{idR:'r1'});
const header=(attrs={},children=[report])=>element('msj',{idM:'m1',an:'2026',luna:'2',cif:'12345678',...attrs},children);
test('A4202 reports missing optional fields and blocks conflicting identifiers',()=>{
 assert.deepEqual(inspectHeader(header(),scope),{idM:'m1',idR:'r1',missing:[]});
 assert.deepEqual(inspectHeader(header({cif:null,luna:null,an:null}),scope).missing,['an','lună','CUI']);
 for(const xml of [header({cif:'98765432'}),header({an:'2025'}),header({luna:'12'}),header({idM:'x'.repeat(29)}),header({},[]),header({},[report,report]),{...header(),namespaceURI:'a4200'}])assert.throws(()=>inspectHeader(xml,scope));
});
test('no photo, DTD, entity declaration or empty XML can be used for a check',async()=>{
 for(const file of [new File(['abc'],'bon.jpg'),new File(['<!DOCTYPE x>'],'a.xml'),new File(['<!ENTITY x>'],'a.xml'),new File([],'a.xml')])await assert.rejects(inspectXML(file,scope));
 assert.doesNotMatch(mountAmef.toString(),/fetch\(|localStorage/);
 assert.match(amefPanel,/Nu este recipisă/);
 for(const code of ['A4202','A4200','F4105','F4109','F4110']){
  const item=DECLARATION_FORMS.find(x=>x[0]===code);
  assert.equal(item[3],'https://static.anaf.ro/static/10/Anaf/Declaratii_R/'+code.slice(1)+'.html');
 }
});
