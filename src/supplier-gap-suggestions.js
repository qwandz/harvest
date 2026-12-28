import {readBoundedJSON} from './request-limits.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {normalizeClientCui} from './client-import.js';
import {priorPracticePeriod} from './practice-worklog.js';
import {documentDataValid} from './document-integrity.js';
import {duplicateKey} from './documents.js';
const base='/api/supplier-gap-suggestions',LIMIT=500,CANDIDATE_LIMIT=100,PAGE=25,VERSION_LIMIT=50;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),version=v=>Number.isSafeInteger(v)&&v>=1&&v<VERSION_LIMIT;
const shape=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v)?v.trim():null;
const qOK=(q,keys)=>[...q.keys()].every(k=>keys.includes(k)&&q.getAll(k).length===1);
export function supplierGapPeriods(period){
 if(!validPeriod(period))return null;
 let p=period,out=[];for(let i=0;i<3;i++){p=priorPracticePeriod(p);if(!p)return null;out.unshift(p)}return out;
}
const completed=p=>!!supplierGapPeriods(p)&&p<accountingDay().slice(0,7);
const country=v=>typeof v==='string'?v.trim().toUpperCase():'';
const domestic=(v,c,explicit=false)=>{
 const id=normalizeClientCui(v),cc=country(c);return id&&(!cc||cc==='RO')&&(!explicit||cc==='RO'||/^RO\s*\d/i.test(v.trim()))?id:null;
};
const knownForeign=(v,c)=>typeof v==='string'&&/^[A-Z0-9][A-Z0-9.-]{1,39}$/i.test(v.trim())&&/^[A-Z]{2}$/.test(country(c))&&country(c)!=='RO'&&!/^RO\s*\d/i.test(v.trim());
const rowMonth=r=>validDueDate(r.date)?r.date.slice(0,7):null;
const relevant=(r,p)=>rowMonth(r)===p||r.intake_period===p;
export function projectSupplierGaps(rows,packets,period,clientCui){
 const prior_periods=supplierGapPeriods(period),own=normalizeClientCui(clientCui);
 if(!prior_periods||!own||!Array.isArray(rows)||!Array.isArray(packets))throw Error('Firma sau perioada nu este validă.');
 const coverage=prior_periods.map(period=>({period,submitted:packets.some(p=>p.period===period&&p.status==='submitted'),eligible_count:0}));
 const result={period,prior_periods,coverage,withheld:false,reason:null,candidates:[],excluded_historical:0,historical_duplicate_excluded:0,historical_invalid_excluded:0,current_ambiguous:0,unassigned:0};
 const withhold=reason=>({...result,withheld:true,reason,candidates:[]});
 if(rows.length>LIMIT)return withhold('Limita de 500 de facturi observate a fost depășită.');
 const groups=new Map(),present=new Set();
 for(const r of rows){
  const issue=rowMonth(r),intake=validPeriod(r.intake_period)?r.intake_period:null;
  if(!issue&&!intake){result.unassigned++;continue}
  const seller=domestic(r.seller_cui,r.seller_country),buyer=domestic(r.buyer_cui,r.buyer_country);
  if(relevant(r,period)){
   // An explicitly known own seller is not a purchase. Any possible domestic
   // supplier evidence (even rejected, credit or wrong dossier) blocks absence.
   if(seller&&seller!==own){present.add(seller)}
   else if(seller!==own&&!knownForeign(r.seller_cui,r.seller_country))result.current_ambiguous++;
  }
  if(!prior_periods.includes(issue)&&!prior_periods.includes(intake))continue;
  const supplier=domestic(r.seller_cui,r.seller_country,true),name=clean(r.seller_name,120),number=clean(r.number,100);
  const canonical=issue&&number&&supplier?duplicateKey({kind:'invoice',seller:{cui:r.seller_cui},number:r.number,date:r.date}):null;
  const duplicate=r.duplicate_sha===1||r.duplicate_identity===1;
  const integrity=r.valid_data===1&&hash(r.sha256)&&canonical!==null&&r.duplicate_key===canonical;
  const eligible=integrity&&!duplicate&&['approved','exported'].includes(r.status)&&prior_periods.includes(issue)&&(!r.intake_period||intake===issue)&&supplier&&buyer===own&&supplier!==own&&name&&number&&(r.credit_note==null||r.credit_note===0)&&(r.invoice_type==null||/^\d{3}$/.test(r.invoice_type)&&r.invoice_type!=='381')&&typeof r.total==='number'&&Number.isFinite(r.total)&&r.total>=0;
  if(!eligible){result.excluded_historical++;if(duplicate)result.historical_duplicate_excluded++;if(!integrity)result.historical_invalid_excluded++;continue}
  coverage.find(x=>x.period===issue).eligible_count++;
  const g=groups.get(supplier)||{supplier_key:'RO:'+supplier,supplier_cui:supplier,names:new Set(),months:new Map()};
  g.names.add(name);const docs=g.months.get(issue)||[];docs.push({id:r.id,number,date:r.date});g.months.set(issue,docs);groups.set(supplier,g);
 }
 if(result.unassigned||result.current_ambiguous)return withhold('Există facturi neatribuite sau identități curente neclare; absența nu poate fi evaluată.');
 if(coverage.some(c=>!c.submitted||!c.eligible_count))return withhold('Observații insuficiente: fiecare dintre cele trei luni necesită dosar declarat trimis și cel puțin o factură de cumpărare eligibilă.');
 for(const [supplier,g] of groups){
  if(g.months.size<2||present.has(supplier))continue;
  const months=[...g.months.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([period,documents])=>({period,count:documents.length,documents:documents.sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id))}));
  result.candidates.push({supplier_key:g.supplier_key,supplier_cui:supplier,names:[...g.names].sort(),months,month_count:months.length});
 }
 if(result.candidates.length>CANDIDATE_LIMIT)return withhold('Peste 100 de observații; nu se afișează o listă parțială.');
 result.candidates.sort((a,b)=>b.month_count-a.month_count||a.supplier_key.localeCompare(b.supplier_key));
 return result;
}
// Limit and scope are used identically for preview and the atomic write guard.
const textField=(path,max)=>"CASE WHEN json_valid(data) THEN CASE WHEN json_type(data,'"+path+"')='text' AND length(json_extract(data,'"+path+"'))<="+max+" THEN json_extract(data,'"+path+"') WHEN json_type(data,'"+path+"') IS NULL OR json_type(data,'"+path+"')='null' THEN NULL ELSE '[invalid]' END END";
const numField=(path,boolean=false)=>"CASE WHEN json_valid(data) THEN CASE WHEN json_type(data,'"+path+"') IN ("+(boolean?"'integer','true','false'":"'integer','real'")+") THEN json_extract(data,'"+path+"') WHEN json_type(data,'"+path+"') IS NULL OR json_type(data,'"+path+"')='null' THEN NULL ELSE '[invalid]' END END";
const dateExpr=textField('$.date',10);
const validDate="issue_date IS NOT NULL AND issue_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(issue_date,'+0 days')=issue_date";
const validIntake="intake_period IS NOT NULL AND length(intake_period)=7 AND substr(intake_period,1,2)='20' AND date(intake_period||'-01','+0 days')=intake_period||'-01'";
const fields=['id','status','intake_period','issue_date','sha256','duplicate_key','updated_at','valid_data','duplicate_sha','duplicate_identity',textField('$.number',100)+' AS number',textField('$.seller.cui',32)+' AS seller_cui',textField('$.seller.country',10)+' AS seller_country',textField('$.seller.name',120)+' AS seller_name',textField('$.buyer.cui',32)+' AS buyer_cui',textField('$.buyer.country',10)+' AS buyer_country',numField('$.creditNote',true)+' AS credit_note',textField('$.invoiceTypeCode',10)+' AS invoice_type',numField('$.total')+' AS total'].join(',');
const docsSQL=`(WITH scoped AS(SELECT d.id,d.status,d.intake_period,d.sha256,d.duplicate_key,d.updated_at,d.data,${dateExpr} AS issue_date,${documentDataValid('d')} AS valid_data,EXISTS(SELECT 1 FROM documents x WHERE x.client_id=d.client_id AND x.sha256=d.sha256 AND x.workspace_id=d.workspace_id AND x.kind='invoice' AND x.id<>d.id) AS duplicate_sha,EXISTS(SELECT 1 FROM documents x WHERE x.client_id=d.client_id AND x.duplicate_key=d.duplicate_key AND x.workspace_id=d.workspace_id AND x.kind='invoice' AND x.id<>d.id) AS duplicate_identity FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='invoice'), selected AS(SELECT ${fields} FROM scoped WHERE (coalesce((${validDate}),0)=1 AND substr(issue_date,1,7) BETWEEN ? AND ?) OR (coalesce((${validIntake}),0)=1 AND intake_period BETWEEN ? AND ?) OR (coalesce((${validDate}),0)=0 AND coalesce((${validIntake}),0)=0) ORDER BY id LIMIT 501) SELECT json_group_array(json_object('id',id,'status',status,'intake_period',intake_period,'date',issue_date,'sha256',sha256,'duplicate_key',duplicate_key,'updated_at',updated_at,'valid_data',valid_data,'duplicate_sha',duplicate_sha,'duplicate_identity',duplicate_identity,'number',number,'seller_cui',seller_cui,'seller_country',seller_country,'seller_name',seller_name,'buyer_cui',buyer_cui,'buyer_country',buyer_country,'credit_note',credit_note,'invoice_type',invoice_type,'total',total)) FROM selected)`;
const packetsSQL="(SELECT json_group_array(json_object('period',p.period,'status',p.status,'submitted_at',p.submitted_at)) FROM (SELECT period,status,submitted_at FROM monthly_packets WHERE workspace_id=? AND client_id=? AND period BETWEEN ? AND ? ORDER BY period LIMIT 4) p)";
const docArgs=(s,period)=>[...s,supplierGapPeriods(period)[0],period,supplierGapPeriods(period)[0],period];
const packetArgs=(s,period)=>[...s,supplierGapPeriods(period)[0],period];
async function loadSource(env,h,s,period,client){
 const raw=await h.first(env,'SELECT '+docsSQL+' AS docs,'+packetsSQL+' AS packets',...docArgs(s,period),...packetArgs(s,period));
 if(!raw||typeof raw.docs!=='string'||typeof raw.packets!=='string'||new TextEncoder().encode(raw.docs).length>650000)throw h.err(409,'Sursa depășește limita de lucru.');
 let report;try{report=projectSupplierGaps(JSON.parse(raw.docs),JSON.parse(raw.packets),period,client.cui)}catch(e){throw h.err(400,e.message)}
 const source_hash=report.withheld?null:await h.sha(JSON.stringify([client.cui,period,raw.docs,raw.packets]));
 return {report,raw,source_hash};
}
const sourceGuard='('+docsSQL+'=? AND '+packetsSQL+'=?)';
const sourceArgs=(s,p,live)=>[...docArgs(s,p),live.raw.docs,...packetArgs(s,p),live.raw.packets];
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const clientGuard='EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=? AND cui=?)';
const authArgs=async(req,u,h)=>[await h.sha(h.tokenFrom(req)),u.id,u.workspace_id];
async function assertOwner(req,env,u,h){if(!await h.first(env,'SELECT 1 AS ok WHERE '+owner,...await authArgs(req,u,h)))throw h.err(403,'Sesiunea proprietarului nu mai este activă.')}
const project=(r,source)=>({...r,snapshot:JSON.parse(r.snapshot),stale:!source?.source_hash||source.source_hash!==r.source_hash||!source.report.candidates.some(c=>c.supplier_key===r.supplier_key)});
const stored=(env,h,s,id)=>h.first(env,'SELECT * FROM supplier_gap_decisions WHERE workspace_id=? AND client_id=? AND id=?',...s,id);
export async function handleSupplierGapSuggestions(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const match=p.match(/^\/api\/supplier-gap-suggestions\/([a-f0-9-]{36})\/history$/),id=match?.[1];
 if(p!==base&&!uuid(id))throw h.err(404,'Fișă inexistentă.');
 await assertOwner(req,env,u,h);
 const reply=async(v,status=200)=>{await assertOwner(req,env,u,h);return h.json(v,status)};
 if(m==='GET'){
  const client=q.get('client');h.ok(uuid(client),'Alege firma.');const c=await h.checkClient(env,u,client),s=[u.workspace_id,client];
  if(id){
   h.ok(qOK(q,['client']),'Filtru nevalid.');const row=await stored(env,h,s,id);if(!row)throw h.err(404,'Fișă inexistentă.');
   let live;try{live=await loadSource(env,h,s,row.period,c)}catch(e){if(![400,409].includes(e.status))throw e}
   const versions=await h.all(env,'SELECT v.* FROM supplier_gap_versions v JOIN supplier_gap_decisions r ON r.id=v.record_id WHERE r.workspace_id=? AND r.client_id=? AND r.id=? ORDER BY v.version DESC LIMIT 51',...s,id);
   if(versions.length>VERSION_LIMIT)throw h.err(409,'Istoric indisponibil.');
   return reply({row:project(row,live),versions:versions.map(v=>({...v,snapshot:JSON.parse(v.snapshot)}))});
  }
  const period=q.get('period'),pageText=q.get('page')??'0',page=Number(pageText);
  h.ok(qOK(q,['client','period','page'])&&completed(period)&&/^\d{1,2}$/.test(pageText)&&page<4,'Alege o lună completă cu trei luni precedente și pagina validă.');
  const live=await loadSource(env,h,s,period,c),rows=await h.all(env,'SELECT * FROM supplier_gap_decisions WHERE workspace_id=? AND client_id=? AND period=? ORDER BY created_at DESC,id LIMIT 26 OFFSET ?',...s,period,page*PAGE);
  if(page===3&&rows.length>PAGE)throw h.err(409,'Limita deciziilor a fost depășită.');
  return reply({...live.report,source_hash:live.source_hash,rows:rows.slice(0,PAGE).map(r=>project(r,live)),page,next:rows.length>PAGE?page+1:null});
 }
 if(m!=='POST'||id)throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'supplier-gap-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096);h.ok(qOK(q,[])&&shape(b,['client','period','supplier_key','source_hash','decision','reason','confirm','id','version'])&&b.confirm===true&&uuid(b.client)&&completed(b.period)&&/^RO:\d{2,10}$/.test(b.supplier_key||'')&&hash(b.source_hash)&&['watch','not_applicable','acknowledged'].includes(b.decision)&&clean(b.reason,180),'Confirmă observația, perioada și motivul.');
 const create=b.id===undefined;h.ok(create?b.version===undefined:uuid(b.id)&&version(b.version),'Identificator sau versiune nevalidă.');
 const c=await h.checkClient(env,u,b.client),s=[u.workspace_id,b.client],live=await loadSource(env,h,s,b.period,c);
 const candidate=live.report.candidates.find(x=>x.supplier_key===b.supplier_key);
 if(!candidate||live.source_hash!==b.source_hash)throw h.err(409,'Observația nu mai este disponibilă; reîncarcă sursa.');
 const snapshot=JSON.stringify({...candidate,coverage:live.report.coverage,prior_periods:live.report.prior_periods,historical_duplicate_excluded:live.report.historical_duplicate_excluded,historical_invalid_excluded:live.report.historical_invalid_excluded,basis:'local_observation_only'});
 h.ok(snapshot.length<=128000,'Observația depășește limita fișei.');
 const newId=create?h.uuid():b.id,sa=await authArgs(req,u,h),ga=sourceArgs(s,b.period,live);let stmt;
 if(create)stmt=h.sql(env,'INSERT INTO supplier_gap_decisions(id,workspace_id,client_id,period,supplier_key,source_hash,snapshot,decision,reason,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE '+owner+' AND '+clientGuard+' AND '+sourceGuard+' AND (SELECT count(*) FROM supplier_gap_decisions WHERE workspace_id=? AND client_id=? AND period=?)<100 AND NOT EXISTS(SELECT 1 FROM supplier_gap_decisions WHERE workspace_id=? AND client_id=? AND period=? AND supplier_key=?)',newId,...s,b.period,b.supplier_key,b.source_hash,snapshot,b.decision,b.reason.trim(),u.id,u.id,...sa,...s,c.cui,...ga,...s,b.period,...s,b.period,b.supplier_key);
 else{
  const old=await stored(env,h,s,newId);if(!old)throw h.err(404,'Fișă inexistentă.');
  if(old.version!==b.version||old.period!==b.period||old.supplier_key!==b.supplier_key)throw h.err(409,'Identitate sau versiune depășită.');
  stmt=h.sql(env,'UPDATE supplier_gap_decisions SET source_hash=?,snapshot=?,decision=?,reason=?,version=version+1,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND period=? AND supplier_key=? AND id=? AND version=? AND '+owner+' AND '+clientGuard+' AND '+sourceGuard,b.source_hash,snapshot,b.decision,b.reason.trim(),u.id,...s,b.period,b.supplier_key,newId,b.version,...sa,...s,c.cui,...ga);
 }
 const auditId=h.uuid(),action='supplier_gap.'+(create?'created':'corrected'),audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",auditId,u.workspace_id,u.id,action,newId);
 await env.DB.batch([stmt,audit]);
 if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND user_id=? AND action=? AND target=?',auditId,u.workspace_id,u.id,action,newId))throw h.err(409,'Sursa, sesiunea, identitatea sau versiunea s-a modificat.');
 const row=await stored(env,h,s,newId);if(!row||row.version!==(create?1:b.version+1))throw h.err(409,'Versiune depășită.');
 let after;try{const current=await h.checkClient(env,u,b.client);after=await loadSource(env,h,s,b.period,current)}catch(e){if(![400,404,409].includes(e.status))throw e}
 return reply({row:project(row,after)},create?201:200);
}
