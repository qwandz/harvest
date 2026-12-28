// Local, bounded metadata inspection of original SAF-T XML. NOT an XSD,
// DUK/Soft J, signature, consistency, receipt, accounting or fiscal validator.
import {inspectInvoiceXML,XML_LIMITS} from './safe-invoice-xml.js';
import {validReportPeriod} from './declaration-forms.js';
export const SAFT_SOURCE_LIMITS=Object.freeze({...XML_LIMITS,scalar:128});
export const SAFT_SOURCE_NAMESPACE='mfp:anaf:dgti:d406:declaratie:v1';
export const SAFT_SCHEMA_TEST_NAMESPACE='mfp:anaf:dgti:d406t:declaratie:v1';
export const SAFT_SOURCE_SCHEMA_REFERENCE='https://static.anaf.ro/static/10/Anaf/Declaratii_R/AplicatiiDec/Ro_SAFT_Schema_v249_2025.xsd';
export const SAFT_SOURCE_GUIDE='https://static.anaf.ro/static/10/Anaf/Informatii_R/saf_t.htm';
export const SAFT_SOURCE_MODEL_VERSION=1;
const messages={
 bytes:'Fișierul XML este gol, depășește limita locală sau nu este un flux de octeți.',
 encoding:'Doar XML UTF-8 este acceptat.',
 xml:'XML invalid, nesigur sau peste limitele de inspecție.',
 root:'Rădăcină / spațiu de nume SAF-T nesuportat.',
 namespace:'Spații de nume ale elementelor neuniforme sau nesuportate.'
};
export class SaftSourceError extends Error{
 constructor(code){super(messages[code]);this.name='SaftSourceError';this.code=code}
}
const fail=code=>{throw new SaftSourceError(code)};
const HEADER='AuditFile/Header',COMPANY=HEADER+'/Company',CRITERIA=HEADER+'/SelectionCriteria';
const sectionNames=['Header','MasterFiles','GeneralLedgerEntries','SourceDocuments'];
const scalarPaths=new Map([
 ['AuditFileVersion','audit_file_version'],['AuditFileCountry','audit_file_country'],['AuditFileDateCreated','date_created'],
 ['DefaultCurrencyCode','default_currency'],['SegmentIndex','segment_index'],['TotalSegmentsInsequence','total_segments']
].map(([name,key])=>[HEADER+'/'+name,key]));
scalarPaths.set(COMPANY+'/RegistrationNumber','registration');
for(const [name,key] of [['SelectionStartDate','start_date'],['SelectionEndDate','end_date'],['PeriodStart','start_period'],['PeriodStartYear','start_year'],['PeriodEnd','end_period'],['PeriodEndYear','end_year']])scalarPaths.set(CRITERIA+'/'+name,key);
const containers=new Set([HEADER,COMPANY,CRITERIA,...sectionNames.map(s=>'AuditFile/'+s)]);
const count=(map,key)=>map.set(key,(map.get(key)||0)+1);
const validDate=v=>{
 if(typeof v!=='string'||!/^20\d{2}-\d{2}-\d{2}$/.test(v))return null;
 const d=new Date(v+'T00:00:00Z');return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v?v:null;
};
const boundedInt=(v,min,max)=>typeof v==='string'&&/^\d{1,6}$/.test(v)&&Number(v)>=min&&Number(v)<=max?Number(v):null;
// Compare only a company-shaped registration number. Never return the identifier
// from the XML (a registration number might instead be a personal identifier).
const normalizedCui=v=>{
 const m=typeof v==='string'&&v.trim().match(/^(?:RO\s*)?(\d{2,10})$/i),n=m&&m[1].replace(/^0+/,'');
 return n&&/^\d{2,10}$/.test(n)?n:null;
};
const calendarRange=p=>{
 if(!validReportPeriod(p))return null;
 const y=Number(p.slice(0,4)),suffix=p.slice(5);
 let first=1,last=12;
 if(/^\d{2}$/.test(suffix))first=last=Number(suffix);
 else if(suffix.startsWith('T')){first=3*Number(suffix[1])-2;last=first+2}
 else if(suffix.startsWith('S')){first=6*Number(suffix[1])-5;last=first+5}
 const pad=n=>String(n).padStart(2,'0');
 return {year:y,first,last,start:y+'-'+pad(first)+'-01',end:y+'-'+pad(last)+'-'+pad(new Date(Date.UTC(y,last,0)).getUTCDate())};
};
// Second, deliberately narrow pass after the shared bounded XML lexical guard.
// No DOM or full object mapping; only scalar text at exact qualified paths is
// captured. Unknown content is never projected, logged, decoded or returned.
function collect(xml,namespace){
 const stack=[],counts=new Map(),values=new Map();
 let i=0;
 const append=s=>{
  const a=stack.at(-1)?.scalar;if(!a)return;
  if(a.bad)return;
  if(s.length>SAFT_SOURCE_LIMITS.scalar-a.text.length||s.includes('&')){a.bad=true;a.text='';return}
  a.text+=s;
 };
 while(i<xml.length){
  const next=xml.indexOf('<',i);
  if(next<0){append(xml.slice(i));break}
  append(xml.slice(i,next));i=next;
  if(xml.startsWith('<!--',i)){if(stack.at(-1)?.scalar)stack.at(-1).scalar.bad=true;i=xml.indexOf('-->',i+4)+3;continue}
  if(xml.startsWith('<![CDATA[',i)){if(stack.at(-1)?.scalar)stack.at(-1).scalar.bad=true;i=xml.indexOf(']]>',i+9)+3;continue}
  if(xml.startsWith('<?',i)){i=xml.indexOf('?>',i+2)+2;continue}
  // The first pass has already established valid bounded tags, attributes and
  // matching start/end qnames, so no unsafe fallback or partial result here.
  let j=i+1,quote='';
  for(;j<xml.length;j++){
   const c=xml[j];if(quote){if(c===quote)quote=''}else if(c==='"'||c==="'")quote=c;else if(c==='>')break;
  }
  if(j>=xml.length)fail('xml');
  let tag=xml.slice(i+1,j);i=j+1;
  if(tag[0]==='/'){stack.pop();continue}
  const closed=tag.endsWith('/');if(closed)tag=tag.slice(0,-1);
  const m=tag.match(/^([^\s]+)([\s\S]*)$/);if(!m)fail('xml');
  const name=m[1],local=name.split(':').at(-1),prefix=name.includes(':')?name.split(':')[0]:'';
  const parent=stack.at(-1),ns=new Map(parent?.ns||[]);if(parent?.scalar)parent.scalar.bad=true;
  let rest=m[2];
  while(rest.trim()){
   const a=rest.match(/^\s+([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/);if(!a)fail('xml');
   if(a[1]==='xmlns')ns.set('',a[2]??a[3]);
   else if(a[1].startsWith('xmlns:'))ns.set(a[1].slice(6),a[2]??a[3]);
   rest=rest.slice(a[0].length);
  }
  if(ns.get(prefix)!==namespace)fail('namespace');
  // Unknown branches stay unknown; a lookalike outside the exact path cannot
  // manufacture header metadata. Avoid unbounded path concatenation.
  const path=parent?(parent.path?parent.path+'/'+local:''):local;
  const key=scalarPaths.get(path);
  let scalar=null;
  if(containers.has(path))count(counts,path);
  if(key){
   scalar={text:'',bad:false};
   const seen=values.get(key)||[];seen.push(scalar);values.set(key,seen);
  }
  const known=containers.has(path)||path==='AuditFile';
  if(!closed)stack.push({ns,path:known?path:'',scalar});
 }
 return {counts,values};
}
export async function inspectSaftSource(bytes,{clientCui,reportPeriod}={}){
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<1||bytes.byteLength>SAFT_SOURCE_LIMITS.bytes)fail('bytes');
 // Snapshot so callers cannot mutate the exact bytes between inspection and hash.
 const source=new Uint8Array(bytes);
 let xml;try{xml=new TextDecoder('utf-8',{fatal:true}).decode(source)}catch{fail('encoding')}
 let root;try{root=inspectInvoiceXML(xml)}catch{fail('xml')}
 if(root.local!=='AuditFile'||![SAFT_SOURCE_NAMESPACE,SAFT_SCHEMA_TEST_NAMESPACE].includes(root.namespace))fail('root');
 const {counts,values}=collect(xml,root.namespace),issues=new Set();
 const n=key=>counts.get(key)||0;
 const field=(key,validator,enabled=true)=>{
  if(!enabled)return null;
  const entries=values.get(key)||[];
  if(entries.length!==1||entries[0].bad){issues.add((entries.length>1?'ambiguous_':entries.length?'invalid_':'missing_')+key);return null}
  const v=validator(entries[0].text.trim());if(v===null)issues.add('invalid_'+key);return v;
 };
 const token=rx=>v=>rx.test(v)?v:null;
 const header=n(HEADER)===1,company=header&&n(COMPANY)===1,criteria=header&&n(CRITERIA)===1;
 for(const [ok,path,key] of [[header,HEADER,'header'],[company,COMPANY,'company'],[criteria,CRITERIA,'selection_criteria']])if(!ok)issues.add((n(path)>1?'ambiguous_':'missing_')+key);
 if(root.namespace===SAFT_SCHEMA_TEST_NAMESPACE)issues.add('schema_test_namespace');
 const metadata={
  audit_file_version:field('audit_file_version',token(/^\d{1,4}(?:\.\d{1,4}){1,2}$/),header),
  audit_file_country:field('audit_file_country',token(/^[A-Z]{2}$/),header),
  date_created:field('date_created',validDate,header),
  default_currency:field('default_currency',token(/^[A-Z]{3}$/),header),
  segment_index:field('segment_index',v=>boundedInt(v,1,999999),header),
  total_segments:field('total_segments',v=>boundedInt(v,1,999999),header),
  period:null,sections:Object.fromEntries(sectionNames.map(name=>[name,n('AuditFile/'+name)]))
 };
 if(metadata.audit_file_country!==null&&metadata.audit_file_country!=='RO')issues.add('country_not_ro');
 for(const name of sectionNames)if(metadata.sections[name]>1)issues.add('duplicate_section_'+name);
 if(metadata.segment_index!==null&&metadata.total_segments!==null&&metadata.segment_index>metadata.total_segments)issues.add('segment_out_of_range');
 if(metadata.total_segments>1)issues.add('segmented_source');
 const registration=field('registration',normalizedCui,company),own=normalizedCui(clientCui);
 const company_match=registration!==null&&own!==null?registration===own:null;
 if(company_match===false)issues.add('company_mismatch');
 if(clientCui!==undefined&&own===null)issues.add('selected_company_unsupported');
 const dateFields=['start_date','end_date'],periodFields=['start_period','start_year','end_period','end_year'];
 let period_match=null,period_comparison_basis=null;
 const selected=calendarRange(reportPeriod);
 if(reportPeriod!==undefined&&!selected)issues.add('selected_period_unsupported');
 if(criteria){
  const hasDate=dateFields.some(k=>values.has(k)),hasPeriod=periodFields.some(k=>values.has(k));
  if(hasDate&&hasPeriod)issues.add('ambiguous_period_mode');
  else if(hasDate){
   const start=field('start_date',validDate),end=field('end_date',validDate);
   if(start!==null&&end!==null){
    if(start>end)issues.add('reversed_period');
    else{metadata.period={mode:'calendar_dates',start_date:start,end_date:end};
     if(selected){period_match=start===selected.start&&end===selected.end;period_comparison_basis='calendar_dates'}
    }
   }
  }else if(hasPeriod){
   const start=field('start_period',v=>boundedInt(v,0,999999)),sy=field('start_year',v=>boundedInt(v,2000,2099));
   const end=field('end_period',v=>boundedInt(v,0,999999)),ey=field('end_year',v=>boundedInt(v,2000,2099));
   if([start,sy,end,ey].every(v=>v!==null)){
    if(sy>ey||sy===ey&&start>end)issues.add('reversed_period');
    else{metadata.period={mode:'accounting_period_numbers',start_period:start,start_year:sy,end_period:end,end_year:ey};
     // This compares literal period numbers only. It does not establish that
     // the taxpayer's accounting periods map to calendar months.
     if(selected&&start>=1&&start<=12&&end>=1&&end<=12){period_match=sy===selected.year&&ey===selected.year&&start===selected.first&&end===selected.last;period_comparison_basis='accounting_period_numbers'}
     else if(selected)issues.add('accounting_period_not_comparable');
    }
   }
  }else issues.add('missing_period');
 }
 if(period_match===false)issues.add('period_mismatch');
 const sha256=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',source)),x=>x.toString(16).padStart(2,'0')).join('');
 return {kind:'saft_d406_source',model_version:SAFT_SOURCE_MODEL_VERSION,namespace:root.namespace,byte_length:source.byteLength,sha256,
  official_validation:'not_run',company_match,period_match,period_comparison_basis,metadata,issues:[...issues]};
}
