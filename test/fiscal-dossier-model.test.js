import test from 'node:test';
import assert from 'node:assert/strict';
import {fiscalDossierRange,projectFiscalDossier,FISCAL_DOSSIER_KINDS} from '../src/fiscal-dossier-model.js';

const run=(kind,source,control=null,report_period='2024-02',truncated=false)=>projectFiscalDossier({kind,source,control,report_period,truncated});
const segment=(id,index,total=2,override={})=>({
 id,current:true,inspection:{sha256:id.padStart(64,'a'),namespace:'mfp:anaf:dgti:d406:declaratie:v1',company_match:true,period_match:true,period_comparison_basis:'calendar_dates',metadata:{segment_index:index,total_segments:total,default_currency:'RON',audit_file_version:'2.4',audit_file_country:'RO',sections:{Header:1,MasterFiles:1,GeneralLedgerEntries:0,SourceDocuments:0}},...override}
});
const codes=r=>r.findings.map(f=>f.code);
test('exact month, quarter, semester, year and invalid period boundaries',()=>{
 assert.deepEqual(fiscalDossierRange('2024-02'),{from:'2024-02-01',to:'2024-02-29',months:['2024-02']});
 assert.equal(fiscalDossierRange('2023-02').to,'2023-02-28');
 assert.deepEqual(fiscalDossierRange('2024-T2').months,['2024-04','2024-05','2024-06']);
 assert.equal(fiscalDossierRange('2024-S2').from,'2024-07-01');
 assert.equal(fiscalDossierRange('2099').to,'2099-12-31');
 for(const p of ['2024-00','2024-T5','2024-S3','2024-02-01','1999','2024-2',null])assert.throws(()=>fiscalDossierRange(p));
});
test('D406 selected current segments: gap, duplicate, disagreement, unknown and hash',()=>{
 const good=run('d406_segments',[segment('1',1),segment('2',2)]);
 assert.equal(good.status,'observed');assert.deepEqual(good.summary.missing_indices,[]);assert.equal(good.official_validation,'not_run');
 const partial=run('d406_segments',[segment('1',1)]);
 assert.deepEqual(partial.summary.missing_indices,[2]);assert.ok(codes(partial).includes('missing_segment_indices'));
 const duplicate=segment('2',1,3);duplicate.inspection.sha256=segment('1',1).inspection.sha256;duplicate.inspection.metadata.default_currency='EUR';
 const mixed=run('d406_segments',[segment('1',1),duplicate,{...segment('3',2),current:false},segment('4',2,2,{period_match:false})]);
 for(const c of ['duplicate_segment_index','duplicate_source_bytes','inconsistent_segment_total','inconsistent_header_currency','source_not_currently_confirmed','inspection_not_comparable'])assert.ok(codes(mixed).includes(c),c);
 assert.equal(mixed.summary.missing_indices,null);assert.equal(mixed.rows.length,2);
 assert.throws(()=>run('d406_segments',[segment('1',1),segment('1',2)]));
 assert.equal(run('d406_segments',[segment('1',1,999999)]).rows.length,0);
});
test('D406 section observation spans segments, not inferred lower sections or availability',()=>{
 const b=segment('2',2);b.inspection.metadata.sections.SourceDocuments=1;b.inspection.metadata.sections.Header=2;
 const r=run('d406_sections',[segment('1',1),b],{expected_sections:['SourceDocuments','Header','GeneralLedgerEntries']});
 assert.equal(r.status,'review');assert.deepEqual(r.rows.find(x=>x.section==='SourceDocuments').source_ids,['2']);
 assert.ok(codes(r).includes('expected_section_not_observed'));assert.ok(codes(r).includes('repeated_section_in_source'));
 assert.throws(()=>run('d406_sections',[b],{expected_sections:['Assets']}));
 assert.throws(()=>run('d406_sections',[b],{expected_sections:[]}));
});
test('invoice cut-off compares both bases and flags invalid dates without guessing',()=>{
 const row=(id,issue_date,intake_period,status='approved')=>({id,issue_date,intake_period,status});
 const r=run('invoice_cutoff',[row('1','2024-02-29','2024-02'),row('2','2024-02-29','2024-03'),row('3','2024-01-31','2024-02'),row('4','2024-02-30','2024-02'),row('5','2024-02-01',null),row('6','2024-03-01','2024-03')]);
 assert.equal(r.summary.both_inside,1);assert.equal(r.summary.issue_only,1);assert.equal(r.summary.intake_only,1);assert.equal(r.summary.unknown_basis,2);assert.equal(r.rows.length,5);
 assert.ok(codes(r).includes('unknown_issue_date'));assert.ok(codes(r).includes('unknown_intake_month'));
 assert.ok(codes(run('invoice_cutoff',[row('1','2024-01-31','2024-02')],null,'2024-T1')).includes('different_month_within_report_period'));
 assert.throws(()=>run('invoice_cutoff',[row('1','2024-02-01','2024-02','rejected')]));
});
const invoice=(id,net_cents,currency='RON',direction='sale',party_id='RO:123')=>({id,date:'2024-02-29',direction,party_id,currency,net_cents,vat_cents:10,gross_cents:net_cents+10});
const summary=(included,excluded=[])=>({included,excluded,partial:excluded.length>0});
const control=(net_cents,currency='RON',direction='sale',party_id='RO:123',count=2)=>({direction,party_id,currency,count,net_cents,vat_cents:count*10,gross_cents:net_cents+count*10});
test('counterparty groups use exact integer units by direction, partner and currency',()=>{
 const src=summary([invoice('a',100),invoice('b',201),invoice('c',100,'EUR'),invoice('d',100,'RON','purchase')]);
 const r=run('invoice_counterparties',src,[control(301),control(100,'EUR','sale','RO:123',1),control(99,'RON','purchase','RO:123',1)]);
 assert.equal(r.rows.length,3);
 const purchase=r.rows.find(x=>x.direction==='purchase');assert.equal(purchase.differences.net_cents,1);
 assert.equal(r.rows.find(x=>x.direction==='sale'&&x.currency==='RON').comparison,'equal');
 assert.equal(r.status,'review');assert.ok(codes(r).includes('group_values_differ'));
 assert.equal(run('invoice_counterparties',summary([invoice('a',100)]),[control(100,'RON','sale','RO:123',1)]).status,'observed');
 assert.throws(()=>run('invoice_counterparties',summary([invoice('a',0.1)]),[]));
 assert.throws(()=>run('invoice_counterparties',summary([invoice('a',100)]),[control(100),control(100)]));
 assert.throws(()=>run('invoice_counterparties',summary([invoice('a',Number.MAX_SAFE_INTEGER-10),invoice('b',50)]),[]));
});
test('counterparty partial sources never compare complete totals; absent and missing controls differ',()=>{
 const src=summary([invoice('a',100)],[{id:'excluded'}]);
 const r=run('invoice_counterparties',src,[control(100,'RON','sale','RO:123',1)]);
 assert.equal(r.summary.complete,false);assert.equal(r.summary.excluded_count,1);assert.equal(r.rows[0].differences,null);assert.equal(r.rows[0].comparison,'not_comparable');
 assert.ok(codes(r).includes('excluded_or_partial_invoice_evidence'));
 assert.ok(codes(run('invoice_counterparties',summary([invoice('a',100)]))).includes('independent_control_not_supplied'));
 assert.ok(codes(run('invoice_counterparties',summary([invoice('a',100)]),[])).includes('local_group_without_control'));
 assert.ok(codes(run('invoice_counterparties',summary([]),[control(100)])).includes('control_group_without_local'));
 assert.throws(()=>run('invoice_counterparties',summary([{...invoice('a',100),date:'2024-03-01'}]),[]));
});
test('D112 monthly source summaries only, current signed handoff and exceptions independently observed',()=>{
 const row=(month,exception_count,snapshots)=>({month,total:3,exception_count,snapshots,private_name:'DO NOT PROJECT'});
 const snap=(id,source_stale,signed_at,exception_count=0)=>({id,source_stale,signed_at,exception_count});
 const r=run('d112_handoffs',[row('2024-01',0,[snap('a',false,'2024-02-02')]),row('2024-02',1,[snap('b',true,'2024-03-02'),snap('c',false,null)])],null,'2024-T1');
 assert.equal(r.summary.observed_months,2);assert.equal(r.summary.months_with_current_signed_handoff,1);assert.equal(r.summary.months_with_exceptions,1);
 assert.ok(codes(r).includes('month_summary_not_observed'));assert.ok(codes(r).includes('no_current_signed_handoff_observed'));assert.ok(codes(r).includes('payroll_evidence_exceptions'));
 assert.equal(r.rows[2].total,null);assert.ok(!JSON.stringify(r).includes('DO NOT PROJECT'));
 assert.equal(run('d112_handoffs',[row('2024-02',0,[snap('a',false,'2024-03-01')])]).status,'observed');
 assert.throws(()=>run('d112_handoffs',[row('2024-01',0,[])]));
 assert.throws(()=>run('d112_handoffs',[row('2024-02',0,[]),row('2024-02',0,[])]));
});
test('all truncated/unavailable source modes suppress rows and summary, valid empty is not cleared',()=>{
 for(const k of FISCAL_DOSSIER_KINDS){
  const r=run(k,null,null,'2024-02',true);assert.equal(r.status,'unavailable');assert.deepEqual(r.rows,[]);assert.deepEqual(r.summary,{});
  assert.equal(run(k,null).status,'unavailable');
 }
 assert.equal(run('invoice_cutoff',[]).status,'review');
 assert.equal(run('d406_segments',[]).status,'review');
 assert.equal(run('d112_handoffs',[]).status,'review');
 assert.throws(()=>run('invoice_cutoff',Array.from({length:501},(_,i)=>({id:String(i)}))));
});
