// Personal-data requests for one firm: what is held, a portable copy, and closing
// a portal account. Accounting originals are never deleted from here.
import {readBoundedJSON,REQUEST_LIMITS} from './request-limits.js';
export const DATA_LIMIT=5000;
const maskEmail=v=>{const [a,b]=String(v??'').split('@');return b?a.slice(0,1)+'***@'+b:null};
/** Removes identifiers from free text before it reaches a log, preview or capture. */
export const maskSensitive=text=>String(text??'')
 .replace(/\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){3,7}(?:[ ]?[A-Z0-9]{1,3})?\b/g,m=>m.slice(0,4)+' •••• '+m.replace(/\s/g,'').slice(-4))
 .replace(/(?<!\d)[1-8]\d{12}(?!\d)/g,m=>m[0]+'•••••••••'+m.slice(-3));
export async function handlePersonalData(req,env,u,h){
 const url=new URL(req.url),p=url.pathname;if(!p.startsWith('/api/personal-data'))return null;
 h.accountant(u);const w=u.workspace_id,m=req.method;
 if(p==='/api/personal-data'&&m==='GET'){
  const c=await h.checkClient(env,u,url.searchParams.get('client'));
  const n=await h.first(env,`SELECT (SELECT count(*) FROM documents WHERE client_id=c.id) AS documents,(SELECT count(*) FROM archived_documents WHERE client_id=c.id) AS archived,(SELECT count(*) FROM client_messages WHERE client_id=c.id) AS messages,
   (SELECT count(*) FROM workflow_tasks WHERE client_id=c.id) AS tasks,(SELECT cnp_count+iban_count+phone_count FROM client_confidential WHERE client_id=c.id) AS confidential,EXISTS(SELECT 1 FROM client_confidential WHERE client_id=c.id) AS confidential_file FROM clients c WHERE c.id=? AND c.workspace_id=?`,c.id,w);
  const accounts=await h.all(env,'SELECT u.id,u.name,u.username,u.email,u.created_at,x.closed_at FROM users u LEFT JOIN closed_portal_accounts x ON x.user_id=u.id WHERE u.workspace_id=? AND u.client_id=? ORDER BY u.created_at',w,c.id);
  return h.json({client_id:c.id,held:n,accounts:accounts.map(a=>({id:a.id,name:a.name,username:a.closed_at?null:a.username,email:a.closed_at?null:maskEmail(a.email),created_at:a.created_at,closed_at:a.closed_at}))});
 }
 if(m!=='POST')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'personal-data-'+u.id);const b=await readBoundedJSON(req,h.err,REQUEST_LIMITS.auth);h.ok(b.confirm===true,'Confirmă operațiunea.');
 const c=await h.checkClient(env,u,b.client_id);
 if(p==='/api/personal-data/export'){
  const rows=(q,...a)=>h.all(env,q+' LIMIT '+(DATA_LIMIT+1),...a),sets={
   firma:await rows('SELECT name,cui,email,created_at FROM clients WHERE id=?',c.id),
   conturi_portal:await rows('SELECT name,username,email,created_at FROM users WHERE workspace_id=? AND client_id=?',w,c.id),
   documente:await rows('SELECT id,name,kind,status,intake_period,sha256,created_at,data FROM documents WHERE client_id=? AND workspace_id=? ORDER BY created_at',c.id,w),
   documente_arhivate:await rows('SELECT id,name,kind,status,intake_period,sha256,created_at FROM archived_documents WHERE client_id=? AND workspace_id=? ORDER BY created_at',c.id,w),
   mesaje:await rows("SELECT m.body,m.created_at,CASE WHEN m.author_role='accountant' THEN 'cabinet' ELSE 'client' END AS autor FROM client_messages m WHERE m.client_id=? AND m.workspace_id=? ORDER BY m.created_at",c.id,w),
   solicitari:await rows('SELECT title,period,kind,status,due_date,created_at FROM workflow_tasks WHERE client_id=? AND workspace_id=? AND kind IS NOT NULL ORDER BY created_at',c.id,w)
  };
  const partial=Object.entries(sets).filter(([,x])=>x.length>DATA_LIMIT).map(([k])=>k);for(const k of partial)sets[k].length=DATA_LIMIT;
  for(const d of sets.documente)try{d.data=JSON.parse(d.data)}catch{d.data=null}
  await env.DB.batch([h.audit(env,u,'personal_data.exported',c.id)]);
  return h.json({generat_la:new Date().toISOString(),incomplet:partial,nota:'Originalele se descarcă din arhiva lunară. Notele interne, fișa confidențială și datele altor persoane nu sunt incluse; cabinetul le analizează separat.',...sets});
 }
 if(p==='/api/personal-data/erase-confidential'){
  const kept=await h.first(env,'SELECT source_id FROM client_confidential WHERE workspace_id=? AND client_id=?',w,c.id);if(!kept)throw h.err(404,'Firma nu are o fișă confidențială.');
  await env.DB.batch([
   h.sql(env,'DELETE FROM client_confidential WHERE workspace_id=? AND client_id=?',w,c.id),
   // The imported file goes with the last firm that used it: it also holds the other firms' lines.
   h.sql(env,'DELETE FROM client_source_bundles WHERE workspace_id=? AND id=? AND NOT EXISTS(SELECT 1 FROM client_confidential x WHERE x.workspace_id=client_source_bundles.workspace_id AND x.source_id=client_source_bundles.id)',w,kept.source_id??''),
   h.audit(env,u,'personal_data.confidential_erased',c.id)
  ]);
  const left=kept.source_id&&await h.first(env,'SELECT (SELECT count(*) FROM client_confidential WHERE workspace_id=?1 AND source_id=?2) n FROM client_source_bundles WHERE workspace_id=?1 AND id=?2',w,kept.source_id);
  return h.json({ok:true,source_shared_with:left?left.n:0});
 }
 if(p==='/api/personal-data/close-account'){
  const person=await h.first(env,"SELECT id FROM users WHERE id=? AND workspace_id=? AND client_id=? AND role='client' AND id NOT IN (SELECT user_id FROM closed_portal_accounts)",String(b.user_id??''),w,c.id);
  if(!person)throw h.err(404,'Contul nu există sau este deja închis.');
  const tag='inchis-'+h.uuid(),dead=await h.pwhash(h.rand());
  await env.DB.batch([
   h.sql(env,'INSERT INTO closed_portal_accounts(user_id,workspace_id,client_id,closed_by) VALUES(?,?,?,?)',person.id,w,c.id,u.id),
   h.sql(env,"UPDATE users SET name='Cont închis',email=?,username=?,password_hash=?,mfa_revision=?,mfa_encrypted=NULL,mfa_last_step=-1 WHERE id=? AND workspace_id=?",tag+'@example.invalid',tag.slice(0,32),dead,h.uuid(),person.id,w),
   h.sql(env,'DELETE FROM sessions WHERE user_id=?',person.id),h.sql(env,'DELETE FROM mfa_recovery WHERE user_id=?',person.id),
   h.audit(env,u,'personal_data.account_closed',person.id)
  ]);
  return h.json({ok:true});
 }
 throw h.err(404,'Rută indisponibilă.');
}
