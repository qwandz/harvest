// Internal evidence preparation only; not an ANAF validator, filing calendar,
// statutory register, tax calculation, or declaration generator.
// Sources: https://static.anaf.ro/static/10/Anaf/Informatii_R/saf_t.htm
// https://static.anaf.ro/static/10/Anaf/AsistentaContribuabili_r/Toateformularele/Toate_Formularele.html
// https://static.anaf.ro/static/10/Anaf/Declaratii_R/112.html
// https://static.anaf.ro/static/10/Anaf/Declaratii_R/300.html
// https://static.anaf.ro/static/10/Anaf/Declaratii_R/394.html
// Independent implementation; no third-party code or external service calls.
// Reviewed MIT-licensed comparator https://github.com/mihaikelemen/DUKIntegrator
// for separation of local preparation and official validation; no code reused.
export const FISCAL_DOSSIER_MODEL_VERSION=1;
export const FISCAL_DOSSIER_LIMITS=Object.freeze({source:500,control:500,segments:500,snapshots:200});
export const FISCAL_DOSSIER_KINDS=Object.freeze(['d406_segments','invoice_cutoff','invoice_counterparties','d112_handoffs','d406_sections']);
const L=FISCAL_DOSSIER_LIMITS;
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const integer=(v,min=0,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
const id=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,80}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const month=v=>typeof v==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(v);
const date=v=>{
 if(typeof v!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(v))return false;
 const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
};
const pad=n=>String(n).padStart(2,'0');
const currency=v=>typeof v==='string'&&/^[A-Z]{3}$/.test(v);
const sections=['Header','MasterFiles','GeneralLedgerEntries','SourceDocuments'];
const namespace='mfp:anaf:dgti:d406:declaratie:v1';
const order=(a,b)=>a<b?-1:a>b?1:0;
const array=(v,max=L.source)=>{if(!Array.isArray(v)||v.length>max)throw Error('Lot de surse nevalid sau peste limită.');return v};
const checkIdRows=rows=>{
 const seen=new Set();
 for(const r of rows){if(!object(r)||!id(r.id)||seen.has(r.id))throw Error('Identitate de sursă nevalidă sau repetată.');seen.add(r.id)}
 return [...rows].sort((a,b)=>order(a.id,b.id));
};
export function fiscalDossierRange(period){
 if(typeof period!=='string'||!/^20\d{2}(?:-(?:0[1-9]|1[0-2]|T[1-4]|S[12]))?$/.test(period))throw Error('Perioadă declarată nevalidă.');
 const y=Number(period.slice(0,4)),suffix=period.slice(5);
 let first=1,last=12;
 if(/^\d{2}$/.test(suffix))first=last=Number(suffix);
 else if(suffix.startsWith('T')){first=3*Number(suffix[1])-2;last=first+2}
 else if(suffix.startsWith('S')){first=6*Number(suffix[1])-5;last=first+5}
 const months=Array.from({length:last-first+1},(_,i)=>y+'-'+pad(first+i));
 return {from:months[0]+'-01',to:months.at(-1)+'-'+pad(new Date(Date.UTC(y,last,0)).getUTCDate()),months};
}
const result=(kind,report_period,range,findings,rows,summary,status)=>({kind,report_period,range,status:status??(findings.length?'review':'observed'),findings,rows,summary,official_validation:'not_run'});
const finding=(code,source_id)=>source_id===undefined?{code}:{code,source_id};
function inspectionRows(raw,findings){
 const rows=[];
 for(const r of checkIdRows(array(raw))){
  const i=r.inspection,m=i?.metadata;
  if(r.current!==true){findings.push(finding('source_not_currently_confirmed',r.id));continue}
  if(!object(i)||!object(m)||!hash(i.sha256)||i.namespace!==namespace||i.company_match!==true||i.period_match!==true||!['calendar_dates','accounting_period_numbers'].includes(i.period_comparison_basis)||m.audit_file_country!=='RO'||!currency(m.default_currency)||typeof m.audit_file_version!=='string'||!/^\d{1,4}(?:\.\d{1,4}){1,2}$/.test(m.audit_file_version)||!integer(m.segment_index,1,L.segments)||!integer(m.total_segments,1,L.segments)||m.segment_index>m.total_segments||!object(m.sections)||!sections.every(k=>integer(m.sections[k],0,L.source))){
   findings.push(finding('inspection_not_comparable',r.id));continue
  }
  rows.push({id:r.id,sha256:i.sha256,segment_index:m.segment_index,total_segments:m.total_segments,currency:m.default_currency,version:m.audit_file_version,period_basis:i.period_comparison_basis,sections:Object.fromEntries(sections.map(k=>[k,m.sections[k]]))});
 }
 return rows;
}
function segmentsProjection(source,findings){
 const rows=inspectionRows(source,findings),unique=new Set(),hashes=new Set();
 const totals=[...new Set(rows.map(x=>x.total_segments))],currencies=new Set(rows.map(x=>x.currency)),versions=new Set(rows.map(x=>x.version)),bases=new Set(rows.map(x=>x.period_basis));
 for(const r of rows){
  if(unique.has(r.segment_index))findings.push(finding('duplicate_segment_index',r.id));
  if(hashes.has(r.sha256))findings.push(finding('duplicate_source_bytes',r.id));
  unique.add(r.segment_index);hashes.add(r.sha256);
 }
 if(!rows.length)findings.push(finding('no_comparable_segments'));
 if(totals.length>1)findings.push(finding('inconsistent_segment_total'));
 if(currencies.size>1)findings.push(finding('inconsistent_header_currency'));
 if(versions.size>1)findings.push(finding('inconsistent_header_version'));
 if(bases.size>1)findings.push(finding('inconsistent_period_basis'));
 const expected=totals.length===1?totals[0]:null,missing_indices=expected===null?null:Array.from({length:expected},(_,i)=>i+1).filter(i=>!unique.has(i));
 if(missing_indices?.length)findings.push(finding('missing_segment_indices'));
 return {rows,summary:{selected_count:source.length,comparable_count:rows.length,unique_segment_count:unique.size,expected_segments:expected,missing_indices}};
}
function sectionProjection(source,control,findings){
 if(!object(control)||Object.keys(control).length!==1||!Array.isArray(control.expected_sections)||!control.expected_sections.length||control.expected_sections.length>sections.length||new Set(control.expected_sections).size!==control.expected_sections.length||!control.expected_sections.every(s=>sections.includes(s)))throw Error('Declară explicit secțiunile de inspectat.');
 const {rows:usable,summary:segments}=segmentsProjection(source,findings);
 const rows=sections.filter(s=>control.expected_sections.includes(s)).map(section=>{
  const source_ids=usable.filter(r=>r.sections[section]>0).map(r=>r.id);
  const repeated=usable.filter(r=>r.sections[section]>1).map(r=>r.id);
  if(!source_ids.length)findings.push({code:'expected_section_not_observed',key:section});
  for(const id of repeated)findings.push({code:'repeated_section_in_source',key:section,source_id:id});
  return {section,source_ids,repeated_source_ids:repeated};
 });
 return {rows,summary:{selected_count:source.length,comparable_count:usable.length,segments_consistent:findings.every(f=>['expected_section_not_observed','repeated_section_in_source'].includes(f.code)),expected_count:rows.length,observed_count:rows.filter(r=>r.source_ids.length>0).length,missing_indices:segments.missing_indices}};
}
function cutoffProjection(source,range,findings){
 const rows=[];
 for(const r of checkIdRows(array(source))){
  if(!['approved','exported'].includes(r.status))throw Error('Stare document neeligibilă.');
  const issued=date(r.issue_date)?r.issue_date:null,intake=month(r.intake_period)?r.intake_period:null;
  const issue_scope=issued===null?'unknown':issued>=range.from&&issued<=range.to?'inside':'outside';
  const intake_scope=intake===null?'unknown':range.months.includes(intake)?'inside':'outside';
  if(issue_scope==='outside'&&intake_scope==='outside')continue;
  if(issue_scope==='unknown')findings.push(finding('unknown_issue_date',r.id));
  if(intake_scope==='unknown')findings.push(finding('unknown_intake_month',r.id));
  if(issue_scope!=='unknown'&&intake_scope!=='unknown'&&issue_scope!==intake_scope)findings.push(finding('different_report_period_basis',r.id));
  else if(issued!==null&&intake!==null&&issued.slice(0,7)!==intake)findings.push(finding('different_month_within_report_period',r.id));
  rows.push({id:r.id,issue_date:issued,intake_period:intake,issue_scope,intake_scope});
 }
 if(!rows.length)findings.push(finding('no_invoice_evidence'));
 return {rows,summary:{selected_count:rows.length,both_inside:rows.filter(r=>r.issue_scope==='inside'&&r.intake_scope==='inside').length,issue_only:rows.filter(r=>r.issue_scope==='inside'&&r.intake_scope==='outside').length,intake_only:rows.filter(r=>r.issue_scope==='outside'&&r.intake_scope==='inside').length,unknown_basis:rows.filter(r=>r.issue_scope==='unknown'||r.intake_scope==='unknown').length,month_mismatch:rows.filter(r=>r.issue_date&&r.intake_period&&r.issue_date.slice(0,7)!==r.intake_period).length}};
}
const moneyKeys=['net_cents','vat_cents','gross_cents'];
const party=v=>typeof v==='string'&&/^[A-Z]{2}:[A-Z0-9][A-Z0-9.-]{1,39}$/.test(v)&&!/^RO:.*[^0-9]/.test(v)&&!/^RO:\d{11,}$/.test(v);
const groupKey=r=>{
 if(!object(r)||!['sale','purchase'].includes(r.direction)||!party(r.party_id)||!currency(r.currency))throw Error('Cheie de grup nevalidă.');
 return JSON.stringify([r.direction,r.party_id,r.currency]);
};
const values=(r,count)=>({count,...Object.fromEntries(moneyKeys.map(k=>[k,r[k]]))});
function moneyValues(r){
 if(!moneyKeys.every(k=>integer(r[k],0)))throw Error('Valori înscrise neexacte.');
 return r;
}
function counterpartiesProjection(source,control,range,findings){
 if(!object(source)||typeof source.partial!=='boolean')throw Error('Rezumat de evidență nevalid.');
 const all=[...array(source.included),...array(source.excluded)];array(all);checkIdRows(all);
 if(source.excluded.length&&!source.partial)throw Error('Rezumat parțial inconsistent.');
 const local=new Map(),external=new Map();
 for(const r of checkIdRows(source.included)){
  if(!date(r.date)||r.date<range.from||r.date>range.to)throw Error('Factură inclusă în afara perioadei.');
  const k=groupKey(r);moneyValues(r);
  const g=local.get(k)||values({net_cents:0,vat_cents:0,gross_cents:0},0);g.count++;
  for(const field of moneyKeys){g[field]+=r[field];if(!integer(g[field]))throw Error('Subtotal peste limită.')}
  local.set(k,g);
 }
 const isPartial=source.partial;
 if(isPartial)findings.push(finding('excluded_or_partial_invoice_evidence'));
 if(control===null)findings.push(finding('independent_control_not_supplied'));
 else for(const r of array(control,L.control)){
  const k=groupKey(r);moneyValues(r);
  if(!integer(r.count,0,L.source)||external.has(k))throw Error('Grup de control duplicat sau nevalid.');
  external.set(k,values(r,r.count));
 }
 const keys=[...new Set([...local.keys(),...external.keys()])].sort(order);
 if(keys.length>2*L.source)throw Error('Limită grupuri depășită.');
 const canCompare=!isPartial&&control!==null;
 const rows=keys.map(k=>{
  const [direction,party_id,currency]=JSON.parse(k),a=local.get(k)??null,b=external.get(k)??null;
  const differences=canCompare&&a&&b?Object.fromEntries(['count',...moneyKeys].map(field=>[field,a[field]-b[field]])):null;
  if(canCompare){if(!a)findings.push({code:'control_group_without_local',key:k});else if(!b)findings.push({code:'local_group_without_control',key:k});else if(Object.values(differences).some(v=>v!==0))findings.push({code:'group_values_differ',key:k});}
  return {direction,party_id,currency,local:a,control:b,differences,comparison:!canCompare?'not_comparable':!a||!b?'unpaired':Object.values(differences).some(v=>v!==0)?'different':'equal'};
 });
 if(!keys.length)findings.push(finding('no_invoice_groups_observed'));
 return {rows,summary:{included_count:source.included.length,excluded_count:source.excluded.length,complete:!isPartial,control_supplied:control!==null,group_count:rows.length,comparable_group_count:rows.filter(r=>r.differences!==null).length}};
}
function payrollProjection(source,range,findings){
 const byMonth=new Map();
 for(const r of array(source,12)){
  if(!object(r)||!month(r.month)||!range.months.includes(r.month)||byMonth.has(r.month)||!integer(r.total,0,200)||!integer(r.exception_count,0,1000))throw Error('Rezumat lunar de salarizare nevalid.');
  const snapshots=checkIdRows(array(r.snapshots,L.snapshots));
  if(snapshots.some(s=>typeof s.source_stale!=='boolean'||!(s.signed_at===null||typeof s.signed_at==='string'&&s.signed_at.length>0&&s.signed_at.length<=80)||!integer(s.exception_count,0,1000)))throw Error('Metadate captură salarială nevalide.');
  const currentSigned=snapshots.filter(s=>s.source_stale===false&&s.signed_at!==null&&s.exception_count===0);
  byMonth.set(r.month,{month:r.month,total:r.total,exception_count:r.exception_count,current_signed_ids:currentSigned.map(s=>s.id)});
 }
 const rows=range.months.map(month=>{
  const r=byMonth.get(month);
  if(!r){findings.push({code:'month_summary_not_observed',month});return {month,total:null,exception_count:null,current_signed_ids:[]}}
  if(r.exception_count>0)findings.push({code:'payroll_evidence_exceptions',month});
  if(!r.current_signed_ids.length)findings.push({code:'no_current_signed_handoff_observed',month});
  return r;
 });
 return {rows,summary:{expected_months:range.months.length,observed_months:byMonth.size,months_with_exceptions:rows.filter(r=>r.exception_count>0).length,months_with_current_signed_handoff:rows.filter(r=>r.current_signed_ids.length).length}};
}
// The caller must scope all source rows to the authenticated owner/client,
// use exact current server observations, and signal any cap, partial source
// page, or unavailable source. No raw XML, names, notes, or employee data.
export function projectFiscalDossier({kind,report_period,source,control=null,truncated=false}={}){
 if(!FISCAL_DOSSIER_KINDS.includes(kind)||typeof truncated!=='boolean')throw Error('Tip de verificare nevalid.');
 const range=fiscalDossierRange(report_period),findings=[];
 if(truncated||source==null)return result(kind,report_period,range,[finding(truncated?'source_limit_or_truncated':'source_not_observed')],[],{},'unavailable');
 let output;
 switch(kind){
  case 'd406_segments':output=segmentsProjection(source,findings);break;
  case 'invoice_cutoff':output=cutoffProjection(source,range,findings);break;
  case 'invoice_counterparties':output=counterpartiesProjection(source,control,range,findings);break;
  case 'd112_handoffs':output=payrollProjection(source,range,findings);break;
  case 'd406_sections':output=sectionProjection(source,control,findings);break;
 }
 return result(kind,report_period,range,findings,output.rows,output.summary);
}
