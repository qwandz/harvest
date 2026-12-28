import test from 'node:test';
import assert from 'node:assert/strict';
import {grantStudioHTML,parseStudioDecimal} from '../src/grant-studio-ui.js';
import {emptyGrantStudio} from '../src/grant-studio-model.js';

const context=()=>({
 stage:'requirements',review:{id:'r',title:'<img src=x onerror=alert(1)>',source_url:'https://ec.europa.eu/info/funding-tenders/',revision:'r1'},clientName:'<script>bad</script>',draft:emptyGrantStudio(),readonly:false,raw:new Map(),docMeta:new Map(),stale:new Set(),docs:[],offset:0,next:null,loadingDocs:false,loadedDocs:true,calculation:null,dirty:false
});
test('studio decimal conversion preserves exact cents and explicit unknowns',()=>{
 assert.equal(parseStudioDecimal(''),null);assert.equal(parseStudioDecimal('0'),0);assert.equal(parseStudioDecimal('10,01'),1001);
 assert.equal(parseStudioDecimal('-2,10',{signed:true}),-210);assert.equal(parseStudioDecimal('1000000000,00'),100_000_000_000);
 for(const bad of ['10.001','1e3','0x11','-1','1000000000,01','1 000'])assert.throws(()=>parseStudioDecimal(bad));
 assert.equal(parseStudioDecimal('100',{max:10_000}),10000);assert.throws(()=>parseStudioDecimal('100,01',{max:10_000}));
});
test('studio renders exactly the selected stage and escapes source and firm text',()=>{
 const ctx=context();
 let html=grantStudioHTML(ctx,'client=one&review=two');
 assert.equal((html.match(/aria-current="step"/g)||[]).length,1);
 assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<script>'));assert.ok(html.includes('data-gs-path="budget.guide.rateBps"'));
 assert.ok(!html.includes('data-gs-path="project.title"'));assert.ok(!html.includes('data-gs-path="forecast.openingCashCents"'));
 ctx.stage='documents';ctx.draft.forecast.months.push({month:''});html=grantStudioHTML(ctx);
 assert.ok(html.includes('Originalele firmei'));assert.ok(html.includes('Încarcă document'));assert.ok(!html.includes('data-gs-path="budget.guide.rateBps"'));
 ctx.stage='project';html=grantStudioHTML(ctx);assert.ok(html.includes('data-gs-path="project.title"'));assert.ok(html.includes('Nu generăm o cerere'));
 ctx.stage='finances';html=grantStudioHTML(ctx);assert.ok(html.includes('Niciun rezultat nu este calculat în browser'));assert.ok(html.includes('Necunoscut'));
});
test('studio only displays saved server amounts and blocks freeze before readiness',()=>{
 const ctx=context();ctx.stage='final';ctx.calculation={readyToFreeze:false,readinessIssues:['Verifică sursa <unsafe>'],checklist:{confirmed:1,notApplicable:0,remaining:2},budget:{grantCents:501,eligibleCents:null},forecast:{}};
 let html=grantStudioHTML(ctx);assert.ok(html.includes('5,01 EUR'));assert.ok(html.includes('Necunoscut'));assert.ok(html.includes('Verifică sursa &lt;unsafe&gt;'));
 assert.match(html,/data-gs-act="freeze" disabled/);
 ctx.dirty=true;html=grantStudioHTML(ctx);assert.ok(!html.includes('5,01 EUR'));assert.ok(html.includes('modificări nesalvate'));
 ctx.dirty=false;ctx.stale.add('doc');html=grantStudioHTML(ctx);assert.ok(!html.includes('5,01 EUR'));assert.ok(html.includes('necesită reconfirmare'));
 ctx.stale.clear();ctx.frozen={};ctx.readonly=true;html=grantStudioHTML(ctx,'client=c&review=r');assert.ok(html.includes('/api/grant-studio/export?client=c&amp;review=r'));assert.ok(!html.includes('data-gs-save-button'));assert.ok(!html.includes('data-gs-freeze-button'));
});
