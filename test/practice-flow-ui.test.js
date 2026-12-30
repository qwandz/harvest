import test from 'node:test';
import assert from 'node:assert/strict';
import {practiceFlowGuide,practiceBoundary,practiceScope,practicePrimary} from '../src/practice-flow-ui.js';
import {practiceHTML} from '../src/practice-worklog-ui.js';
import {teamCapacityHTML} from '../src/team-capacity-ui.js';
import {practiceFeesRenewalsHTML} from '../src/practice-fees-renewals-ui.js';
import {mountOwnerTaskTimer} from '../src/owner-task-timer-ui.js';
import {mountPracticeLifecycleEvidence} from '../src/practice-lifecycle-evidence-ui.js';
import {mountActivityTariffAnnex} from '../src/activity-tariff-annex-ui.js';
import {mountDocumentSecurityReview} from '../src/document-security-review-ui.js';
import {mountPrivateClientDigest} from '../src/private-client-digest-ui.js';
function fake(){return{isConnected:true,innerHTML:'',addEventListener(){},removeEventListener(){},querySelectorAll(){return []}}}
test('step guide reports exactly one current step and escapes scope / text; boundaries preserve detailed limits',()=>{
 const html=practiceFlowGuide({step:2,steps:['Alege','<Editor>','Istoric'],next:'<Acțiune>',scope:'<Firmă>'});
 assert.equal((html.match(/aria-current="step"/g)||[]).length,1);
 assert.match(html,/data-completed="true"/);assert.match(html,/&lt;Editor&gt;/);assert.match(html,/&lt;Firmă&gt;/);assert.doesNotMatch(html,/<Editor>/);
 assert.match(practiceBoundary('Fără efect extern','Nu se fac plăți.'),/<details[^>]*>/);assert.match(practiceBoundary('Fără efect extern','Nu se fac plăți.'),/Nu se fac plăți\./);
 assert.equal(practiceScope([{id:'a',name:'Firmă A'}],'a','2026-12'),'Firmă A · 2026-12');
 assert.match(practicePrimary('<button class="btn secondary small" disabled>Salvează</button>'),/practice-flow-primary" disabled/);
});
test('private document/security and cabinet tools retain explicit firm selection before any operation',()=>{
 for(const [fn,mode] of [[mountOwnerTaskTimer,''],[mountPracticeLifecycleEvidence,'engagements'],[mountPracticeLifecycleEvidence,'runbooks'],[mountActivityTariffAnnex,''],[mountDocumentSecurityReview,''],[mountPrivateClientDigest,'']]){
  const root=fake(),no=()=>assert.fail('Unexpected network before explicit scope');
  const dispose=fn(root,{mode,clients:[{id:'a',name:'Firmă <A>'}],api:no,post:no});assert.match(root.innerHTML,/PASUL URMĂTOR/);assert.match(root.innerHTML,/aria-current="step"/);assert.match(root.innerHTML,/Firmă &lt;A&gt;/);assert.doesNotMatch(root.innerHTML,/name="confirm"/);dispose();
 }
});
test('worklog directs the accountant to the active editor first, keeps existing data accessible and does not tick approval',()=>{
 const filters={client:'a',period:'2026-12'},clients=[{id:'a',name:'Firma A',cui:'123'}],plan={id:'p',planned_minutes:120,fee_minor:10000,currency:'RON',scope:'Servicii',revision:'r'},row={client_name:'Firma A',plan,recorded_minutes:60,entry_count:1,archived_count:0,remaining_minutes:60};
 const data={client:'a',period:filters.period,today:'2026-12-30',rows:[row],logs:[],totals:{planned_minutes:120,recorded_minutes:60,planned_clients:1,entry_count:1,archived_count:0,fees:[]}};
 const html=practiceHTML(clients,{filters,data,editor:{kind:'plan',item:plan}});
 assert.ok(html.indexOf('id="practice-editor-form"')<html.indexOf('Sinteza lunii, plan și jurnal'));
 assert.match(html,/<details class="practice-flow-detail [^"]*"><summary>Sinteza lunii, plan și jurnal/);
 assert.match(html,/name="confirm" required/);assert.doesNotMatch(html,/name="confirm"[^>]*checked/);
 assert.match(practiceHTML(clients,{filters,data}),/Adaugă timp/);
});
test('capacity and fee guides reflect missing effort and separate explicit declarations, never inferred values',()=>{
 const st={filters:{mode:'capacity',period:'2026-12',member:'m'},members:[{id:'m',name:'Colaborator'}],data:{summary:{available_minutes:null,planned_minutes:0,estimated_count:0,task_count:0,remaining_minutes:null,overloaded:null},rows:[],next:null}};
 assert.match(teamCapacityHTML(st),/Declară disponibilitatea lunară/);
 assert.match(teamCapacityHTML({...st,data:{...st.data,summary:{...st.data.summary,available_minutes:60,task_count:1}}}),/Completează estimările lipsă/);
 const fee=practiceFeesRenewalsHTML({filters:{mode:'fees',client:'a',period:'2026-12'},data:{today:'2026-12-30',totals:[],rows:[]}},[{id:'a',name:'Firma A'}]);
 assert.match(fee,/Declară primul onorariu al lunii/);assert.match(fee,/practice-flow-primary[^>]*data-pfr="new-fee"/);
});
