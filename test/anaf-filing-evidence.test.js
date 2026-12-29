import test from 'node:test';
import assert from 'node:assert/strict';
import {createAnafFiling,appendAnafFiling,projectAnafFiling,observeAnafFilingArtifact,ANAF_FILING_CHANNELS,ANAF_FILING_LIMITS} from '../src/anaf-filing-evidence.js';
const scope={workspace:'cabinet-1',client:'firm-1',cui:'12345678'};
const report={form:'D390',period:'2026-11',version:'explicit synthetic test version',unit:'whole-declaration'};
const ctx={scope,actor:'owner-1',now:'2026-12-29T17:30:00.000Z'};
const binding={scope,report};
const enc=s=>new TextEncoder().encode(s);
const artifact=(document,mime,s)=>observeAnafFilingArtifact({scope,document,mime},enc(s));
const source=await artifact('xml-1','application/xml','<fiction/>');
const validation=await artifact('log-1','text/plain','SYNTHETIC RECORD only');
const pdf=await artifact('pdf-1','application/pdf','%PDF-1.7\n%synthetic unsigned\n%%EOF');
const signed=await artifact('pdf-2','application/pdf','%PDF-1.7\n%synthetic manually observed signed only\n%%EOF');
const receipt=await artifact('receipt-1','application/pdf','%PDF-1.7\n%synthetic receipt only\n%%EOF');
const make=()=>createAnafFiling({packet:'packet-1',scope,report,source,confirm:true},ctx);
const event=(kind,fields)=>({kind,binding,confirm:true,...fields});
const val=event('validation-observed',{source_sha256:source.sha256,outcome:'passed',tool:'local synthetic test',tool_version:'1',observed_on:'2026-12-29',evidence:validation});
const convert=event('unsigned-pdf-observed',{source_sha256:source.sha256,validation_evidence_sha256:validation.sha256,pdf,conversion_tool:'manual simulated tool',conversion_version:'1'});
const handoff=event('signing-handoff',{unsigned_pdf_sha256:pdf.sha256,mandate_reviewed:true,local_signing_only:true});
const sign=event('signed-pdf-observed',{unsigned_pdf_sha256:pdf.sha256,signed_pdf:signed,local_signature_reviewed:true,same_declaration_reviewed:true});
const index=event('submission-index-observed',{signed_sha256:signed.sha256,channel:'e-guvernare',index:'000123456',observed_on:'2026-12-29',same_upload_reviewed:true});
const review=event('receipt-reviewed',{signed_sha256:signed.sha256,index:index.index,registration:'INTERNT-123456',submission_date:'2026-12-29',receipt_date:'2026-12-29',receipt,outcome:'accepted',retrieved_from:'anaf-status',authority_signature_reviewed:true,identity_reviewed:true,receipt_identity:{cui:scope.cui,form:report.form,period:report.period}});
const append=(log,e,c=ctx)=>appendAnafFiling(log,e,log.events.length,c);
const steps=(events)=>events.reduce((log,e)=>append(log,e),make());
const bad=(fn,code)=>assert.throws(fn,e=>e.code===code);

test('end-to-end manually observed workflow binds exact artifacts and never claims official effects',()=>{
  const log=steps([val,convert,handoff,sign,index,review]);
  const view=projectAnafFiling(log);
  assert.equal(view.stage,'acceptance-receipt-reported');assert.equal(view.revision,6);assert.equal(view.submission.index,'000123456');assert.equal(view.receipt.registration,'INTERNT-123456');
  assert.equal(view.source.sha256,source.sha256);assert.equal(view.pdf.sha256,pdf.sha256);assert.equal(view.signed.sha256,signed.sha256);assert.equal(view.receipt.receipt.sha256,receipt.sha256);
  for(const flag of ['filing_performed_by_harvest','signature_verified_by_harvest','authority_decision_verified_by_harvest'])assert.equal(view[flag],false);
  assert.equal(view.requires_external_review,true);assert.equal(projectAnafFiling(make()).stage,'unsigned-source');
  bad(()=>append(log,review),'wrong-stage');
});

test('explicit confirmation, order, optimistic revision and binding reject substitution',()=>{
  const log=make();bad(()=>append(log,{...val,confirm:false}),'explicit-confirmation-required');
  bad(()=>append(log,index),'wrong-stage');bad(()=>appendAnafFiling(log,val,1,ctx),'stale-revision');
  for(const change of [{scope:{...scope,workspace:'cabinet-2'}},{scope:{...scope,client:'firm-2'}},{scope:{...scope,cui:'87654321'}},{report:{...report,form:'D300'}},{report:{...report,period:'2026-10'}},{report:{...report,version:'different'}},{report:{...report,unit:'segment-2'}}]){
    bad(()=>append(log,{...val,binding:{...binding,...change}}),'wrong-filing-identity');
  }
  bad(()=>append(log,{...val,source_sha256:'0'.repeat(64)}),'wrong-source-digest');
  bad(()=>append(log,{...val,evidence:{...validation,scope:{...scope,client:'firm-2'}}}),'invalid-artifact');
  bad(()=>append(log,val,{...ctx,scope:{...scope,client:'other'}}),'invalid-context');
  bad(()=>append(log,val,{...ctx,now:'2026-12-29T17:29:00.000Z'}),'invalid-event-time');
  bad(()=>append(log,{...val,observed_on:'2026-02-30'}),'invalid-observed-date');
});

test('validation errors and uncertainty never allow PDF conversion or signing',async()=>{
  for(const outcome of ['errors','uncertain']){
    const log=steps([{...val,outcome}]);assert.equal(projectAnafFiling(log).stage,outcome==='errors'?'validation-errors-observed':'validation-uncertain');
    bad(()=>append(log,convert),'wrong-stage');bad(()=>append(log,handoff),'wrong-stage');
    const retryEvidence=await artifact('retry','text/plain','Second review synthetic only');
    const retried=append(log,{...val,evidence:retryEvidence});assert.equal(projectAnafFiling(retried).stage,'validation-pass-observed');
  }
});

test('PDF-native forms can be recorded without falsely claiming XML conversion',()=>{
  const log=createAnafFiling({packet:'p',scope,report,source:pdf,confirm:true},ctx);
  const checked=append(log,{...val,source_sha256:pdf.sha256});assert.equal(projectAnafFiling(checked).stage,'unsigned-pdf-recorded');
  bad(()=>append(checked,convert),'wrong-stage');assert.equal(projectAnafFiling(append(checked,handoff)).stage,'local-signing-handoff');
});

test('signing requires local mandate, change of PDF bytes and reviewed identity',()=>{
  const log=steps([val,convert]);bad(()=>append(log,{...handoff,mandate_reviewed:false}),'signing-confirmation-required');
  const h=append(log,handoff);bad(()=>append(h,{...sign,signed_pdf:pdf}),'reused-artifact');bad(()=>append(h,{...sign,signed_pdf:{...pdf,document:'other'}}),'reused-artifact');
  bad(()=>append(h,{...sign,local_signature_reviewed:false}),'signature-observation-required');
  bad(()=>append(h,{...sign,pin:'fake'}),'explicit-confirmation-required');
  bad(()=>append(h,{...sign,unsigned_pdf_sha256:signed.sha256}),'wrong-source-digest');
});

test('uncertain submission blocks retry and permits recording recovered index only',()=>{
  const log=steps([val,convert,handoff,sign]);const uncertain=event('submission-uncertain',{signed_sha256:signed.sha256,channel:'e-guvernare',observed_on:'2026-12-29'});
  const next=append(log,uncertain);assert.equal(projectAnafFiling(next).stage,'submission-uncertain');
  bad(()=>append(next,uncertain),'wrong-stage');bad(()=>append(next,review),'wrong-stage');
  bad(()=>append(next,{...index,channel:'oauth-efactura'}),'invalid-index-observation');
  bad(()=>append(next,{...index,index:'0'}),'invalid-index-observation');
  assert.equal(projectAnafFiling(append(next,index)).stage,'index-observed-await-receipt');
});

test('receipt review requires exact index, signed bytes, authority signature review and identity',()=>{
  const log=steps([val,convert,handoff,sign,index]);
  bad(()=>append(log,{...review,index:'999'}),'invalid-receipt-observation');
  bad(()=>append(log,{...review,signed_sha256:pdf.sha256}),'wrong-source-digest');
  bad(()=>append(log,{...review,identity_reviewed:false}),'invalid-receipt-observation');
  bad(()=>append(log,{...review,receipt_identity:{...review.receipt_identity,cui:'87654321'}}),'receipt-identity-mismatch');
  bad(()=>append(log,{...review,receipt_identity:{...review.receipt_identity,form:'D300'}}),'receipt-identity-mismatch');
  bad(()=>append(log,{...review,receipt_identity:{...review.receipt_identity,period:'2026-10'}}),'receipt-identity-mismatch');
  bad(()=>append(log,{...review,receipt_identity:null}),'receipt-identity-mismatch');
  bad(()=>append(log,{...review,authority_signature_reviewed:false}),'authority-review-required');
  bad(()=>append(log,{...review,receipt:signed}),'reused-artifact');
  const uncertain=append(log,{...review,outcome:'uncertain',authority_signature_reviewed:false,receipt_identity:null});
  assert.equal(projectAnafFiling(uncertain).stage,'index-observed-await-receipt');
  bad(()=>append(uncertain,{...review,registration:'INTERNT-9'}),'receipt-observation-changed');
  assert.equal(projectAnafFiling(append(uncertain,review)).stage,'acceptance-receipt-reported');
  const rejected=append(log,{...review,outcome:'rejected'});assert.equal(projectAnafFiling(rejected).stage,'rejection-receipt-reported');bad(()=>append(rejected,review),'wrong-stage');
});

test('source bytes are bounded and fingerprinted, never parsed as a signature',async()=>{
  assert.notEqual(pdf.sha256,signed.sha256);
  await assert.rejects(artifact('bad','application/pdf','not a PDF'),e=>e.code==='pdf-header');
  await assert.rejects(artifact('bad','application/xml','<!DOCTYPE foo><foo/>'),e=>e.code==='unsafe-xml');
  await assert.rejects(observeAnafFilingArtifact({scope,document:'bad',mime:'text/plain'},new Uint8Array(ANAF_FILING_LIMITS.artifactBytes+1)),e=>e.code==='artifact-limit');
  await assert.rejects(observeAnafFilingArtifact({scope,document:'bad',mime:'text/plain'},new Uint8Array([0xc0,0xaf])),e=>e.code==='invalid-utf8');
  assert.ok(ANAF_FILING_CHANNELS.officialStatus.startsWith('https://stare.anaf.ro/'));
});

test('corrupt history cannot be projected; appends leave prior snapshots unchanged',()=>{
  const log=make(),updated=append(log,val);assert.equal(log.events.length,0);
  const t=structuredClone(updated);t.events[0].revision=2;bad(()=>projectAnafFiling(t),'invalid-history');
  const u=structuredClone(updated);u.events[0].event.binding.scope.client='wrong';bad(()=>projectAnafFiling(u),'wrong-filing-identity');
  const view=projectAnafFiling(updated);view.source.sha256='0'.repeat(64);assert.equal(projectAnafFiling(updated).source.sha256,source.sha256);
});
