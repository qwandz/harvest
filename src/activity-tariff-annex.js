import {readBoundedJSON} from './request-limits.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {documentDataValid} from './document-integrity.js';
import {duplicateKey} from './documents.js';
const base='/api/activity-tariff-annex',KINDS=['invoice','receipt','z','bank','other'],LIMIT=500,PAGE=25,PROFILE_LIMIT=100,ANNEX_LIMIT=500,VERSION_LIMIT=50;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),version=v=>Number.isSafeInteger(v)&&v>=1&&v<VERSION_LIMIT;
const shape=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v)?v.trim():null;
const qOK=(q,keys)=>[...q.keys()].every(k=>keys.includes(k)&&q.getAll(k).length===1);
const periodOK=p=>validPeriod(p)&&p<=accountingDay().slice(0,7);
export function tariffMinor(v){
 if(typeof v!=='string'||!/^\d{1,8}(?:[.,]\d{1,2})?$/.test(v))throw Error('Sumă RON exactă, maximum opt cifre întregi și două zecimale.');
 const [a,b='']=v.split(/[.,]/);return Number(a)*100+Number(b.padEnd(2,'0'));
}
function validRates(rates){return Array.isArray(rates)&&rates.length===KINDS.length&&new Set(rates.map(r=>r.kind)).size===KINDS.length&&rates.every(r=>shape(r,['kind','included_qty','unit_minor'])&&KINDS.includes(r.kind)&&Number.isSafeInteger(r.included_qty)&&r.included_qty>=0&&r.included_qty<=LIMIT&&Number.isSafeInteger(r.unit_minor)&&r.unit_minor>=0&&r.unit_minor<=9999999999)}
export function activityTariffInput(b){
 const name=clean(b.name,100);
 if(!name||!validPeriod(b.period_from)||!validPeriod(b.period_to)||b.period_from>b.period_to||!Array.isArray(b.rates)||b.rates.length!==KINDS.length)throw Error('Declară denumirea, intervalul și toate cele cinci categorii.');
 const rates=b.rates.map(r=>{if(!shape(r,['kind','included_qty','unit']))throw Error('Tarif de categorie nevalid.');return {kind:r.kind,included_qty:r.included_qty,unit_minor:tariffMinor(r.unit)}});
 if(!validRates(rates))throw Error('Declară o singură rată și o cantitate inclusă între 0 și 500 pentru fiecare categorie.');
 return {name,period_from:b.period_from,period_to:b.period_to,currency:'RON',fixed_minor:tariffMinor(b.fixed),rates:KINDS.map(k=>rates.find(r=>r.kind===k))};
}
const emptyCounts=()=>KINDS.map(kind=>({kind,eligible:0,review:0,rejected:0,unknown:0}));
export function activityTariffCounts(rows,period){
 if(!validPeriod(period)||!Array.isArray(rows))throw Error('Perioadă sau sursă nevalidă.');
 if(rows.length>LIMIT)return {counts:[],unknown_unassigned:null,unknown_reasons:null,withheld:true};
 const counts=emptyCounts(),seen=new Set(),unknown_reasons={duplicate:0,invalid_sha:0,invalid_identity:0,invalid_data:0};let unknown_unassigned=0;
 for(const row of rows){
  if(!uuid(row.id)||seen.has(row.id))throw Error('Identități de document nevalide.');
  seen.add(row.id);const issue=validDueDate(row.date)?row.date.slice(0,7):null,intake=validPeriod(row.intake_period)?row.intake_period:null;
  const month=intake||(row.intake_period==null?issue:null);
  // Stored dossier is authoritative. Only a null intake can use a valid legacy date.
  if(!month){unknown_unassigned++;continue}
  if(month!==period)continue;
  const c=counts.find(x=>x.kind===row.kind);
  if(!c){unknown_unassigned++;continue}
  if(row.status==='review'){c.review++;continue}
  if(row.status==='rejected'){c.rejected++;continue}
  const canonical=row.kind==='invoice'&&validDueDate(row.date)&&typeof row.number==='string'&&typeof row.seller_cui==='string'?duplicateKey({kind:'invoice',seller:{cui:row.seller_cui},number:row.number,date:row.date}):null;
  // One primary reason per unknown unit; reviewed/rejected rows are instead
  // explicit exclusions even when their identities are duplicated.
  const reason=row.duplicate_sha===1||row.duplicate_identity===1?'duplicate':!hash(row.sha256)?'invalid_sha':row.valid_data!==1||!['approved','exported'].includes(row.status)?'invalid_data':row.kind==='invoice'&&(!canonical||canonical!==row.duplicate_key)?'invalid_identity':null;
  if(reason){c.unknown++;unknown_reasons[reason]++}else c.eligible++;
 }
 return {counts,unknown_unassigned,unknown_reasons,withheld:false};
}
export function activityTariffEstimate(profile,source){
 if(!profile||source.withheld)return null;
 if(profile.currency!=='RON'||!Number.isSafeInteger(profile.fixed_minor)||profile.fixed_minor<0||profile.fixed_minor>9999999999||!validRates(profile.rates)||source.counts.length!==KINDS.length)throw Error('Tarif sau sursă nevalidă.');
 const lines=KINDS.map(kind=>{
  const c=source.counts.find(x=>x.kind===kind),r=profile.rates.find(x=>x.kind===kind);
  if(!c||![c.eligible,c.review,c.rejected,c.unknown].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=LIMIT))throw Error('Număr de documente nevalid.');
  const excess_qty=Math.max(c.eligible-r.included_qty,0),subtotal_minor=excess_qty*r.unit_minor;
  if(!Number.isSafeInteger(subtotal_minor))throw Error('Limita aritmetică depășită.');
  return {kind,eligible:c.eligible,included_qty:r.included_qty,excess_qty,unit_minor:r.unit_minor,subtotal_minor};
 });
 const known_estimate_minor=lines.reduce((n,r)=>n+r.subtotal_minor,profile.fixed_minor);
 if(!Number.isSafeInteger(known_estimate_minor))throw Error('Limita aritmetică depășită.');
 const complete=source.unknown_unassigned===0&&source.counts.every(c=>c.unknown===0);
 return {fixed_minor:profile.fixed_minor,lines,known_estimate_minor,total_minor:complete?known_estimate_minor:null,complete};
}
// Scope uses the same local dossier semantics as monthly intake: explicit valid
// intake month takes precedence, otherwise only valid legacy issue date.
// Count-affecting fields, identity, original hash and saved update timestamp
// are the source fingerprint; unrelated invoice monetary fields are not used.
const dateExpr="CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data,'$.date')='text' AND length(json_extract(d.data,'$.date'))=10 THEN json_extract(d.data,'$.date') END END";
const textField=(path,max)=>"CASE WHEN json_valid(d.data) THEN CASE WHEN json_type(d.data,'"+path+"')='text' AND length(json_extract(d.data,'"+path+"'))<="+max+" THEN json_extract(d.data,'"+path+"') END END";
const validDate="issue_date IS NOT NULL AND issue_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(issue_date,'+0 days')=issue_date";
const validIntake="intake_period IS NOT NULL AND length(intake_period)=7 AND substr(intake_period,1,2)='20' AND date(intake_period||'-01','+0 days')=intake_period||'-01'";
const docsSQL=`(WITH scoped AS(SELECT d.id,d.kind,d.status,d.intake_period,d.sha256,d.updated_at,d.duplicate_key,${dateExpr} AS issue_date,${documentDataValid('d')} AS valid_data,${textField('$.number',100)} AS number,${textField('$.seller.cui',32)} AS seller_cui,EXISTS(SELECT 1 FROM documents x WHERE x.client_id=d.client_id AND x.sha256=d.sha256 AND x.workspace_id=d.workspace_id AND x.kind=d.kind AND x.id<>d.id) AS duplicate_sha,EXISTS(SELECT 1 FROM documents x WHERE x.client_id=d.client_id AND x.duplicate_key=d.duplicate_key AND x.workspace_id=d.workspace_id AND x.kind=d.kind AND x.id<>d.id) AS duplicate_identity FROM documents d WHERE d.workspace_id=? AND d.client_id=?), selected AS(SELECT * FROM scoped WHERE intake_period=? OR (intake_period IS NULL AND coalesce((${validDate}),0)=1 AND substr(issue_date,1,7)=?) OR (coalesce((${validIntake}),0)=0 AND (intake_period IS NOT NULL OR coalesce((${validDate}),0)=0)) ORDER BY id LIMIT 501) SELECT json_group_array(json_object('id',id,'kind',kind,'status',status,'intake_period',intake_period,'date',issue_date,'sha256',sha256,'updated_at',updated_at,'duplicate_key',duplicate_key,'valid_data',valid_data,'number',number,'seller_cui',seller_cui,'duplicate_sha',duplicate_sha,'duplicate_identity',duplicate_identity)) FROM selected)`;
const profilesSQL="(SELECT json_group_array(json_object('id',p.id,'client_id',p.client_id,'name',p.name,'period_from',p.period_from,'period_to',p.period_to,'currency',p.currency,'fixed_minor',p.fixed_minor,'rates',p.rates,'version',p.version,'state',p.state)) FROM (SELECT id,client_id,name,period_from,period_to,currency,fixed_minor,rates,version,state FROM activity_tariff_profiles WHERE workspace_id=? AND client_id=? AND state='active' AND period_from<=? AND period_to>=? ORDER BY id LIMIT 2) p)";
const docArgs=(s,p)=>[...s,p,p],profileArgs=(s,p)=>[...s,p,p];
const sourceGuard='('+docsSQL+'=? AND '+profilesSQL+'=?)';
const sourceArgs=(s,p,live)=>[...docArgs(s,p),live.raw.docs,...profileArgs(s,p),live.raw.profiles];
const projectProfile=r=>r&&({...r,rates:JSON.parse(r.rates)});
const projectAnnex=r=>r&&({...r,snapshot:JSON.parse(r.snapshot)});
async function loadSource(env,h,s,period){
 const raw=await h.first(env,'SELECT '+docsSQL+' AS docs,'+profilesSQL+' AS profiles',...docArgs(s,period),...profileArgs(s,period));
 if(!raw||typeof raw.docs!=='string'||typeof raw.profiles!=='string'||new TextEncoder().encode(raw.docs).length>500000)throw h.err(409,'Sursa depășește limita de lucru.');
 let counts,profile,estimate;
 try{
  counts=activityTariffCounts(JSON.parse(raw.docs),period);
  const profiles=JSON.parse(raw.profiles);if(profiles.length>1)throw Error('Tarife active suprapuse; verifică perioadele.');
  profile=profiles.length?projectProfile(profiles[0]):null;
  estimate=activityTariffEstimate(profile,counts);
 }catch(e){throw h.err(409,e.message)}
 const source_hash=counts.withheld?null:await h.sha(JSON.stringify([period,raw.docs,raw.profiles]));
 return {raw,source_hash,profile,estimate,...counts};
}
const stale=(row,live)=>!live?.source_hash||live.source_hash!==row.source_hash||!live.profile||live.profile.id!==row.profile_id||live.profile.version!==row.profile_version;
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const clientGuard='EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?)';
const authArgs=async(req,u,h)=>[await h.sha(h.tokenFrom(req)),u.id,u.workspace_id];
async function assertOwner(req,env,u,h){if(!await h.first(env,'SELECT 1 AS ok WHERE '+owner,...await authArgs(req,u,h)))throw h.err(403,'Sesiunea proprietarului nu mai este activă.')}
const tables={profiles:'activity_tariff_profiles',annexes:'activity_tariff_annexes'},histories={profiles:'activity_tariff_profile_versions',annexes:'activity_tariff_annex_versions'};
const stored=(env,h,s,kind,id)=>h.first(env,'SELECT * FROM '+tables[kind]+' WHERE workspace_id=? AND client_id=? AND id=?',...s,id);
const project=(r,k)=>k==='profiles'?projectProfile(r):projectAnnex(r);
async function projectLive(env,h,s,r){
 let live;try{live=await loadSource(env,h,s,r.period)}catch(e){if(e.status!==409)throw e}
 return {...projectAnnex(r),stale:stale(r,live)};
}
async function currentSource(env,h,s,period,expected){
 const live=await loadSource(env,h,s,period);if(!live.source_hash||live.source_hash!==expected||!live.profile||!live.estimate)throw h.err(409,'Tariful sau sursa s-a modificat; reîncarcă previzualizarea.');
 return live;
}
const noOverlap="NOT EXISTS(SELECT 1 FROM activity_tariff_profiles WHERE workspace_id=? AND client_id=? AND state='active' AND period_from<=? AND period_to>=? AND id<>?)";
export async function handleActivityTariffAnnex(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const match=p.match(/^\/api\/activity-tariff-annex\/(profiles|annexes)(?:\/([a-f0-9-]{36})\/(history|archive|review))?$/),kind=match?.[1],id=match?.[2],suffix=match?.[3],preview=p===base+'/preview';
 if(!preview&&(!kind||(id&&!uuid(id))||suffix==='archive'&&kind!=='profiles'||suffix==='review'&&kind!=='annexes'))throw h.err(404,'Registru inexistent.');
 await assertOwner(req,env,u,h);
 const reply=async(v,status=200)=>{await assertOwner(req,env,u,h);return h.json(v,status)};
 if(m==='GET'){
  const client=q.get('client'),period=q.get('period');h.ok(uuid(client),'Alege firma.');await h.checkClient(env,u,client);const s=[u.workspace_id,client];
  if(preview){
   h.ok(qOK(q,['client','period'])&&periodOK(period),'Alege luna.');
   const {raw,...live}=await loadSource(env,h,s,period);return reply({period,...live});
  }
  if(suffix==='history'){
   h.ok(qOK(q,['client']),'Filtru nevalid.');const row=await stored(env,h,s,kind,id);if(!row)throw h.err(404,'Fișă inexistentă.');
   const versions=await h.all(env,'SELECT v.* FROM '+histories[kind]+' v JOIN '+tables[kind]+' r ON r.id=v.record_id WHERE r.workspace_id=? AND r.client_id=? AND r.id=? ORDER BY v.version DESC LIMIT 51',...s,id);
   if(versions.length>VERSION_LIMIT)throw h.err(409,'Istoric indisponibil.');
   return reply({row:kind==='profiles'?projectProfile(row):await projectLive(env,h,s,row),versions:versions.map(r=>project(r,kind))});
  }
  if(id)throw h.err(405,'Metodă nepermisă.');
  const pageText=q.get('page')??'0',page=Number(pageText),max=kind==='profiles'?PROFILE_LIMIT:ANNEX_LIMIT;
  h.ok(qOK(q,kind==='profiles'?['client','page']:['client','period','page'])&&/^\d{1,2}$/.test(pageText)&&page<Math.ceil(max/PAGE)&&(kind==='profiles'||periodOK(period)),'Alege pagina și luna validă.');
  const rows=await h.all(env,'SELECT * FROM '+tables[kind]+' WHERE workspace_id=? AND client_id=?'+(kind==='profiles'?'':' AND period=?')+' ORDER BY created_at DESC,id LIMIT 26 OFFSET ?',...s,...(kind==='profiles'?[]:[period]),page*PAGE);
  if(page===Math.ceil(max/PAGE)-1&&rows.length>PAGE)throw h.err(409,'Registru peste limită.');
  let live;if(kind==='annexes'&&rows.length){try{live=await loadSource(env,h,s,period)}catch(e){if(e.status!==409)throw e}}
  return reply({rows:rows.slice(0,PAGE).map(r=>kind==='profiles'?projectProfile(r):{...projectAnnex(r),stale:stale(r,live)}),page,next:rows.length>PAGE?page+1:null});
 }
 if(m!=='POST'||preview||suffix==='history')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'activity-tariff-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,8192);h.ok(qOK(q,[])&&uuid(b?.client)&&b.confirm===true,'Confirmă explicit firma și datele.');await h.checkClient(env,u,b.client);
 const s=[u.workspace_id,b.client],sa=await authArgs(req,u,h);let stmt,action,newId=id,expected;
 if(suffix==='archive'){
  h.ok(shape(b,['client','version','confirm'])&&version(b.version),'Confirmă versiunea.');
  const old=await stored(env,h,s,kind,id);if(!old)throw h.err(404,'Tarif inexistent.');
  if(old.version!==b.version||old.state!=='active')throw h.err(409,'Versiune sau stare depășită.');
  stmt=h.sql(env,"UPDATE activity_tariff_profiles SET state='archived',version=version+1,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND state='active' AND "+owner+' AND '+clientGuard,u.id,...s,id,b.version,...sa,...s);
  expected=b.version+1;action='activity_tariff.profile_archived';
 }else if(suffix==='review'){
  h.ok(shape(b,['client','version','state','reason','confirm'])&&version(b.version)&&['pending','reviewed','acknowledged','cancelled'].includes(b.state)&&clean(b.reason,180),'Confirmă starea, versiunea și motivul.');
  const old=await stored(env,h,s,kind,id);if(!old)throw h.err(404,'Fișă inexistentă.');
  if(old.version!==b.version||old.state==='cancelled'||old.state===b.state||old.state!=='pending'&&!['pending','cancelled'].includes(b.state))throw h.err(409,'Stare sau versiune depășită.');
  const snapshot=JSON.parse(old.snapshot);h.ok((b.state!=='reviewed'||snapshot.estimate.complete)&&(b.state!=='acknowledged'||!snapshot.estimate.complete),'Valorile necunoscute pot fi consemnate, nu marcate complete.');
  let guard='',ga=[];
  if(b.state!=='cancelled'){const live=await currentSource(env,h,s,old.period,old.source_hash);guard=' AND '+sourceGuard;ga=sourceArgs(s,old.period,live)}
  stmt=h.sql(env,"UPDATE activity_tariff_annexes SET state=?,reason=?,changed_by=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND state<>'cancelled' AND "+owner+' AND '+clientGuard+guard,b.state,b.reason.trim(),u.id,...s,id,b.version,...sa,...s,...ga);
  expected=b.version+1;action='activity_tariff.annex_'+({pending:'reopened',reviewed:'reviewed',acknowledged:'acknowledged',cancelled:'cancelled'}[b.state]);
 }else{
  const create=b.id===undefined;h.ok(create?b.version===undefined:uuid(b.id)&&version(b.version),'Identificator sau versiune nevalidă.');
  newId=create?h.uuid():b.id;let old;if(!create){old=await stored(env,h,s,kind,newId);if(!old)throw h.err(404,'Fișă inexistentă.');if(old.version!==b.version||old.state==='archived'||old.state==='cancelled')throw h.err(409,'Versiune sau stare depășită.')}
  if(kind==='profiles'){
   h.ok(shape(b,['client','name','period_from','period_to','fixed','rates','confirm','id','version']),'Date nevalide.');
   let input;try{input=activityTariffInput(b)}catch(e){throw h.err(400,e.message)}
   const values=[input.name,input.period_from,input.period_to,input.fixed_minor,JSON.stringify(input.rates)];
   if(create)stmt=h.sql(env,'INSERT INTO activity_tariff_profiles(id,workspace_id,client_id,name,period_from,period_to,fixed_minor,rates,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,?,? WHERE '+owner+' AND '+clientGuard+' AND '+noOverlap+' AND (SELECT count(*) FROM activity_tariff_profiles WHERE workspace_id=? AND client_id=?)<100',newId,...s,...values,u.id,u.id,...sa,...s,...s,input.period_to,input.period_from,newId,...s);
   else stmt=h.sql(env,"UPDATE activity_tariff_profiles SET name=?,period_from=?,period_to=?,fixed_minor=?,rates=?,changed_by=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND state='active' AND "+owner+' AND '+clientGuard+' AND '+noOverlap,...values,u.id,...s,newId,b.version,...sa,...s,...s,input.period_to,input.period_from,newId);
   action='activity_tariff.profile_'+(create?'created':'corrected');
  }else{
   h.ok(shape(b,['client','period','profile_id','profile_version','source_hash','confirm','id','version'])&&periodOK(b.period)&&uuid(b.profile_id)&&Number.isSafeInteger(b.profile_version)&&b.profile_version>=1&&b.profile_version<=VERSION_LIMIT&&hash(b.source_hash),'Alege luna, profilul și sursa.');
   const live=await currentSource(env,h,s,b.period,b.source_hash);
   if(live.profile.id!==b.profile_id||live.profile.version!==b.profile_version)throw h.err(409,'Profilul nu mai corespunde lunii și reviziei.');
   const snapshot=JSON.stringify({profile:live.profile,counts:live.counts,unknown_unassigned:live.unknown_unassigned,unknown_reasons:live.unknown_reasons,estimate:live.estimate,basis:'eligible_stored_documents_only'});
   const ga=sourceArgs(s,b.period,live);
   if(create)stmt=h.sql(env,'INSERT INTO activity_tariff_annexes(id,workspace_id,client_id,period,profile_id,profile_version,source_hash,snapshot,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,?,? WHERE '+owner+' AND '+clientGuard+' AND '+sourceGuard+' AND (SELECT count(*) FROM activity_tariff_annexes WHERE workspace_id=? AND client_id=?)<500 AND NOT EXISTS(SELECT 1 FROM activity_tariff_annexes WHERE workspace_id=? AND client_id=? AND period=?)',newId,...s,b.period,b.profile_id,b.profile_version,b.source_hash,snapshot,u.id,u.id,...sa,...s,...ga,...s,...s,b.period);
   else{
    if(old.period!==b.period)throw h.err(409,'Luna este stabilă.');
    stmt=h.sql(env,"UPDATE activity_tariff_annexes SET profile_id=?,profile_version=?,source_hash=?,snapshot=?,state='pending',reason='Corectură declarată',changed_by=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND period=? AND id=? AND version=? AND state<>'cancelled' AND "+owner+' AND '+clientGuard+' AND '+sourceGuard,b.profile_id,b.profile_version,b.source_hash,snapshot,u.id,...s,b.period,newId,b.version,...sa,...s,...ga);
   }
   action='activity_tariff.annex_'+(create?'created':'corrected');
  }
  expected=create?1:b.version+1;
 }
 const auditId=h.uuid(),audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",auditId,u.workspace_id,u.id,action,newId);
 await env.DB.batch([stmt,audit]);
 if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND user_id=? AND action=? AND target=?',auditId,u.workspace_id,u.id,action,newId))throw h.err(409,'Sursa, sesiunea, intervalul, limita sau versiunea s-a modificat.');
 const row=await stored(env,h,s,kind,newId);if(!row||row.version!==expected)throw h.err(409,'Versiune depășită.');
 return reply({row:kind==='profiles'?projectProfile(row):await projectLive(env,h,s,row)},expected===1?201:200);
}
