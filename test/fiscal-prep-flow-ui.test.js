import test from 'node:test';import assert from 'node:assert/strict';
import {prepFlow,prepDisclosure,prepContext} from '../src/fiscal-prep-flow-ui.js';
import {declarationQueueHTML} from '../src/declaration-queue-ui.js';
import {declarationProfilesHTML} from '../src/declaration-profiles-ui.js';
import {fiscalEvidenceHTML} from '../src/fiscal-evidence-work-ui.js';
test('preparation flow has one current step, escaped context and an explicit next action',()=>{
 const h=prepFlow({steps:['Scope','Work','Review'],current:1,hint:'Confirmă datele',context:'<script>firm</script>'});
 assert.equal((h.match(/aria-current="step"/g)||[]).length,1);
 assert.match(h,/aria-current="step"><span aria-hidden="true">2<\/span>Work/);
 assert.match(h,/Confirmă datele/);assert.match(h,/&lt;script&gt;firm&lt;\/script&gt;/);assert.ok(!h.includes('<script>'));
 assert.equal(prepContext([{id:'a',name:'Firmă'}],'a','2026-12'),'Firmă · 2026-12');
 assert.match(prepDisclosure('Dovezi','<p>exact</p>'),/<details class="prep-disclosure [^"]*"><summary>Dovezi/);
 assert.match(prepDisclosure('Dovezi','<p>exact</p>',{open:true}),/ open>/);
});
test('declaration queue and profiles start with scoped next action and no artificial readiness',()=>{
 const clients=[{id:'x',name:'Firma test',cui:'12345678'}];
 let h=declarationQueueHTML(null,{month:'2026-12',clients});assert.match(h,/Alege luna/);assert.match(h,/id="declaration-queue-filter"/);
 h=declarationProfilesHTML(null,{client:'',clients});assert.match(h,/Selectează firma/);assert.doesNotMatch(h,/data-profile-form="create"/);
 const records={profiles:[]};h=declarationProfilesHTML(records,{client:'x',clients});assert.match(h,/Adaugă un profil/);assert.match(h,/Firmă|Firma test/);
});
test('fiscal evidence package shows next action only after scope, retains selection and history',()=>{
 const clients=[{id:'x',name:'Firma test'}],filters={mode:'package',client:'x',period:'2026-12',after:''};
 let h=fiscalEvidenceHTML({filters,data:null,selection:[]},clients);assert.match(h,/Alege firma și luna/);assert.doesNotMatch(h,/data-fe-form="preview"/);
 h=fiscalEvidenceHTML({filters,data:{rows:[],next:null},selection:[],reviews:{rows:[]}},clients);assert.match(h,/Selectează artefactele/);assert.match(h,/data-fe-form="preview"/);assert.match(h,/Revizuiri private salvate \(0\)/);assert.match(h,/disabled>Previzualizează pachetul/);
});
