import {validPeriod,validDueDate} from './workflow.js';
import {documentDataValid} from './document-integrity.js';
import {zIdentity,zSequenceWarnings} from './paperwork.js';
import {validateZ} from './documents.js';
import {exactGross} from './counterparty-register.js';
export const Z_EVIDENCE_LIMIT=500;
export const Z_FLAGS={invalid_data:'Date extrase indisponibile',invalid_date:'Data raportului lipsește sau este invalidă',outside_month:'Data raportului este în altă lună',dossier_mismatch:'Luna dosarului diferă de data raportului',identity:'Serie fiscală sau număr Z neclar',identity_key:'Identitatea salvată nu corespunde datelor raportului',duplicate:'Identitate Z repetată posibil (verifică originalele)',warning:'Raport ambiguu, multiplu sau tip neclar',validation:'Datele nu trec verificările Z curente',amount:'Totalul brut RON nu poate fi însumat exact',unreviewed:'Documentul nu este aprobat/exportat'};
const states=['review','approved','exported','rejected'],approved=s=>s==='approved'||s==='exported';
const text=(v,max)=>typeof v==='string'?v.trim().slice(0,max):'';
function identity(data){return typeof data?.number==='string'&&typeof data?.device==='string'?zIdentity(data):null}
export function zMonthDays(period){const [y,m]=period.split('-').map(Number),last=new Date(Date.UTC(y,m,0)).getUTCDate();return Array.from({length:last},(_,i)=>period+'-'+String(i+1).padStart(2,'0'))}
export function summarizeZEvidence(rows,period){
 if(!validPeriod(period)||rows.length>Z_EVIDENCE_LIMIT)throw Error('Date neeligibile pentru calendarul Z.');
 const days=zMonthDays(period).map(date=>({date,reports:0,review:0,approved:0,exported:0,rejected:0,flagged:0,eligible:0,cents:0})),byDay=new Map(days.map(d=>[d.date,d])),counts={review:0,approved:0,exported:0,rejected:0},localKeys=new Map();
 for(const row of rows){const key=identity(row.data);if(key)localKeys.set(key,(localKeys.get(key)||0)+1);}
 let invalidDates=0,outsideMonth=0,duplicates=0,unclear=0,eligible=0,cents=0,flagged=0,unreviewed=0;
 const sources=[],verified=[];
 for(const row of rows){
  if(!states.includes(row.status))throw Error('Stare document necunoscută.');
  counts[row.status]++;
  const data=row.data,key=identity(data),flags=[];
  const date=validDueDate(data?.date)?data.date:null,day=date?byDay.get(date):null;
  if(!data)flags.push('invalid_data');
  if(!date){flags.push('invalid_date');invalidDates++}
  else if(!day){flags.push('outside_month');outsideMonth++}
  if(date&&row.intake_period&&row.intake_period!==date.slice(0,7))flags.push('dossier_mismatch');
  if(!key){flags.push('identity');unclear++}
  else if(row.duplicate_key!==key){flags.push('identity_key');unclear++}
  const duplicate=!!key&&(localKeys.get(key)>1||Number(row.identity_count)>1);
  if(duplicate){flags.push('duplicate');duplicates++}
  if(data&&(data.zWarning||!['standard','taxi'].includes(data.zMode)))flags.push('warning');
  if(!approved(row.status)){flags.push('unreviewed');unreviewed++}
  // Monetary figures are narrower than coverage: require an approved/exported,
  // current structurally valid Z, explicit stable identity and no duplicates.
  const value=data?exactGross(data.total,data.currency):{issue:'missing',cents:null};
  if(approved(row.status)&&data){
   let issues;try{issues=validateZ(data)}catch{issues=['invalid']}
   if(issues.length)flags.push('validation');
   if(value.issue||typeof data.total!=='number'||data.currency!=='RON')flags.push('amount');
  }
  const blocking=flags.some(f=>f!=='dossier_mismatch');
  const include=!!day&&!blocking&&value.cents!=null;
  if(include){eligible++;cents+=value.cents;if(!Number.isSafeInteger(cents))throw Error('Total prea mare pentru calcul exact.');verified.push({status:row.status,data});}
  const check=flags.some(f=>f!=='unreviewed');if(check)flagged++;
  if(day){day.reports++;day[row.status]++;if(check)day.flagged++;if(include){day.eligible++;day.cents+=value.cents;}}
  sources.push({id:row.id,name:text(row.name,120),status:row.status,date,calendar_date:day?date:null,intake_period:validPeriod(row.intake_period)?row.intake_period:null,number:text(data?.number,80),device:text(data?.device,80),mode:['taxi','standard'].includes(data?.zMode)?data.zMode:null,flags,cents:include?value.cents:null});
 }
 sources.sort((a,b)=>(a.calendar_date||'9999').localeCompare(b.calendar_date||'9999')||a.id.localeCompare(b.id));
 const warnings=zSequenceWarnings(verified);
 return {days,sources,counts,observed_days:days.filter(d=>d.reports>0).length,eligible_days:days.filter(d=>d.eligible>0).length,invalid_dates:invalidDates,outside_month:outsideMonth,duplicate_documents:duplicates,unclear_identity:unclear,flagged,eligible,excluded:rows.length-eligible,unreviewed,total_cents:eligible?cents:null,warnings};
}
const dateExpr="CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data,'$.date')='text' AND length(json_extract(d.data,'$.date'))=10 THEN json_extract(d.data,'$.date') END END";
const validDate="issue_date IS NOT NULL AND length(issue_date)=10 AND substr(issue_date,1,2)='20' AND date(issue_date,'+0 days')=issue_date";
const textFields=['number','device','currency','zMode','zWarning'];
const numericFields=['total','net','vat','cash','card','other','km','passengerKm','trips'];
const textSQL=k=>"CASE WHEN json_valid(data) THEN CASE WHEN json_type(data,'$."+k+"')='text' THEN CASE WHEN length(json_extract(data,'$."+k+"'))<=160 THEN json_extract(data,'$."+k+"') ELSE '[invalid]' END WHEN json_type(data,'$."+k+"') IS NULL OR json_type(data,'$."+k+"')='null' THEN NULL ELSE '[invalid]' END END AS "+k;
const numSQL=k=>"CASE WHEN json_valid(data) THEN CASE WHEN json_type(data,'$."+k+"') IN ('integer','real') THEN json_extract(data,'$."+k+"') WHEN json_type(data,'$."+k+"') IS NULL OR json_type(data,'$."+k+"')='null' THEN NULL ELSE '[invalid]' END END AS "+k;
export async function handleZEvidence(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/z-evidence')return null;
 h.accountant(u);if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams,client=q.get('client'),period=q.get('period');
 h.ok([...q.keys()].every(k=>['client','period'].includes(k)&&q.getAll(k).length===1)&&typeof client==='string'&&client.length>0&&client.length<=80&&validPeriod(period),'Alege o firmă și o lună validă.');
 const c=await h.checkClient(env,u,client);await h.limit(req,env,'z-evidence-'+u.workspace_id);
 const columns=['id','substr(name,1,120) AS name','status','intake_period','substr(duplicate_key,1,100) AS duplicate_key','issue_date',documentDataValid('matched')+' AS valid_data',...textFields.map(textSQL),...numericFields.map(numSQL),"CASE WHEN duplicate_key IS NOT NULL THEN (SELECT count(*) FROM documents x WHERE x.workspace_id=? AND x.client_id=? AND x.kind='z' AND x.duplicate_key=matched.duplicate_key) ELSE 0 END AS identity_count"].join(',');
 const rows=await h.all(env,`WITH scoped AS (SELECT d.id,d.name,d.status,d.intake_period,${dateExpr} AS issue_date FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='z'),
 matched AS (SELECT * FROM scoped WHERE (coalesce((${validDate}),0)=1 AND substr(issue_date,1,7)=?) OR intake_period=?),
 counts AS (SELECT (SELECT count(*) FROM matched) AS matched,(SELECT count(*) FROM scoped WHERE coalesce((${validDate}),0)=0 AND (intake_period IS NULL OR length(intake_period)<>7 OR substr(intake_period,1,2)<>'20' OR coalesce(date(intake_period||'-01','+0 days'),'')<>intake_period||'-01')) AS unassigned_invalid),
 visible_base AS (SELECT m.*,d.data,d.duplicate_key FROM matched m JOIN documents d ON d.id=m.id AND d.workspace_id=? AND d.client_id=? WHERE (SELECT matched FROM counts)<=? ORDER BY m.issue_date,m.id LIMIT ?),
 visible AS (SELECT ${columns} FROM visible_base matched)
 SELECT visible.*,counts.* FROM counts LEFT JOIN visible ON 1=1 ORDER BY issue_date,id`,u.workspace_id,c.id,period,period,u.workspace_id,c.id,Z_EVIDENCE_LIMIT,Z_EVIDENCE_LIMIT,u.workspace_id,c.id);
 const {matched,unassigned_invalid}=rows[0],meta={client:{id:c.id,name:c.name,cui:c.cui},period,matched,unassigned_invalid,source_limit:Z_EVIDENCE_LIMIT};
 if(matched>Z_EVIDENCE_LIMIT)return h.json({...meta,over_limit:true,days:[],sources:[],total_cents:null});
 const input=rows.filter(r=>r.id!=null).map(r=>({id:r.id,name:r.name,status:r.status,intake_period:r.intake_period,duplicate_key:r.duplicate_key,identity_count:r.identity_count,data:r.valid_data?{date:r.issue_date,...Object.fromEntries([...textFields,...numericFields].map(k=>[k,r[k]]))}:null}));
 if(input.length!==matched)throw h.err(409,'Documentele s-au modificat. Reîncarcă calendarul.');
 let summary;try{summary=summarizeZEvidence(input,period)}catch(e){throw h.err(400,e.message)}
 return h.json({...meta,over_limit:false,...summary});
}
