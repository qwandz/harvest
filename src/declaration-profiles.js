import {planState,portfolioSQL,commitPlan} from './portfolio-plan.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {DECLARATION_FORMS,validReportPeriod} from './declaration-forms.js';
import {readBoundedJSON} from './request-limits.js';
export const APPLICABILITY=Object.freeze({required:'Aplicabilă confirmat',not_required:'Neaplicabilă confirmat',undetermined:'De verificat'});
export const CADENCES=Object.freeze({monthly:'Lunară',quarterly:'Trimestrială',semiannual:'Semestrială',annual:'Anuală',ad_hoc:'Perioadă aleasă manual'});
const text=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const exact=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).length===keys.length&&keys.every(k=>Object.hasOwn(b,k));
export function declarationSource(x){
 const s=text(x,2048);if(!s)throw Error('Introdu sursa oficială verificată.');let u;try{u=new URL(s)}catch{throw Error('Link oficial nevalid.')}
 if(u.protocol!=='https:'||u.username||u.password||u.port||!['anaf.ro','legislatie.just.ro','mfinante.gov.ro','monitoruloficial.ro'].some(d=>u.hostname===d||u.hostname.endsWith('.'+d))||[...u.searchParams.keys()].some(k=>/token|secret|pass|key|auth|session/i.test(k)))throw Error('Folosește un link HTTPS public oficial, fără credențiale.');return u.href;
}
export function cadencePeriod(cadence,period){return !!(validReportPeriod(period)&&({monthly:/^20\d{2}-(0[1-9]|1[0-2])$/,quarterly:/^20\d{2}-T[1-4]$/,semiannual:/^20\d{2}-S[12]$/,annual:/^20\d{2}$/,ad_hoc:/./})[cadence]?.test(period));}
function checkedData(b,h){const note=text(b.note,240);h.ok(note&&Object.hasOwn(APPLICABILITY,b.applicability)&&Object.hasOwn(CADENCES,b.cadence),'Confirmă aplicabilitatea, periodicitatea și explicația.');let source;try{source=declarationSource(b.source_url)}catch(e){throw h.err(400,e.message)}return {note,source};}
export async function handleDeclarationProfiles(req,env,u,h){
 const url=new URL(req.url),base='/api/declaration-profiles',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;h.accountant(u);
 if(p===base+'/portfolio'&&m==='GET'){
  const q=Object.fromEntries(url.searchParams),offset=Number(q.offset||0);
  h.ok(/^[A-Z0-9-]{1,20}$/.test(q.code||'')&&validReportPeriod(q.report_period)&&validPeriod(q.work_month)&&validDueDate(q.due_date)&&Number.isSafeInteger(offset)&&offset>=0,'Verifică formularul, perioada raportată, luna de lucru și termenul.');
  const rows=await h.all(env,portfolioSQL,q.report_period,u.workspace_id,q.code,offset);
  return h.json({items:rows.slice(0,50).map(r=>({...r,plan:planState(r,q.work_month,q.due_date,cadencePeriod(r.cadence,q.report_period))})),next:rows.length>50?offset+50:null});
 }
 if(p===base+'/portfolio'&&m==='POST'){
  await h.limit(req,env,'declaration-profiles-'+u.workspace_id);
  const b=await readBoundedJSON(req,h.err,24000);
  h.ok(b?.confirm===true&&typeof b.code==='string'&&/^[A-Z0-9-]{1,20}$/.test(b.code)&&validReportPeriod(b.report_period)&&validPeriod(b.work_month)&&validDueDate(b.due_date)&&text(b.note,240)&&
   Array.isArray(b.items)&&b.items.length&&b.items.length<=50&&b.items.every(x=>uuid(x?.profile)&&uuid(x.revision)&&typeof x.cui==='string'&&typeof x.client==='string')&&new Set(b.items.map(x=>x.profile)).size===b.items.length,'Confirmă firmele, formularul și perioada.');
  const allowed=Object.keys(CADENCES).filter(k=>cadencePeriod(k,b.report_period));
  return h.json(await commitPlan(req,env,u,h,b,allowed));
 }
 if(p===base&&m==='GET'){const client=url.searchParams.get('client');h.ok(client&&[...url.searchParams].length===1,'Alege firma.');await h.checkClient(env,u,client);
 return h.json({profiles:await h.all(env,'SELECT p.id,p.form_code,p.title,p.variant,p.applicability,p.cadence,p.source_url,p.note,p.revision,p.created_at,p.updated_at,p.archived_at,(SELECT count(*) FROM declaration_profile_generated g WHERE g.profile_id=p.id) generated_count FROM declaration_profiles p WHERE p.workspace_id=? AND p.client_id=? ORDER BY archived_at IS NOT NULL,form_code,variant LIMIT 30',u.workspace_id,client),today:accountingDay()});}
 const action=p.slice(base.length+1);if(url.search||m!=='POST'||!['create','update','archive','preview','generate'].includes(action))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'declaration-profiles-'+u.workspace_id);const b=await readBoundedJSON(req,h.err,8192);h.ok(typeof b?.client==='string'&&b.client.length<=100,'Alege firma.');await h.checkClient(env,u,b.client);
 const id=h.uuid(),session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 const audit=(event,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,target);
 let stmts,verify,profile;
 if(action!=='create'){h.ok(uuid(b.profile)&&uuid(b.revision),'Reîncarcă profilul.');profile=await h.first(env,'SELECT * FROM declaration_profiles WHERE id=? AND workspace_id=? AND client_id=?',b.profile,u.workspace_id,b.client);if(!profile)throw h.err(404,'Profil inexistent.');if(profile.revision!==b.revision||profile.archived_at)throw h.err(409,'Profil modificat sau arhivat.');}
 if(action==='preview'||action==='generate'){
  h.ok(exact(b,action==='generate'?['client','profile','revision','report_period','work_month','due_date','note','confirm']:['client','profile','revision','report_period','work_month','due_date','note'])&&profile.applicability==='required'&&cadencePeriod(profile.cadence,b.report_period)&&validPeriod(b.work_month)&&validDueDate(b.due_date)&&text(b.note,240),'Alege perioada exactă conform profilului, luna de lucru, termenul verificat și explicația. Profilul trebuie confirmat aplicabil.');
  if(action==='generate')h.ok(b.confirm===true,'Confirmă datele previzualizate.');
  const find=()=>h.first(env,'SELECT id,work_month,due_date,state FROM declaration_work WHERE workspace_id=? AND client_id=? AND form_code=? AND report_period=? AND variant=?',u.workspace_id,b.client,profile.form_code,b.report_period,profile.variant);
  const existing=await find(),draft={form_code:profile.form_code,title:profile.title,variant:profile.variant,report_period:b.report_period,work_month:b.work_month,due_date:b.due_date,note:b.note.trim(),source_url:profile.source_url};
  if(action==='preview')return h.json({draft,existing:existing||null,profile_revision:profile.revision});
  if(existing)return h.json({id:existing.id,created:false,existing},200);
  const profileGuard="EXISTS(SELECT 1 FROM declaration_profiles p WHERE p.id=? AND p.workspace_id=? AND p.client_id=? AND p.revision=? AND p.applicability='required' AND p.archived_at IS NULL)";
  const stmt=h.sql(env,"INSERT INTO declaration_work(id,workspace_id,client_id,form_code,title,report_period,variant,work_month,due_date,state,note,revision,created_by) SELECT ?,?,?,?,?,?,?,?,?,'planned',?,?,? WHERE "+session+' AND '+profileGuard,id,u.workspace_id,b.client,profile.form_code,profile.title,b.report_period,profile.variant,b.work_month,b.due_date,b.note.trim(),id,u.id,...sa,profile.id,u.workspace_id,b.client,profile.revision);
  stmts=[stmt,audit('declaration.created',id),h.sql(env,'INSERT INTO declaration_profile_generated(record_id,profile_id,profile_revision) SELECT id,?,? FROM declaration_work WHERE id=? AND revision=?',profile.id,profile.revision,id,id)];
  try{await env.DB.batch(stmts)}catch(e){if(/UNIQUE constraint failed: declaration_work/.test(e.message)){const r=await find();if(r)return h.json({id:r.id,created:false,existing:r},200)}if(/declaration_guard|declaration_profile_guard/.test(e.message))throw h.err(409,'Limită sau date modificate; reîncarcă profilul.');throw e}
  if(!await h.first(env,'SELECT record_id FROM declaration_profile_generated WHERE record_id=? AND profile_id=?',id,profile.id))throw h.err(409,'Sesiunea sau profilul s-a modificat.');return h.json({id,created:true},201);
 }
 h.ok(b.confirm===true,'Confirmă modificarea profilului.');
 if(action==='create'){
  const code=typeof b.form_code==='string'?b.form_code.trim().toUpperCase():'',title=DECLARATION_FORMS.find(f=>f[0]===code)?.[1]||text(b.title,140),variant=text(b.variant,40);h.ok(exact(b,['client','form_code','title','variant','applicability','cadence','source_url','note','confirm'])&&/^[A-Z0-9-]{1,20}$/.test(code)&&title&&variant,'Alege codul, titlul și varianta.');
  const {source,note}=checkedData(b,h);stmts=[h.sql(env,'INSERT INTO declaration_profiles(id,workspace_id,client_id,form_code,title,variant,applicability,cadence,source_url,note,revision,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE '+session,id,u.workspace_id,b.client,code,title,variant.toLocaleLowerCase('ro'),b.applicability,b.cadence,source,note,id,u.id,...sa),audit('declaration.profile_created',id)];verify=id;
 }else if(action==='update'){
  h.ok(exact(b,['client','profile','revision','applicability','cadence','source_url','note','confirm']),'Date incomplete.');const {source,note}=checkedData(b,h);
  stmts=[h.sql(env,'UPDATE declaration_profiles SET applicability=?,cadence=?,source_url=?,note=?,revision=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND client_id=? AND revision=? AND archived_at IS NULL AND '+session,b.applicability,b.cadence,source,note,id,profile.id,u.workspace_id,b.client,profile.revision,...sa),audit('declaration.profile_updated',profile.id)];verify=profile.id;
 }else{
  h.ok(exact(b,['client','profile','revision','confirm']),'Confirmă arhivarea.');stmts=[h.sql(env,'UPDATE declaration_profiles SET archived_at=CURRENT_TIMESTAMP,revision=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND client_id=? AND revision=? AND archived_at IS NULL AND '+session,id,profile.id,u.workspace_id,b.client,profile.revision,...sa),audit('declaration.profile_archived',profile.id)];verify=profile.id;
 }
 try{await env.DB.batch(stmts)}catch(e){if(/declaration_profile_guard|UNIQUE constraint failed: declaration_profiles/.test(e.message))throw h.err(409,'Profil duplicat sau limită atinsă.');throw e}
 if(!await h.first(env,'SELECT id FROM declaration_profiles WHERE id=? AND workspace_id=? AND revision=?',verify,u.workspace_id,id))throw h.err(409,'Sesiunea sau profilul s-a modificat.');return h.json({id:verify},201);
}

