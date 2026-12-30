import {closeInventory} from './close-inventory.js';
import {readBoundedJSON,readBoundedBytes} from './request-limits.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {projectDraftLedger} from './draft-ledger-reports.js';
import {documentDataValid} from './document-integrity.js';
import {grantPackPath} from './grant-pack-common.js';
import {zipSync,strToU8} from 'fflate';

const BASE='/api/close-studio', MAXPACK=8_000_000, MAXFILE=4_000_000;
const UUID=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const HASH=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const shape=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k));
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.trim().length<=max&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v)?v.trim():null;
const yearOk=y=>typeof y==='string'&&/^20\d{2}$/.test(y)&&y<=accountingDay().slice(0,4);
const periodOk=v=>validPeriod(v)&&v<=accountingDay().slice(0,7);
const countBytes=v=>new TextEncoder().encode(v).length;
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const argsOwner=async(req,u,h)=>[await h.sha(h.tokenFrom(req)),u.id,u.workspace_id];
export const liveOwner=(...a)=>live(...a);
async function live(req,env,u,h){h.accountant(u);if(!await h.first(env,'SELECT 1 AS ok WHERE '+owner,...await argsOwner(req,u,h)))throw h.err(403,'Sesiunea proprietarului nu mai este activă.');}
const draftSet=`(SELECT json_group_array(json_patch(json_object('id',d.id,'entry_date',d.entry_date,'description',d.description,'lines',d.lines,'revision',d.revision,'archived_at',d.archived_at,'shape_ok',
 CASE WHEN json_valid(d.lines) THEN CASE WHEN json_type(d.lines)='array' THEN CASE WHEN EXISTS(SELECT 1 FROM json_each(d.lines) j WHERE CASE WHEN j.type<>'object' THEN 1 ELSE json_type(j.value,'$.amount') IS NOT 'integer' OR (SELECT count(*) FROM json_each(j.value))<>6 END) THEN 0 ELSE 1 END ELSE 0 END ELSE 0 END),CASE WHEN d.source_state='manual' THEN '{}' ELSE json_object('source_state',d.source_state) END))
 FROM (SELECT id,entry_date,description,lines,revision,archived_at,source_state FROM journal_drafts_source_view WHERE workspace_id=? AND client_id=? AND substr(entry_date,1,7)=? ORDER BY id LIMIT 51) d)`;
const noInvalidDates="NOT EXISTS(SELECT 1 FROM journal_drafts WHERE workspace_id=? AND client_id=? AND archived_at IS NULL AND (date(entry_date,'+0 days') IS NOT entry_date OR entry_date NOT GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]'))";
const sealLatest=`(SELECT coalesce(max(version),0) FROM work_month_seals WHERE workspace_id=? AND client_id=? AND period=?)`;
const annualSourcesOK="NOT EXISTS(SELECT 1 FROM journal_drafts_source_view WHERE workspace_id=? AND client_id=? AND substr(entry_date,1,4)=? AND archived_at IS NULL AND source_state IN ('stale','legacy_unverified'))";
const annualLatest=`(SELECT coalesce(max(version),0) FROM work_annual_dossiers WHERE workspace_id=? AND client_id=? AND year=?)`;
const monthsSet=`(SELECT json_group_array(json_object('id',e.id,'period',e.period,'version',e.version,'state',e.state,'source_hash',e.source_hash,'report',e.report)) FROM
 (SELECT s.id,s.period,s.version,s.state,s.source_hash,s.report FROM work_month_seals s WHERE s.workspace_id=? AND s.client_id=? AND substr(s.period,1,4)=?
 AND s.version=(SELECT max(t.version) FROM work_month_seals t WHERE t.workspace_id=s.workspace_id AND t.client_id=s.client_id AND t.period=s.period) ORDER BY s.period LIMIT 13) e)`;
const docsSet=`(SELECT json_group_array(json_object('id',d.id,'name',d.name,'mime',d.mime,'sha256',d.sha256,'object_key',d.object_key,'status',d.status,'updated_at',d.updated_at,'data',d.data))
 FROM (SELECT d.id,d.name,d.mime,d.sha256,d.object_key,d.status,d.updated_at,d.data FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id IN (SELECT value FROM json_each(?)) AND d.status IN ('approved','exported') AND ${documentDataValid('d')} ORDER BY d.id LIMIT 15) d)`;
const monthCurrent=(env,h,s,p)=>h.first(env,'SELECT * FROM work_month_seals WHERE workspace_id=? AND client_id=? AND period=? ORDER BY version DESC LIMIT 1',...s,p);
const annualCurrent=(env,h,s,y)=>h.first(env,'SELECT * FROM work_annual_dossiers WHERE workspace_id=? AND client_id=? AND year=? ORDER BY version DESC LIMIT 1',...s,y);
const publicSeal=r=>r?{id:r.id,period:r.period,version:r.version,state:r.state,source_hash:r.source_hash,report:JSON.parse(r.report),reason:r.reason,created_at:r.created_at}:null;
const publicDossier=r=>r?{id:r.id,year:r.year,version:r.version,state:r.state,source_hash:r.source_hash,snapshot:JSON.parse(r.snapshot),reason:r.reason,created_at:r.created_at}:null;
function audit(env,h,u,action,target){return h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,target);}
async function monthSource(env,h,s,p){
 const r=await h.first(env,'SELECT '+draftSet+' AS raw,'+noInvalidDates+' AS dates_ok',...s,p,...s);
 if(!r||typeof r.raw!=='string'||countBytes(r.raw)>400000||!r.dates_ok)throw h.err(409,'Sursa ciornelor este nevalidă sau depășește limita. Corectează excepțiile înainte de sigilare.');
 let rows;try{rows=JSON.parse(r.raw)}catch{throw h.err(409,'Sursa ciornelor nu poate fi citită.')}
 if(!Array.isArray(rows)||rows.length>50||rows.some(x=>!validDueDate(x.entry_date)||!x.entry_date.startsWith(p+'-')))throw h.err(409,'Sursa de lucru nu este completă.');
 const accounts=await h.all(env,'SELECT id FROM work_accounts WHERE workspace_id=? AND client_id=? ORDER BY id LIMIT 201',...s);
 const report=projectDraftLedger(rows,accounts.map(x=>x.id),p);
 if(report.withheld)throw h.err(409,'Există ciorne nevalide; controlul lunar este reținut.');
 const summary={active:report.selected_count,archived:rows.filter(x=>x.archived_at!=null).length,debit:report.totals.debit,credit:report.totals.credit,lines:report.totals.lines};
 return {raw:r.raw,hash:await h.sha(r.raw),summary};
}
async function monthResult(env,h,s,p){
 const latest=await monthCurrent(env,h,s,p),history=await h.all(env,'SELECT id,period,version,state,source_hash,report,reason,created_at FROM work_month_seals WHERE workspace_id=? AND client_id=? AND period=? ORDER BY version DESC LIMIT 20',...s,p);
 let current=null,problem=null;
 try{const v=await monthSource(env,h,s,p);current={hash:v.hash,summary:v.summary}}catch(e){if(e.status!==409)throw e;problem=e.message;}
 return {period:p,inventory:latest?await closeInventory(env,h,s,p,latest.version):null,latest:publicSeal(latest),history:history.map(publicSeal),current,problem,stale:latest?.state==='sealed'&&(!current||current.hash!==latest.source_hash)};
}
export const ANNUAL_CATEGORIES=Object.freeze([
 ['trial','Balanță și comparații de închidere'],['journal','Registru-jurnal / fișe de cont'],['inventory','Inventarierea activelor și datoriilor'],['confirmations','Confirmări de solduri'],['depreciation','Amortizări'],['adjustments','Regularizări și închiderea conturilor'],['statements','Situații financiare și anexe'],['declarations','Declarații și recipise aplicabile'],['other','Alte verificări și explicații ale contabilului']
]);
export function annualChecks(input){
 if(!Array.isArray(input)||input.length!==ANNUAL_CATEGORIES.length)throw Error('Revizuiește toate categoriile de pregătire.');
 return ANNUAL_CATEGORIES.map(([category])=>{
  const x=input.filter(c=>c?.category===category);if(x.length!==1||!shape(x[0],['category','state','document','note']))throw Error('Categorie nevalidă sau repetată.');
  const c=x[0];if(!['pending','reviewed','exception','not_applicable'].includes(c.state)||typeof c.document!=='string'||(c.document!==''&&!UUID(c.document))||typeof c.note!=='string'||c.note.length>250)throw Error('Stare sau document nevalid.');
  const note=c.note===''?'':clean(c.note,250);if(note===null||c.state==='reviewed'&&!c.document||['exception','not_applicable'].includes(c.state)&&!note||c.state==='pending'&&c.document)throw Error('Dovezile revizuite cer original; excepțiile și neaplicabilitatea cer motiv.'); 
  return {category,state:c.state,document:c.document,note};
 });
}
async function annualSource(env,h,s,y,checks){
 const ids=[...new Set(checks.map(x=>x.document).filter(Boolean))].sort(),idsJSON=JSON.stringify(ids);
 const r=await h.first(env,'SELECT '+monthsSet+' AS month_raw,'+docsSet+' AS document_raw,'+annualSourcesOK+' AS sources_ok',...s,y,...s,idsJSON,...s,y);
 if(!r||typeof r.month_raw!=='string'||typeof r.document_raw!=='string'||countBytes(r.month_raw)>25000||countBytes(r.document_raw)>100000)throw h.err(409,'Sursele anuale nu sunt disponibile în limitele de lucru.');
 const seals=JSON.parse(r.month_raw),rawDocs=JSON.parse(r.document_raw);
 if(!Array.isArray(seals)||seals.length>12||!Array.isArray(rawDocs)||rawDocs.length!==ids.length||rawDocs.some(d=>!ids.includes(d.id)||d.object_key!==s.join('/')+'/'+d.id||!HASH(d.sha256)))throw h.err(409,'Un original selectat nu mai este eligibil în această firmă.');
 const months=Array.from({length:12},(_,i)=>{const period=y+'-'+String(i+1).padStart(2,'0'),m=seals.find(x=>x.period===period);return m?{...m,report:JSON.parse(m.report)}:{period,state:'missing'}});
 const documents=rawDocs.map(({data,object_key,...d})=>d);
 const snapshot={year:y,checks,months,documents,basis:'private_calendar_year_preparation_only'};
 const ready=!!r.sources_ok&&y<accountingDay().slice(0,4)&&months.every(m=>m.state==='sealed')&&checks.every(x=>x.state==='reviewed'||x.state==='not_applicable')&&checks.some(x=>x.state==='reviewed');
 const hash=await h.sha(JSON.stringify([y,checks,r.month_raw,r.document_raw,...(r.sources_ok?[]:['stale_document_journal'])]));
 return {...r,idsJSON,snapshot,hash,ready};
}
export async function annualResult(env,h,s,y){
 const latest=await annualCurrent(env,h,s,y),saved=publicDossier(latest),history=await h.all(env,'SELECT id,version,state,source_hash,reason,created_at FROM work_annual_dossiers WHERE workspace_id=? AND client_id=? AND year=? ORDER BY version DESC LIMIT 20',...s,y);
 const docs=await h.all(env,`SELECT d.id,d.name,d.sha256,d.created_at FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.status IN ('approved','exported') AND ${documentDataValid('d')} ORDER BY d.created_at DESC,d.id LIMIT 101`,...s);
 let source=null,problem=null;
 try{source=await annualSource(env,h,s,y,saved?.snapshot.checks||ANNUAL_CATEGORIES.map(([category])=>({category,state:'pending',document:'',note:''})));}catch(e){if(e.status!==409)throw e;problem=e.message;}
 if(source&&!source.sources_ok)problem='O ciornă legată de document are sursa modificată sau neverificată. Redeschide luna și corectează ciorna înainte de pregătire.';
 if(!source&&saved)source=await annualSource(env,h,s,y,ANNUAL_CATEGORIES.map(([category])=>({category,state:'pending',document:'',note:''})));
 return {year:y,saved,history,documents:docs.slice(0,100),documents_truncated:docs.length>100,months:source?.snapshot.months||[],stale:!!saved&&(!!problem||source?.hash!==saved.source_hash),problem};
}
function changed(e){return /close_seal_guard|close_annual_guard|UNIQUE constraint/.test(String(e.message));}
async function pack(req,env,u,h,s,b){
 const saved=await annualCurrent(env,h,s,b.year);if(!saved||saved.version!==b.version||saved.state!=='prepared'||saved.source_hash!==b.source_hash)throw h.err(409,'Dosarul anual pregătit nu mai este cel selectat.');
 const checks=JSON.parse(saved.snapshot).checks;
 const current=await annualSource(env,h,s,b.year,checks);
 if(!current.ready||current.hash!==saved.source_hash)throw h.err(409,'Dovezile anuale s-au modificat. Reia revizuirea.');
 const entries=Object.create(null),originals=[],months=[];let total=0;
 for(const doc of current.snapshot.documents){
  const key=s.join('/')+'/'+doc.id,obj=await env.FILES.get(key);
  if(!obj||!Number.isSafeInteger(obj.size)||obj.size<1||obj.size>MAXFILE||obj.size>MAXPACK-total){await obj?.body?.cancel().catch(()=>{});throw h.err(obj?413:409,'Un original lipsește sau depășește limita de 4 MB / 8 MB. Nu se creează pachet parțial.');}
  const bytes=await readBoundedBytes(new Response(obj.body,{headers:{'Content-Length':String(obj.size)}}),obj.size,h.err);
  if(bytes.length!==obj.size||await h.sha(bytes)!==doc.sha256)throw h.err(409,'Integritatea originalului nu a putut fi verificată. Pachetul nu a fost creat.');
  const path=grantPackPath(doc.id,doc.mime);entries[path]=bytes;total+=bytes.length;originals.push({id:doc.id,path,sha256:doc.sha256,bytes:bytes.length,name:doc.name});
 }
 for(const m of current.snapshot.months){
  const row=await h.first(env,'SELECT * FROM work_month_seals WHERE workspace_id=? AND client_id=? AND period=? AND id=? AND version=?',...s,m.period,m.id,m.version);
  if(!row||row.state!=='sealed'||row.source_hash!==m.source_hash||await h.sha(row.snapshot)!==m.source_hash)throw h.err(409,'Integritatea unui sigiliu lunar nu a putut fi verificată.');
  months.push({...m,drafts:JSON.parse(row.snapshot)});
 }
 const recheck=await annualSource(env,h,s,b.year,checks),latest=await annualCurrent(env,h,s,b.year);
 if(latest?.id!==saved.id||recheck.hash!==saved.source_hash)throw h.err(409,'Dosarul s-a modificat în timpul pregătirii.');
 await live(req,env,u,h);
 entries['manifest.json']=strToU8(JSON.stringify({basis:current.snapshot.basis,year:b.year,client_id:s[1],version:saved.version,source_hash:saved.source_hash,originals,notice:'Pachet privat de pregătire; nu este arhivă certificată, situație financiară statutară sau depunere.'},null,2));
 entries['dosar-anual.json']=strToU8(saved.snapshot);
 entries['sigilii-lunare.json']=strToU8(JSON.stringify(months));
 const result=zipSync(entries,{level:0});
 // Release the prepared private bytes only after atomically rechecking the
 // exact active session, selected annual revision and underlying source rows.
 const auditId=h.uuid(),sessionArgs=await argsOwner(req,u,h);
 await h.sql(env,`INSERT INTO audit(id,workspace_id,user_id,action,target,detail)
 SELECT ?,?,?,?,?,? WHERE ${owner} AND ${annualLatest}=? AND ${monthsSet}=? AND ${docsSet}=? AND ${annualSourcesOK}=?`,
 auditId,u.workspace_id,u.id,'close_studio.pack_download',saved.id,b.year+' · '+originals.length+' originale verificate',...sessionArgs,...s,b.year,saved.version,...s,b.year,recheck.month_raw,...s,recheck.idsJSON,recheck.document_raw,...s,b.year,recheck.sources_ok).run();
 if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND user_id=?',auditId,u.workspace_id,u.id))throw h.err(409,'Sesiunea sau sursa s-a modificat înainte de descărcare. Pachetul nu a fost eliberat.');
 return new Response(result,{headers:{'Content-Type':'application/zip','Content-Disposition':'attachment; filename="Pregatire-anuala-'+b.year+'.zip"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':'sandbox','Content-Length':String(result.length)}});
}
export async function handleCloseStudio(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method;if(p!==BASE)return null;
 await live(req,env,u,h);
 if(m==='GET'){
  const q=url.searchParams,mode=q.get('mode'),client=q.get('client'),key=mode==='month'?'period':'year',value=q.get(key);
  h.ok([...q.keys()].length===3&&['client','mode',key].every(k=>q.getAll(k).length===1)&&UUID(client)&&['month','annual','pack'].includes(mode)&&(mode==='month'?periodOk(value):yearOk(value)),'Alege firma și perioada.');
  await h.checkClient(env,u,client);const s=[u.workspace_id,client];
  return h.json(mode==='month'?await monthResult(env,h,s,value):await annualResult(env,h,s,value));
 }
 if(m!=='POST'||url.search)throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'close-studio-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,16384);h.ok(UUID(b.client),'Alege firma.');
 await h.checkClient(env,u,b.client);const s=[u.workspace_id,b.client],auth=await argsOwner(req,u,h);
 if(['seal','reopen'].includes(b.action)){
  h.ok(shape(b,['client','action','period','version','source_hash','reason','confirm'])&&periodOk(b.period)&&Number.isSafeInteger(b.version)&&b.version>=0&&b.version<20&&HASH(b.source_hash)&&clean(b.reason,250)&&b.confirm===true,'Confirmă luna, sursa și motivul.');
  const prev=await monthCurrent(env,h,s,b.period);if((prev?.version||0)!==b.version||b.action==='seal'&&prev?.state==='sealed'||b.action==='reopen'&&prev?.state!=='sealed')throw h.err(409,'Starea lunii s-a modificat.');
  let source,guard='',guardArgs=[];
  if(b.action==='seal'){
   if(b.version>=19)throw h.err(409,'Limita istoricului; păstrează ultima versiune pentru redeschidere.');
   source=await monthSource(env,h,s,b.period);if(source.hash!==b.source_hash)throw h.err(409,'Ciornele s-au modificat. Reîncarcă fotografia.');
   guard=' AND '+draftSet+'=? AND '+noInvalidDates;guardArgs=[...s,b.period,source.raw,...s];
  }else{if(prev.source_hash!==b.source_hash)throw h.err(409,'Sigiliu modificat.');source={raw:prev.snapshot,hash:prev.source_hash,summary:JSON.parse(prev.report)};}
  const id=h.uuid(),state=b.action==='seal'?'sealed':'reopened';
  try{await env.DB.batch([h.sql(env,`INSERT INTO work_month_seals(id,workspace_id,client_id,period,version,state,source_hash,snapshot,report,reason,actor)
  SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE ${owner} AND ${sealLatest}=?`+guard,id,...s,b.period,b.version+1,state,source.hash,source.raw,JSON.stringify(source.summary),clean(b.reason,250),u.id,...auth,...s,b.period,b.version,...guardArgs),audit(env,h,u,'close_studio.'+state,id)])}catch(e){if(String(e.message).includes('original_incident_open'))throw h.err(409,'Un document din această lună nu mai are originalul în stocare. Restaurează-l din Integritatea originalelor înainte de sigilare.');if(changed(e))throw h.err(409,'Starea lunii sau limita istoricului s-a modificat.');throw e;}
  if(!await h.first(env,'SELECT id FROM work_month_seals WHERE id=? AND workspace_id=? AND client_id=?',id,...s))throw h.err(409,'Sursa sau sesiunea s-a modificat înainte de salvare.');
  return h.json(await monthResult(env,h,s,b.period),201);
 }
 if(b.action==='pack'){
  h.ok(shape(b,['client','action','year','version','source_hash','confirm'])&&yearOk(b.year)&&Number.isSafeInteger(b.version)&&b.version>0&&HASH(b.source_hash)&&b.confirm===true,'Confirmă descărcarea dosarului pregătit.');
  return pack(req,env,u,h,s,b);
 }
 h.ok(['preview-annual','save-annual'].includes(b.action)&&shape(b,['client','action','year','version','state','checks','source_hash','reason','confirm'])&&yearOk(b.year)&&Number.isSafeInteger(b.version)&&b.version>=0&&b.version<=20&&['draft','prepared'].includes(b.state),'Alege anul și starea dosarului.');
 let checks;try{checks=annualChecks(b.checks)}catch(e){throw h.err(400,e.message);}
 const prev=await annualCurrent(env,h,s,b.year);if((prev?.version||0)!==b.version)throw h.err(409,'Dosarul anual s-a modificat.');
 const source=await annualSource(env,h,s,b.year,checks);
 if(b.state==='prepared'&&!source.sources_ok)throw h.err(409,'Există ciorne legate de documente cu sursa modificată sau neverificată. Corectează înainte de pregătire.');
 if(b.state==='prepared'&&!source.ready)throw h.err(409,'Pregătirea cere an calendaristic încheiat, 12 sigilii active și toate categoriile rezolvate, cu cel puțin un original revizuit.');
 if(b.action==='preview-annual')return h.json({hash:source.hash,snapshot:source.snapshot,ready:source.ready,state:b.state});
 h.ok(b.confirm===true&&HASH(b.source_hash)&&b.source_hash===source.hash&&b.version<20&&clean(b.reason,250),'Confirmă fotografia exactă și motivul.');
 const id=h.uuid();
 try{await env.DB.batch([h.sql(env,`INSERT INTO work_annual_dossiers(id,workspace_id,client_id,year,version,state,source_hash,snapshot,reason,actor)
 SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${owner} AND ${annualLatest}=? AND ${monthsSet}=? AND ${docsSet}=? AND ${annualSourcesOK}=?`,id,...s,b.year,b.version+1,b.state,source.hash,JSON.stringify(source.snapshot),clean(b.reason,250),u.id,...auth,...s,b.year,b.version,...s,b.year,source.month_raw,...s,source.idsJSON,source.document_raw,...s,b.year,source.sources_ok),audit(env,h,u,'close_studio.annual_saved',id)])}catch(e){if(changed(e))throw h.err(409,'Dosarul sau limita istoricului s-a modificat.');throw e;}
 if(!await h.first(env,'SELECT id FROM work_annual_dossiers WHERE id=? AND workspace_id=? AND client_id=?',id,...s))throw h.err(409,'Sursele sau sesiunea s-au modificat.');
 return h.json(await annualResult(env,h,s,b.year),201);
}
