import test from 'node:test';
import assert from 'node:assert/strict';
import {readinessHTML,readinessCSV} from '../src/monthly-readiness-ui.js';
import {declarationQueueHTML,bindDeclarationQueue} from '../src/declaration-queue-ui.js';
import {declarationProfilesHTML} from '../src/declaration-profiles-ui.js';

const month='2026-12',today='2026-12-27';
const client={id:'firm-a',name:'Firma <script> A',cui:'12345678'};
const ready={...client,priority:'correction',packet_status:'draft',next_date:'2026-12-20',docs_total:2,verified:0,review:1,corrections:0,invalid:1,tasks_total:1,task_done:0,task_open:1,task_waiting:1,task_overdue:1,decl_total:1,decl_open:1,decl_awaiting:0,decl_rejected:0,decl_evidence_issue:0,decl_overdue:1};
test('monthly readiness exposes the real priority and keeps all four exact destinations and scoped filters',()=>{
 const data={period:month,today,rows:[ready],over_limit:false};
 const html=readinessHTML(data,{clients:[client],period:month,client:client.id});
 assert.match(html,/id="readiness-filter"/);assert.match(html,/id="readiness-client" name="client"/);
 assert.match(html,/id="readiness-status"/);assert.match(html,/id="readiness-query" type="search"/);
 assert.match(html,/Termene depășite/);assert.match(html,/Firme de urmărit/);
 assert.match(html,/data-ready-open="archive" data-ready-client="firm-a" class="btn secondary small"/);
 for(const route of ['archive','work','declaration-work','hub'])assert.equal((html.match(new RegExp('data-ready-open="'+route+'"','g'))||[]).length,1);
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
 const filtered=readinessHTML(data,{clients:[client],period:month,status:'reviewed'});
 assert.match(filtered,/Nicio firmă în această selecție/);assert.match(filtered,/id="readiness-export" class="btn secondary small" disabled/);
 assert.doesNotMatch(readinessHTML({...data,over_limit:true,limit:500},{period:month}),/data-ready-open=/);
 assert.match(readinessCSV(data.rows,month),/12345678/);
});
const queueRow={id:'declaration-1',client_id:client.id,client_name:client.name,cui:client.cui,form_code:'D406',title:'SAF-T',report_period:month,variant:'initiala',work_month:month,due_date:'2026-12-20',state:'submitted',is_overdue:false,is_due_today:false,declaration_available:true,receipt_available:false,evidence_issue:false};
const queueData={month,from:'2026-11',scope:'backlog',filter:'all',client:'',today,rows:[queueRow],summary:{total:1,overdue:0,due_today:0,awaiting_receipt:1,correction:0,evidence_issue:0,completed:0},truncated:false};
test('declaration queue uses native filter controls, explicit saved dates, manual source status and exact navigation',async()=>{
 const html=declarationQueueHTML(queueData,{clients:[client]});
 for(const id of ['declaration-queue-month','declaration-queue-client','declaration-queue-scope','declaration-queue-status'])assert.match(html,new RegExp('id="'+id+'"'));
 assert.match(html,/Recipisă de verificat/);assert.match(html,/Termen salvat/);assert.match(html,/data-declaration-queue-open="declaration-1">Verifică recipisa/);
 assert.match(html,/data-declaration-queue-csv/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
 assert.match(declarationQueueHTML({...queueData,truncated:true,cap:1}),/Listă parțială/);
 const button={disabled:false,isConnected:true,dataset:{declarationQueueOpen:queueRow.id}},calls=[];
 bindDeclarationQueue({root:{querySelector:()=>null,querySelectorAll:()=>[button]},data:queueData,onOpen:(...args)=>calls.push(args)});
 await button.onclick();assert.deepEqual(calls,[[client.id,month,queueRow.id]]);
 button.dataset.declarationQueueOpen='forged';await button.onclick();assert.equal(calls.length,1);
});
const profile={id:'profile-a',revision:'rev-a',form_code:'D406',title:'SAF-T <script>',variant:'initiala',cadence:'monthly',applicability:'required',source_url:'https://www.anaf.ro/declaratii/',note:'Verificat manual',generated_count:2,updated_at:today,archived_at:null};
test('profile list is scannable with native details and preserves review, preview and archive forms',()=>{
 const html=declarationProfilesHTML({profiles:[profile,{...profile,id:'profile-b',archived_at:today}]},{client:client.id,clients:[client],month});
 assert.match(html,/<select name="client"/);assert.match(html,/Profiluri active/);assert.match(html,/Marcate aplicabile/);
 assert.match(html,/wf-summary-show">Deschide profilul/);assert.match(html,/wf-summary-hide">Restrânge profilul/);
 for(const form of ['create','update','preview','archive'])assert.equal((html.match(new RegExp('data-profile-form="'+form+'"','g'))||[]).length,1);
 assert.match(html,/name="revision" type="hidden" value="rev-a"/);assert.match(html,/name="profile" type="hidden" value="profile-a"/);
 assert.match(html,/name="work_month" value="2026-12"/);assert.match(html,/name="confirm" type="checkbox" required/);
 assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);
 const empty=declarationProfilesHTML({profiles:[]},{client:client.id,clients:[client],month});assert.match(empty,/wf-profile-create" open/);
 const loading=declarationProfilesHTML(null,{client:client.id,clients:[client],month});assert.match(loading,/Se încarcă profilurile/);
});
