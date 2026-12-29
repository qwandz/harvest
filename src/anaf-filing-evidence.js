// Local, owner-reviewed filing evidence. No network, signing, status lookup, or
// verification of any electronic signature/ANAF decision. The caller must resolve
// immutable originals from scoped storage and use a DB revision CAS when appending.
export const ANAF_FILING_CHANNELS = Object.freeze({
  submit: 'https://www.e-guvernare.ro/',
  officialStatus: 'https://stare.anaf.ro/StareD112',
  spv: 'https://www.anaf.ro/',
  officialGuide: 'https://cdn.anaf.ro/spv/b240ddd9-1c32-46a0-92cf-7375ac3ecbe6/e3638127-137b-49f9-83f5-873a40a2a61e/flowx/03_Depunere_declaratii_PF_PJ.pdf/1795180663302_03_Depunere_declaratii_PF_PJ.pdf',
  sourceChecked: '2026-12-29'
});
export const ANAF_FILING_LIMITS = Object.freeze({ artifactBytes: 8 * 1024 * 1024, events: 20 });
const fail = code => { throw Object.assign(new Error(code), {code}); };
const exact = (o, fields) => o && typeof o === 'object' && !Array.isArray(o) && Object.getPrototypeOf(o) === Object.prototype && Object.keys(o).length === fields.length && fields.every(k => Object.hasOwn(o,k));
const id = x => typeof x === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(x);
const digest = x => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const plain = (x,max) => typeof x === 'string' && x.length > 0 && x.length <= max && x === x.trim() && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(x);
const day = x => typeof x === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x+'T00:00:00Z')) && new Date(x+'T00:00:00Z').toISOString().slice(0,10) === x;
const time = x => typeof x === 'string' && /^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString() === x;
const index = x => typeof x === 'string' && /^[0-9]{1,32}$/.test(x) && /[1-9]/.test(x);
const registration = x => typeof x === 'string' && /^[A-Za-z0-9][A-Za-z0-9_. /-]{0,95}$/.test(x) && x === x.trim();
const clone = x => structuredClone(x);
const sha = async x => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', x)), b => b.toString(16).padStart(2,'0')).join('');
function scope(s) {
  if (!exact(s,['workspace','client','cui']) || !id(s.workspace) || !id(s.client) || typeof s.cui !== 'string' || !/^[1-9][0-9]{1,9}$/.test(s.cui)) fail('invalid-scope');
  return s;
}
function report(r) {
  if (!exact(r,['form','period','version','unit']) || typeof r.form!=='string' || !/^[ADFSNC][0-9]{3,4}$/.test(r.form) || !plain(r.version,150) || !plain(r.unit,70)) fail('invalid-report');
  const validPeriod = typeof r.period === 'string' && (/^20\d{2}(?:-(?:0[1-9]|1[0-2])|-Q[1-4])?$/.test(r.period) || day(r.period));
  if (!validPeriod) fail('invalid-period');
  return r;
}
const scopeEqual=(a,b)=>a.workspace===b.workspace&&a.client===b.client&&a.cui===b.cui;
const reportEqual=(a,b)=>a.form===b.form&&a.period===b.period&&a.version===b.version&&a.unit===b.unit;
function binding(b, s, r) {
  if (!exact(b,['scope','report']) || !scopeEqual(scope(b.scope),s) || !reportEqual(report(b.report),r)) fail('wrong-filing-identity');
}
const mimes = ['application/xml','application/pdf','text/plain'];
function artifact(a,s,allowed) {
  if (!exact(a,['scope','document','mime','length','sha256']) || !scopeEqual(scope(a.scope),s) || !id(a.document) || !allowed.includes(a.mime) || !Number.isSafeInteger(a.length) || a.length<1 || a.length>ANAF_FILING_LIMITS.artifactBytes || !digest(a.sha256)) fail('invalid-artifact');
  return a;
}
/** trusted caller: read canonical scoped original bytes and compare resulting
 * digest with persisted storage metadata before using descriptor. Neither content
 * identity nor validity is proven by MIME or header. No parsing/executing PDF. */
export async function observeAnafFilingArtifact(metadata, bytes) {
  if (!exact(metadata,['scope','document','mime']) || !id(metadata.document) || !mimes.includes(metadata.mime)) fail('invalid-artifact');
  const s=scope(metadata.scope);
  if (!(bytes instanceof Uint8Array) || bytes.length < 1 || bytes.length > ANAF_FILING_LIMITS.artifactBytes) fail('artifact-limit');
  const copied=new Uint8Array(bytes);
  if (metadata.mime==='application/pdf' && (copied.length < 8 || new TextDecoder().decode(copied.slice(0,8)).match(/^%PDF-[12]\.[0-9]$/)===null)) fail('pdf-header');
  if (metadata.mime!=='application/pdf') {
    let text;
    try { text=new TextDecoder('utf-8',{fatal:true}).decode(copied); } catch { fail('invalid-utf8'); }
    if (!text.trim() || text.includes('\u0000')) fail('invalid-text');
    if (metadata.mime==='application/xml' && (!text.trimStart().startsWith('<') || /<!DOCTYPE|<!ENTITY/i.test(text))) fail('unsafe-xml');
  }
  return {scope:clone(s),document:metadata.document,mime:metadata.mime,length:copied.length,sha256:await sha(copied)};
}
function context(c,s) {
  if (!exact(c,['scope','actor','now']) || !scopeEqual(scope(c.scope),s) || !id(c.actor) || !time(c.now)) fail('invalid-context');
}
function confirm(e,keys) {if (!exact(e,['kind','binding','confirm',...keys]) || e.confirm!==true) fail('explicit-confirmation-required');}
function exactRef(x,a) {if (!digest(x) || x!==a.sha256) fail('wrong-source-digest');}
function freshArtifact(a,s,allowed,used) {
  artifact(a,s,allowed);
  if (used.some(x=>x.document===a.document || x.sha256===a.sha256)) fail('reused-artifact');
  return clone(a);
}
function eventDay(x,now,after) {if (!day(x) || x>now.slice(0,10) || (after && x<after)) fail('invalid-observed-date');}

// Each packet is one report/unit/version, with the original source locked for
// its lifetime. A revised/rejected submission is a new packet, never a rewrite.
// Persist ONLY returned seed/event log in owner-scoped immutable append storage.
export function createAnafFiling(seed,ctx) {
  if (!exact(seed,['packet','scope','report','source','confirm']) || !id(seed.packet) || seed.confirm!==true) fail('invalid-seed');
  const s=scope(seed.scope); report(seed.report); context(ctx,s); artifact(seed.source,s,['application/xml','application/pdf']);
  return {seed:{...clone(seed),actor:ctx.actor,at:ctx.now},events:[]};
}
function initial(seed) {
  if (!exact(seed,['packet','scope','report','source','confirm','actor','at'])) fail('invalid-seed');
  const {actor,at,...rest}=seed;
  createAnafFiling(rest,{scope:seed.scope,actor,now:at});
  return {stage:'unsigned-source',revision:0,source:clone(seed.source),used:[clone(seed.source)],validation:null,pdf:null,handoff:null,signed:null,submission:null,receipt:null,lastAt:at};
}
function apply(state,seed,e,actor,now) {
  const s=seed.scope,r=seed.report;
  if (!e || typeof e.kind!=='string') fail('invalid-event');
  if (!id(actor) || !time(now) || now<state.lastAt) fail('invalid-event-time');
  binding(e.binding,s,r);
  const a=clone(state);
  const add=(f,types)=>{const t=freshArtifact(f,s,types,a.used);a.used.push(t);return t;};
  const inStage=(...stages)=>{if(!stages.includes(a.stage))fail('wrong-stage');};
  switch(e.kind){
    case 'validation-observed': {
      confirm(e,['source_sha256','outcome','tool','tool_version','observed_on','evidence']); inStage('unsigned-source','validation-errors-observed','validation-uncertain');
      exactRef(e.source_sha256,a.source);if(!['passed','errors','uncertain'].includes(e.outcome)||!plain(e.tool,100)||!plain(e.tool_version,100))fail('invalid-validation');
      eventDay(e.observed_on,now);
      a.validation={source_sha256:e.source_sha256,outcome:e.outcome,tool:e.tool,tool_version:e.tool_version,observed_on:e.observed_on,evidence:add(e.evidence,mimes)};
      a.stage=e.outcome==='passed'?'validation-pass-observed':e.outcome==='errors'?'validation-errors-observed':'validation-uncertain';
      if(e.outcome==='passed' && a.source.mime==='application/pdf'){a.pdf=clone(a.source);a.stage='unsigned-pdf-recorded';}
      break;
    }
    case 'unsigned-pdf-observed': {
      confirm(e,['source_sha256','validation_evidence_sha256','pdf','conversion_tool','conversion_version']); inStage('validation-pass-observed');
      exactRef(e.source_sha256,a.source);exactRef(e.validation_evidence_sha256,a.validation.evidence);
      if(!plain(e.conversion_tool,100)||!plain(e.conversion_version,100))fail('invalid-conversion');
      a.pdf=add(e.pdf,['application/pdf']); a.stage='unsigned-pdf-recorded'; break;
    }
    case 'signing-handoff': {
      confirm(e,['unsigned_pdf_sha256','mandate_reviewed','local_signing_only']); inStage('unsigned-pdf-recorded');
      exactRef(e.unsigned_pdf_sha256,a.pdf);if(e.mandate_reviewed!==true||e.local_signing_only!==true)fail('signing-confirmation-required');
      a.handoff={unsigned_pdf_sha256:e.unsigned_pdf_sha256,actor,at:now};a.stage='local-signing-handoff';break;
    }
    case 'signed-pdf-observed': {
      confirm(e,['unsigned_pdf_sha256','signed_pdf','local_signature_reviewed','same_declaration_reviewed']); inStage('local-signing-handoff');
      exactRef(e.unsigned_pdf_sha256,a.pdf);if(e.local_signature_reviewed!==true||e.same_declaration_reviewed!==true)fail('signature-observation-required');
      a.signed=add(e.signed_pdf,['application/pdf']);a.stage='signed-pdf-observed';break;
    }
    case 'submission-uncertain': {
      confirm(e,['signed_sha256','channel','observed_on']);inStage('signed-pdf-observed');
      exactRef(e.signed_sha256,a.signed);if(e.channel!=='e-guvernare')fail('unsupported-channel');eventDay(e.observed_on,now,a.handoff.at.slice(0,10));
      a.submission={channel:e.channel,observed_on:e.observed_on,outcome:'uncertain'};a.stage='submission-uncertain';break;
    }
    case 'submission-index-observed': {
      confirm(e,['signed_sha256','channel','index','observed_on','same_upload_reviewed']);inStage('signed-pdf-observed','submission-uncertain');
      exactRef(e.signed_sha256,a.signed);if(e.channel!=='e-guvernare'||!index(e.index)||e.same_upload_reviewed!==true)fail('invalid-index-observation');
      eventDay(e.observed_on,now,a.handoff.at.slice(0,10));
      a.submission={channel:e.channel,index:e.index,observed_on:e.observed_on,outcome:'index-observed',signed_sha256:e.signed_sha256};a.stage='index-observed-await-receipt';break;
    }
    case 'receipt-reviewed': {
      confirm(e,['signed_sha256','index','registration','submission_date','receipt_date','receipt','outcome','retrieved_from','authority_signature_reviewed','identity_reviewed','receipt_identity']);inStage('index-observed-await-receipt');
      exactRef(e.signed_sha256,a.signed);if(e.index!==a.submission.index||!registration(e.registration)||!['accepted','rejected','uncertain'].includes(e.outcome)||!['anaf-status','spv-messages'].includes(e.retrieved_from)||e.identity_reviewed!==true)fail('invalid-receipt-observation');
      eventDay(e.submission_date,now,a.handoff.at.slice(0,10));eventDay(e.receipt_date,now,e.submission_date);
      // If the accountant has not externally checked the authority signature,
      // do not permit recording even an observed definitive outcome.
      if(e.outcome!=='uncertain'&&e.authority_signature_reviewed!==true)fail('authority-review-required');
      // Separate fields transcribed from the receipt, not pre-filled with the
      // selected report. A mismatch or absent period never permits a result.
      if(e.receipt_identity!==null){
        if(!exact(e.receipt_identity,['cui','form','period'])||e.receipt_identity.cui!==s.cui||e.receipt_identity.form!==r.form||e.receipt_identity.period!==r.period)fail('receipt-identity-mismatch');
      }else if(e.outcome!=='uncertain')fail('receipt-identity-mismatch');
      if(typeof e.authority_signature_reviewed!=='boolean')fail('invalid-receipt-observation');
      artifact(e.receipt,s,['application/pdf']);
      // Only permit re-review of the same unresolved receipt when the exact
      // stored descriptor and observed metadata remain the same.
      const prior=a.receipt;
      let receipt;
      if(prior && prior.receipt.document===e.receipt.document && prior.receipt.sha256===e.receipt.sha256){
        if(prior.receipt.length!==e.receipt.length||prior.registration!==e.registration||prior.submission_date!==e.submission_date||prior.receipt_date!==e.receipt_date||prior.retrieved_from!==e.retrieved_from)fail('receipt-observation-changed');
        receipt=clone(prior.receipt);
      }else receipt=add(e.receipt,['application/pdf']);
      a.receipt={signed_sha256:e.signed_sha256,index:e.index,registration:e.registration,submission_date:e.submission_date,receipt_date:e.receipt_date,receipt,outcome:e.outcome,retrieved_from:e.retrieved_from,authority_signature_reviewed:e.authority_signature_reviewed,receipt_identity:clone(e.receipt_identity)};
      if(e.outcome==='accepted')a.stage='acceptance-receipt-reported';else if(e.outcome==='rejected')a.stage='rejection-receipt-reported';
      break;
    }
    default:fail('invalid-event');
  }
  a.revision++;a.lastAt=now;return a;
}
export function projectAnafFiling(log) {
  if(!exact(log,['seed','events'])||!Array.isArray(log.events)||log.events.length>ANAF_FILING_LIMITS.events)fail('invalid-history');
  let a=initial(log.seed);
  for(const row of log.events){
    if(!exact(row,['event','actor','at','revision'])||row.revision!==a.revision+1)fail('invalid-history');
    a=apply(a,log.seed,row.event,row.actor,row.at);
  }
  const {used,lastAt,...view}=a;
  return {...view,packet:log.seed.packet,binding:{scope:clone(log.seed.scope),report:clone(log.seed.report)},filing_performed_by_harvest:false,signature_verified_by_harvest:false,authority_decision_verified_by_harvest:false,requires_external_review:true};
}
export function appendAnafFiling(log,event,expectedRevision,ctx) {
  const view=projectAnafFiling(log);context(ctx,log.seed.scope);
  if(expectedRevision!==view.revision)fail('stale-revision');
  if(log.events.length>=ANAF_FILING_LIMITS.events)fail('history-limit');
  const next={seed:clone(log.seed),events:[...clone(log.events),{event:clone(event),actor:ctx.actor,at:ctx.now,revision:view.revision+1}]};
  projectAnafFiling(next);return next;
}
