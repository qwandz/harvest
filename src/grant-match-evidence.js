import {readBoundedJSON} from './request-limits.js';
import {validDueDate} from './workflow.js';
import {grantOfficialUrl,grantChecklist,GRANT_CHECKS} from './grant-reviews.js';
export const GRANT_MATCH_LIMITS=Object.freeze({criteria:40,reviews:200,source_days:1,evidence_days:30});
export const GRANT_MATCH_STATUSES=['met','not_met','unknown','not_applicable'];
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const exact=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const clean=(v,n,optional=false)=>typeof v==='string'&&v.length<=n&&!/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(v)&&(optional||v.trim())?v.trim():null;
const dayAge=(value,today)=>(Date.parse(today+'T00:00:00Z')-Date.parse(value+'T00:00:00Z'))/86400000;
export function grantDeadlineUTC(value){
 if(typeof value!=='string'||!/^20\d{2}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?Z$/.test(value))throw Error('Termen UTC exact, format AAAA-LL-ZZTHH:mm[:ss]Z.');
 const canonical=value.length===17?value.slice(0,-1)+':00Z':value;
 const n=Date.parse(canonical);
 if(!Number.isFinite(n)||new Date(n).toISOString()!==canonical.slice(0,-1)+'.000Z')throw Error('Termen UTC calendaristic nevalid.');
 return canonical;
}
function timezone(value){
 const v=clean(value,80,true);if(v===null)throw Error('Fus orar nevalid.');
 if(!v)return '';
 if(/^[+-](?:0\d|1[0-4]):[0-5]\d$/.test(v)&&(!/^[+-]14:/.test(v)||v.endsWith(':00')))return v;
 if(v==='UTC'||/^[A-Za-z_]+(?:\/[A-Za-z0-9_+-]+)+$/.test(v)){try{new Intl.DateTimeFormat('en',{timeZone:v}).format(new Date());return v}catch{}}
 throw Error('Fus orar explicit: UTC, identificator IANA sau decalaj ±HH:mm.');
}
function deadlineDay(utc,zone){
 if(!utc||!zone)return null;
 if(/^[+-]/.test(zone)){
  const minutes=(Number(zone.slice(1,3))*60+Number(zone.slice(4,6)))*(zone[0]==='-'?-1:1);
  return new Date(Date.parse(utc)+minutes*60000).toISOString().slice(0,10);
 }
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date(utc));
 const p=t=>parts.find(x=>x.type===t)?.value;return p('year')+'-'+p('month')+'-'+p('day');
}
export function normalizeGrantMatch(d,today){
 if(!exact(d,['guide_url','guide_version','full_rules_confirmed','call_status','source_checked_on','deadline_utc','deadline_timezone','criteria']))throw Error('Date nevalide.');
 const guide_url=grantOfficialUrl(d.guide_url),guide_version=clean(d.guide_version,240),deadline_timezone=timezone(d.deadline_timezone);
 if(!guide_version||typeof d.full_rules_confirmed!=='boolean'||!['open','closed','unknown'].includes(d.call_status)||!validDueDate(d.source_checked_on)||d.source_checked_on>today||!Array.isArray(d.criteria)||d.criteria.length>40)throw Error('Completează versiunea ghidului, starea și data verificării declarate.');
 const deadline_utc=d.deadline_utc===null?null:grantDeadlineUTC(d.deadline_utc);
 if(deadline_utc&&!deadline_timezone||!deadline_utc&&deadline_timezone)throw Error('Termenul UTC și fusul din sursă trebuie completate împreună.');
 const seen=new Set(),criteria=d.criteria.map(c=>{
  if(!exact(c,['category','criterion','rule_reference','status','evidence','evidence_reviewed_on','reason'])||!Object.hasOwn(GRANT_CHECKS,c.category)||!GRANT_MATCH_STATUSES.includes(c.status))throw Error('Categorie sau stare nevalidă.');
  const criterion=clean(c.criterion,500),rule_reference=clean(c.rule_reference,240),evidence=clean(c.evidence,500,true),reason=clean(c.reason,300,true);
  const reviewed=c.evidence_reviewed_on;
  if(!criterion||!rule_reference||evidence===null||reason===null||reviewed!==null&&(!validDueDate(reviewed)||reviewed>today)||reviewed&&!evidence)throw Error('Completează criteriul, referința și data dovezii dacă este cazul.');
  if(c.status!=='unknown'&&(!evidence||!reviewed)||c.status==='not_applicable'&&!reason)throw Error('Un criteriu confirmat cere dovadă și data verificării; neaplicabil cere motiv explicit și sursă.');
  const identity=c.category+'|'+criterion.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
  if(seen.has(identity))throw Error('Criteriu duplicat.');seen.add(identity);
  return {category:c.category,criterion,rule_reference,status:c.status,evidence,evidence_reviewed_on:reviewed,reason};
 });
 return {guide_url,guide_version,full_rules_confirmed:d.full_rules_confirmed,call_status:d.call_status,source_checked_on:d.source_checked_on,deadline_utc,deadline_timezone,criteria};
}
// The conclusion is conditional and based solely on manual assertions and
// local evidence references. No provider response or objective eligibility.
export function assessGrantMatch(review,match,now=new Date()){
 const today=now.toISOString().slice(0,10),reasons=[];
 let legacy;try{legacy=grantChecklist(typeof review.checklist==='string'?JSON.parse(review.checklist):review.checklist)}catch{legacy=null}
 if(review.archived_at)return {status:'not_active',reasons:['Dosar arhivat; nu se recomandă pregătirea.']};
 if(!match&&legacy&&Object.values(legacy).some(x=>x.status==='does_not_meet'))return {status:'not_met',reasons:['Există o condiție declarată neîndeplinită în fișa principală.']};
 if(!match)return {status:'review',reasons:['Nu există o potrivire documentată.']};
 let d;try{d=normalizeGrantMatch(typeof match.data==='string'?JSON.parse(match.data):match.data,today)}catch{return {status:'review',reasons:['Date salvate nevalide; verificare necesară.']}}
 if(review.revision!==match.review_revision)return {status:'review',reasons:['Fișa sursă a fost modificată sau arhivată.']};
 if(d.call_status==='closed'||d.deadline_utc&&Date.parse(d.deadline_utc)<=now.getTime())return {status:'not_active',reasons:['Apel declarat închis sau termenul UTC consemnat a trecut.']};
 if(legacy&&Object.values(legacy).some(x=>x.status==='does_not_meet')||d.criteria.some(x=>x.status==='not_met'))return {status:'not_met',reasons:['Există cel puțin o condiție declarată neîndeplinită.']};
 if(!legacy||Object.values(legacy).some(x=>x.status!=='verified'))reasons.push('Verificările din fișa principală nu sunt toate confirmate.');
 if(d.call_status!=='open')reasons.push('Starea deschisă a apelului nu a fost confirmată.');
 if(dayAge(d.source_checked_on,today)>1)reasons.push('Sursa oficială trebuie reverificată în ultimele 0–1 zile UTC.');
 if(!d.full_rules_confirmed)reasons.push('Transcrierea integrală a regulilor aplicabile nu a fost confirmată.');
 if(new Set(d.criteria.map(x=>x.category)).size!==Object.keys(GRANT_CHECKS).length)reasons.push('Nu sunt acoperite toate categoriile de condiții.');
 if(!['guide','deadline'].every(category=>d.criteria.some(x=>x.category===category&&x.status==='met')))reasons.push('Ghidul complet și termenul nu pot fi declarate neaplicabile; confirmă cel puțin un criteriu îndeplinit în fiecare categorie.');
 if(d.criteria.some(x=>!['met','not_applicable'].includes(x.status)||!x.evidence||!x.evidence_reviewed_on||dayAge(x.evidence_reviewed_on,today)>30))reasons.push('Există criterii neconfirmate sau dovezi prea vechi (peste 30 zile UTC).');
 if(!d.deadline_utc||!d.deadline_timezone)reasons.push('Termenul viitor exact și fusul din ghid nu sunt confirmate.');
 else if(review.deadline&&(!validDueDate(review.deadline)||deadlineDay(d.deadline_utc,d.deadline_timezone)!==review.deadline))reasons.push('Data termenului din fișa principală nu corespunde termenului și fusului consemnate.');
 if(!reasons.length)return {status:'recommend_prepare',reasons:['Pe baza verificărilor declarate, se poate pregăti condiționat dosarul. Reconfirmă ghidul și toate condițiile înainte de depunere; eligibilitatea nu este stabilită.']};
 return {status:'review',reasons};
}
const base='/api/grant-matches';
export async function handleGrantMatch(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const now=new Date(),today=now.toISOString().slice(0,10);
 if(p===base&&m==='GET'){
  const q=url.searchParams,client=q.get('client'),portfolio=q.get('scope')==='portfolio';h.ok([...q.keys()].length===1&&(portfolio||uuid(client)),'Alege firma sau portofoliul.');if(!portfolio)await h.checkClient(env,u,client);
  const rows=await h.all(env,"SELECT r.id AS review_id,r.client_id,c.name AS client_name,r.title,r.source_url,r.revision AS review_revision,r.archived_at AS review_archived_at,r.deadline,r.checklist,m.review_revision AS match_review_revision,m.revision AS match_revision,m.data AS match_data,m.updated_at AS match_updated_at FROM grant_reviews r JOIN clients c ON c.id=r.client_id AND c.workspace_id=r.workspace_id LEFT JOIN grant_match_evidence m ON m.review_id=r.id AND m.workspace_id=r.workspace_id AND m.client_id=r.client_id WHERE r.workspace_id=?"+(portfolio?'':' AND r.client_id=?')+" ORDER BY r.archived_at IS NOT NULL,r.updated_at DESC,r.id LIMIT 201",u.workspace_id,...(portfolio?[]:[client]));
  if(rows.length>200)throw h.err(409,'Prea multe fișe de analiză.');
  const projected=rows.map(r=>{
   let legacy;try{legacy=grantChecklist(JSON.parse(r.checklist))}catch{legacy=null}
   const review={revision:r.review_revision,archived_at:r.review_archived_at,deadline:r.deadline,checklist:legacy};
   let match=null,assessment;
   if(r.match_revision){
    let data;try{data=normalizeGrantMatch(JSON.parse(r.match_data),today)}catch{data=null}
    match={revision:r.match_revision,review_revision:r.match_review_revision,data,updated_at:r.match_updated_at};
   }
   assessment=assessGrantMatch(review,match,now);
   let review_source_url=null;try{review_source_url=grantOfficialUrl(r.source_url)}catch{}
   const common={review_source_url,review_id:r.review_id,client_id:r.client_id,client_name:r.client_name,title:r.title,review_revision:r.review_revision,review_archived_at:r.review_archived_at,legacy_verified:!!legacy&&Object.values(legacy).every(x=>x.status==='verified'),assessment};
   return portfolio?{...common,deadline_utc:match?.data?.deadline_utc??null,source_checked_on:match?.data?.source_checked_on??null,call_status:match?.data?.call_status??'unknown'}:{...common,review_deadline:r.deadline,match};
  });
  if(portfolio){const upcoming=x=>x.deadline_utc&&Date.parse(x.deadline_utc)>now.getTime()?Date.parse(x.deadline_utc):Infinity;projected.sort((a,b)=>(upcoming(a)-upcoming(b))||a.review_id.localeCompare(b.review_id));}
  return h.json({today,rows:projected});
 }
 if(p!==base||m!=='POST'||url.search)throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'grant-match-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,64000);
 h.ok(exact(b,['client','review','review_revision','revision','data','confirm'])&&b.confirm===true&&uuid(b.client)&&uuid(b.review)&&uuid(b.review_revision)&&(b.revision===''||uuid(b.revision)),'Confirmă firma, fișa și reviziile.');
 await h.checkClient(env,u,b.client);
 const r=await h.first(env,'SELECT id,revision,archived_at FROM grant_reviews WHERE id=? AND workspace_id=? AND client_id=?',b.review,u.workspace_id,b.client);
 if(!r)throw h.err(404,'Fișă inexistentă.');if(r.archived_at||r.revision!==b.review_revision)throw h.err(409,'Fișa sursă a fost modificată sau arhivată.');
 let data;try{data=normalizeGrantMatch(b.data,today)}catch(e){throw h.err(400,e.message)}
 const encoded=JSON.stringify(data);if(encoded.length>60000)throw h.err(400,'Fișa depășește limita de text.');
 const revision=h.uuid(),session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 const sourceGuard="EXISTS(SELECT 1 FROM grant_reviews r WHERE r.id=? AND r.workspace_id=? AND r.client_id=? AND r.revision=? AND r.archived_at IS NULL)",args=[b.review,u.workspace_id,b.client,b.review_revision];
 const create=b.revision==='';
 const stmt=create?h.sql(env,'INSERT INTO grant_match_evidence(review_id,workspace_id,client_id,review_revision,revision,data,created_by,changed_by) SELECT ?,?,?,?,?,?,?,? WHERE '+session+' AND '+sourceGuard,b.review,u.workspace_id,b.client,b.review_revision,revision,encoded,u.id,u.id,...sa,...args):h.sql(env,'UPDATE grant_match_evidence SET review_revision=?,revision=?,data=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE review_id=? AND workspace_id=? AND client_id=? AND revision=? AND '+session+' AND '+sourceGuard,b.review_revision,revision,encoded,u.id,b.review,u.workspace_id,b.client,b.revision,...sa,...args);
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,'grant.match_saved',b.review);
 try{await env.DB.batch([stmt,audit])}catch(e){if(/grant_match_guard|UNIQUE constraint failed: grant_match_evidence/.test(String(e.message)))throw h.err(409,'Fișa sau revizia s-a modificat. Reîncarcă lista.');throw e}
 if(!await h.first(env,'SELECT review_id FROM grant_match_evidence WHERE review_id=? AND workspace_id=? AND client_id=? AND revision=?',b.review,u.workspace_id,b.client,revision))throw h.err(409,'Sesiunea sau revizia s-a modificat. Reîncarcă lista.');
 return h.json({id:b.review,revision},create?201:200);
}
