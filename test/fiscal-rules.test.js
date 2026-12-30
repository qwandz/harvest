import test from 'node:test';import assert from 'node:assert/strict';
import {openCabinet,seedCabinet} from './support/cabinet.js';import {reportMonths,ruleAffects} from '../src/fiscal-rules.js';
import {requireRule} from '../src/fiscal-rules-ui.js';import {FISCAL_RULE_VERSIONS} from '../src/fiscal-rule-review.js';
import {fiscalAnswer} from '../src/monthly-readiness.js';import {readinessIssues} from '../src/monthly-readiness-ui.js';
test('report periods and affected declarations',()=>{
 assert.deepEqual(reportMonths('2026-T2'),['2026-04','2026-06']);assert.deepEqual(reportMonths('2026-S2'),['2026-07','2026-12']);assert.deepEqual(reportMonths('2026'),['2026-01','2026-12']);assert.equal(reportMonths('2026-13'),null);
 const rule={rule:'vat',first_period:'2025-08',last_period:'2026-12'},row={form_code:'D300',report_period:'2026-T1',state:'accepted'};
 assert.equal(ruleAffects(rule,row),true);assert.equal(ruleAffects(rule,{...row,report_period:'2027-01'}),false);assert.equal(ruleAffects(rule,{...row,form_code:'D112'}),false);assert.equal(ruleAffects(rule,{...row,state:'not_required'}),false);
 assert.equal(ruleAffects(rule,{...row,report_period:'altul'}),true,'an unreadable period is shown, not hidden');
});
test('no obligations is not the same as an empty profile, and every blocker is listed',()=>{
 const r={decl_total:0,decl_not_required:0,vector_seen:0};assert.equal(fiscalAnswer(r)[0],'incomplete');assert.equal(fiscalAnswer({...r,vector_seen:1})[0],'unchecked');assert.equal(fiscalAnswer({...r,decl_total:2,decl_not_required:2})[1],'Verificat, fără obligații');
 const all=readinessIssues({...r,corrections:1,task_overdue:2,decl_rejected:1,review:3,tasks_total:0,packet_status:'draft'}).join('|');for(const x of ['acte de corectat','sarcini restante','declarații respinse','acte de verificat','Lipsește confirmarea','Fără sarcini','necompletat'])assert.match(all,new RegExp(x));
});
test('a withdrawn rule stops its control, lists the affected files and asks for analysis once',{timeout:90000},async()=>{
 const cab=await openCabinet();try{
  const s=await seedCabinet(cab),{json,post,DB}=cab,client=(await json('/clients',{cookie:s.owner})).clients[0],api=p=>json(p,{cookie:s.owner}),id=FISCAL_RULE_VERSIONS.vat;
  const add=(n,form,period,month)=>DB.prepare("INSERT INTO declaration_work(id,workspace_id,client_id,form_code,title,report_period,variant,work_month,due_date,state,note,revision,created_by) SELECT ?,workspace_id,id,?,'x',?,'v',?,'2026-12-28','planned','n','rev-'||?,(SELECT id FROM users WHERE workspace_id=clients.workspace_id AND role='accountant' LIMIT 1) FROM clients WHERE id=?").bind(n,form,period,month,n,client.id).run();
  await add('d1','D300','2026-10','2026-10');await add('d2','D112','2026-11','2026-11');await add('d3','D300','2027-01','2027-01');
  await DB.prepare("INSERT INTO work_month_seals(id,workspace_id,client_id,period,version,state,source_hash,snapshot,report,reason,actor) SELECT 'seal',workspace_id,id,'2026-10',1,'sealed',?,'[]','{}','x',(SELECT id FROM users WHERE workspace_id=clients.workspace_id AND role='accountant' LIMIT 1) FROM clients WHERE id=?").bind('a'.repeat(64),client.id).run();
  await requireRule(api,id);assert.deepEqual((await api('/fiscal-rules')).impact,[]);
  const v={id:'RO-VAT-2027-v1',rule:'vat',act:'Act de probă',article:'art. 1',source_url:'https://static.anaf.ro/x.pdf',published:'2026-12-20',effective:'2027-01-01',first_period:'2027-01',last_period:'2027-06',approver:'Contabil Test',confirm:true};
  for(const bad of [{last_period:'2028-01'},{first_period:'2026-12'},{source_url:'https://example.com/x'},{approver:''},{published:''}])await post('/platform/fiscal-rule',{...v,...bad},s.owner,400);
  await post('/platform/fiscal-rule',v,s.foreign,403);await post('/platform/fiscal-rule',v,s.owner,201);await post('/platform/fiscal-rule',v,s.owner,409);
  await post('/platform/fiscal-rule-withdraw',{id,reason:'Cotă modificată prin act nou',confirm:true},s.owner);await post('/platform/fiscal-rule-withdraw',{id,reason:'Încă o dată',confirm:true},s.owner,409);
  await assert.rejects(requireRule(api,id),/retrasă/);await requireRule(api,FISCAL_RULE_VERSIONS.payroll);
  const [impact]=(await api('/fiscal-rules')).impact;assert.deepEqual(impact.affected.map(x=>[x.form_code,x.report_period,x.closed,x.requested]),[['D300','2026-10',true,false]]);
  assert.deepEqual((await json('/fiscal-rules',{cookie:s.foreign})).impact[0].affected,[],'another cabinet sees only its own firms');
  assert.equal((await post('/fiscal-rules/analysis',{id,confirm:true},s.owner,201)).created,1);assert.equal((await post('/fiscal-rules/analysis',{id,confirm:true},s.owner,201)).created,0);
  const seal=await DB.prepare("SELECT state,version FROM work_month_seals WHERE id='seal'").first();assert.deepEqual({...seal},{state:'sealed',version:1});
  await assert.rejects(DB.prepare("UPDATE fiscal_rule_versions SET last_period='2030-12' WHERE rule='payroll'").run());await assert.rejects(DB.prepare('DELETE FROM fiscal_rule_versions').run());
  await cab.call('/fiscal-rules',{cookie:s.client,code:403});
 }finally{await cab.close()}
});
