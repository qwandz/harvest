import {readBoundedJSON} from './request-limits.js';
import {validDueDate} from './workflow.js';
import {GRANT_CATEGORIES} from './intelligence-catalog.js';

// Evidence only. This is a review aid, not an eligibility decision or an application.
export const GRANT_CHECKS=Object.freeze({
 guide:'Ghidul și condițiile complete ale apelului (versiunea curentă)',
 legal:'Forma juridică și tipul solicitantului',
 region:'Regiunea și locația investiției',
 activity:'Activitatea, codul CAEN și sectorul eligibil',
 sme:'Dimensiunea întreprinderii și condițiile financiare',
 aid:'Ajutorul de stat / de minimis și cumulul',
 expenses:'Cheltuielile eligibile, contribuția proprie și bugetul',
 documents:'Documentele, partenerii și condițiile de depunere',
 deadline:'Termenul, ora, fusul orar și portalul de depunere',
 other:'Alte condiții obligatorii din ghid și clarificări'
});
export const GRANT_CHECK_STATUS={unknown:'De verificat',verified:'Verificat manual',does_not_meet:'Nu îndeplinește / problemă identificată'};
export const GRANT_FEEDBACK_CATEGORIES=Object.freeze(Object.fromEntries(GRANT_CATEGORIES.filter(c=>c.id!=='all').map(c=>[c.id,c.title])));
const allowedDomain=host=>['europa.eu','oportunitati-ue.gov.ro','resurse.mysmis2021.gov.ro','mysmis2021.gov.ro','afir.ro','afm.ro','minimis.imm.gov.ro','economie.gov.ro','mfe.gov.ro','mipe.gov.ro','adrcentru.ro','adrnordest.ro','adrnordvest.ro','adrse.ro','adrmuntenia.ro','adrsv.ro','adrvest.ro','adrbi.ro','regionordvest.ro','regiocentru.ro'].some(d=>host===d||host.endsWith('.'+d));
const text=(x,n)=>typeof x==='string'&&x.trim()&&x.trim().length<=n&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(x)?x.trim():null;
export function grantOfficialUrl(value){
 const raw=text(value,2048);if(!raw)throw Error('Introdu linkul public oficial al apelului.');
 let u;try{u=new URL(raw)}catch{throw Error('Link oficial nevalid.')}
 if(u.protocol!=='https:'||u.username||u.password||u.port||u.href.length>2048||!allowedDomain(u.hostname)||[...u.searchParams.keys()].some(k=>/token|password|secret|session|credential|api[_-]?key/i.test(k)))throw Error('Folosește un link HTTPS al unui portal oficial de finanțare din România sau UE.');
 // URLs are displayed, never fetched using workspace data.
 return u.href;
}
export function grantChecklist(input){
 if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==Object.keys(GRANT_CHECKS).length)throw Error('Completează toate punctele de verificare.');
 const result={};for(const k of Object.keys(GRANT_CHECKS)){
  const value=input[k];if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).some(x=>!['status','evidence'].includes(x))||!Object.hasOwn(GRANT_CHECK_STATUS,value.status))throw Error('Stare de verificare nevalidă.');
  const evidence=value.evidence===''||value.evidence==null?'':text(value.evidence,500);
  if(evidence===null||value.status!=='unknown'&&!evidence)throw Error('Adaugă referința sau motivul pentru fiecare punct verificat.');
  result[k]={status:value.status,evidence};
 }
 return result;
}
const initial=()=>Object.fromEntries(Object.keys(GRANT_CHECKS).map(k=>[k,{status:'unknown',evidence:''}]));
const exact=(b,keys)=>Object.keys(b).length===keys.length&&keys.every(k=>Object.hasOwn(b,k));
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
function rowView(row){
 let checklist;try{checklist=grantChecklist(JSON.parse(row.checklist))}catch{checklist=null}
 return {...row,checklist};
}
export async function handleGrantReviews(req,env,u,h){
 const url=new URL(req.url),base='/api/grant-reviews',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;
 h.accountant(u);
 if(p===base&&m==='GET'&&!url.search){
  const rows=await h.all(env,'SELECT r.id,r.client_id,c.name AS client_name,r.title,r.source_url,r.deadline,r.checklist,r.revision,r.created_at,r.updated_at,r.archived_at FROM grant_reviews r JOIN clients c ON c.id=r.client_id AND c.workspace_id=r.workspace_id WHERE r.workspace_id=? ORDER BY r.archived_at IS NOT NULL,r.updated_at DESC,r.id LIMIT 201',u.workspace_id);
  if(rows.length>200)throw h.err(409,'Prea multe fișe de analiză.');
  const preferences=await h.all(env,'SELECT category,preference FROM grant_discovery_preferences WHERE workspace_id=?',u.workspace_id);
  return h.json({reviews:rows.map(rowView),feedback:Object.fromEntries(preferences.filter(r=>Object.hasOwn(GRANT_FEEDBACK_CATEGORIES,r.category)&&r.preference!=='neutral').map(r=>[r.category,r.preference]))});
 }
 if(url.search||m!=='POST'||!['create','review','archive','feedback'].some(x=>p===base+'/'+x))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'grant-review-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,16_384),action=p.slice(base.length+1),id=h.uuid();
 h.ok(b.confirm===true,'Confirmă operațiunea.');
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 const audit=(event,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,target);
 let stmt,event,target=id,verify;
 if(action==='feedback'){
  h.ok(exact(b,['category','preference','confirm'])&&Object.hasOwn(GRANT_FEEDBACK_CATEGORIES,b.category)&&['helpful','not_relevant','neutral'].includes(b.preference),'Alege categoria și preferința.');
  stmt=h.sql(env,'INSERT INTO grant_discovery_preferences(workspace_id,category,preference,revision) SELECT ?,?,?,? WHERE '+session+' ON CONFLICT(workspace_id,category) DO UPDATE SET preference=excluded.preference,revision=excluded.revision,updated_at=CURRENT_TIMESTAMP',u.workspace_id,b.category,b.preference,id,...sa);
  target=b.category;event='grant.feedback_saved';verify=['SELECT revision FROM grant_discovery_preferences WHERE workspace_id=? AND category=? AND revision=?',u.workspace_id,b.category,id];
 }else{
  h.ok(typeof b.client==='string'&&b.client.length<=100,'Alege firma.');await h.checkClient(env,u,b.client);
  if(action==='create'){
   const title=text(b.title,240);h.ok(exact(b,['client','title','source_url','deadline','confirm'])&&title,'Introdu titlul și linkul oficial.');
   let source;try{source=grantOfficialUrl(b.source_url)}catch(e){throw h.err(400,e.message)}
   const deadline=b.deadline===''?null:b.deadline;h.ok(deadline===null||validDueDate(deadline),'Data trebuie confirmată în ghid.');
   stmt=h.sql(env,'INSERT INTO grant_reviews(id,workspace_id,client_id,title,source_url,deadline,checklist,revision,created_by) SELECT ?,?,?,?,?,?,?,?,? WHERE '+session,id,u.workspace_id,b.client,title,source,deadline,JSON.stringify(initial()),id,u.id,...sa);
   event='grant.review_created';verify=['SELECT id FROM grant_reviews WHERE id=? AND workspace_id=?',id,u.workspace_id];
  }else{
   h.ok(uuid(b.review)&&uuid(b.revision),'Reîncarcă fișa.');
   const row=await h.first(env,'SELECT id,revision,archived_at FROM grant_reviews WHERE id=? AND workspace_id=? AND client_id=?',b.review,u.workspace_id,b.client);
   if(!row)throw h.err(404,'Fișă inexistentă.');if(row.archived_at||row.revision!==b.revision)throw h.err(409,'Fișa a fost modificată sau arhivată.');
   const guard='id=? AND workspace_id=? AND client_id=? AND revision=? AND archived_at IS NULL AND '+session,args=[row.id,u.workspace_id,b.client,b.revision,...sa];
   if(action==='review'){
    h.ok(exact(b,['client','review','revision','deadline','checklist','confirm']),'Confirmă verificarea.');
    const deadline=b.deadline===''?null:b.deadline;h.ok(deadline===null||validDueDate(deadline),'Data trebuie confirmată în ghid.');
    let checklist;try{checklist=grantChecklist(b.checklist)}catch(e){throw h.err(400,e.message)}
    stmt=h.sql(env,'UPDATE grant_reviews SET checklist=?,deadline=?,revision=?,updated_at=CURRENT_TIMESTAMP WHERE '+guard,JSON.stringify(checklist),deadline,id,...args);event='grant.review_updated';
   }else{
    h.ok(exact(b,['client','review','revision','confirm']),'Confirmă arhivarea.');
    stmt=h.sql(env,'UPDATE grant_reviews SET archived_at=CURRENT_TIMESTAMP,revision=?,updated_at=CURRENT_TIMESTAMP WHERE '+guard,id,...args);event='grant.review_archived';
   }
   target=row.id;verify=['SELECT id FROM grant_reviews WHERE id=? AND revision=? AND workspace_id=?',row.id,id,u.workspace_id];
  }
 }
 try{await env.DB.batch([stmt,audit(event,target)])}catch(e){if(/grant_review_guard|UNIQUE constraint failed: grant_reviews/.test(e.message))throw h.err(409,'Fișă duplicată sau limită atinsă. Reîncarcă lista.');throw e}
 if(!await h.first(env,...verify))throw h.err(409,'Sesiunea sau fișa s-a modificat. Reîncarcă lista.');
 return h.json({id:target},201);
}
