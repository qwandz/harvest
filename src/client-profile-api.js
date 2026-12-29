import {LEGAL_FORMS,PROFILE_LIMIT,validateProfile} from './client-profiles.js';
import {isPilot} from './plans.js';
import {readBoundedJSON} from './request-limits.js';
const cols='legal_form,activity,caen,registration,vat_id,phone,address';
const fields=cols.split(',');
const ownerCondition="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
export async function handleClientProfiles(req,env,u,h){
 const path=new URL(req.url).pathname;
 if(!['/api/client-profiles','/api/client-profiles/import','/api/client-profiles/edit'].includes(path))return null;
 h.accountant(u);
 if(path==='/api/client-profiles'&&req.method==='GET'){
  return h.json({profiles:await h.all(env,'SELECT p.client_id,p.legal_form,p.activity,p.caen,p.registration,p.vat_id,p.phone,p.address,p.source,p.revision,p.updated_at FROM client_profiles p JOIN clients c ON c.id=p.client_id AND c.workspace_id=p.workspace_id WHERE p.workspace_id=? ORDER BY c.name',u.workspace_id)});
 }
 if(req.method!=='POST'||path==='/api/client-profiles')return h.json({error:'Metodă neacceptată.'},405);
 await h.limit(req,env,'client-profile-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,128000);
 const session=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 const valid=(v)=>{try{return validateProfile(v,isPilot(u))}catch(e){throw h.err(400,e.message)}};
 const safeIdentity=r=>r&&typeof r==='object'&&!Array.isArray(r)&&typeof r.cui==='string'&&/^\d{2,10}$/.test(r.cui)&&typeof r.name==='string'&&r.name.length<=240&&r.name.trim()===r.name&&r.name.length>0;
 if(path.endsWith('/import')){
  h.ok(Object.keys(b).every(k=>['confirm','rows'].includes(k))&&b.confirm===true&&Array.isArray(b.rows)&&b.rows.length>0&&b.rows.length<=PROFILE_LIMIT,'Confirmă 1–100 de profiluri.');
  h.ok(b.rows.every(r=>safeIdentity(r)&&Object.keys(r).every(k=>['name','cui','profile'].includes(k)))&&new Set(b.rows.map(r=>r.cui)).size===b.rows.length,'Denumiri și CUI unice obligatorii.');
  const rows=b.rows.map(r=>({name:r.name,cui:r.cui,revision:h.uuid(),...valid(r.profile)})),payload=JSON.stringify(rows);
  // All-or-nothing matching of existing portfolio and no overwrite. A row is
  // written only if every other row can be safely attached to the exact name/CUI.
  const source="json_each(?) j JOIN clients c ON c.workspace_id=? AND c.cui=json_extract(j.value,'$.cui') AND c.name=json_extract(j.value,'$.name')";
  const select=fields.map(k=>"json_extract(j.value,'$."+k+"')").join(',');
  const q="INSERT INTO client_profiles(workspace_id,client_id,"+cols+",source,revision) SELECT c.workspace_id,c.id,"+select+",'import',json_extract(j.value,'$.revision') FROM "+source+" WHERE "+ownerCondition+" AND (SELECT count(*) FROM "+source+" LEFT JOIN client_profiles p ON p.workspace_id=c.workspace_id AND p.client_id=c.id WHERE p.client_id IS NULL)=?";
  const count="SELECT count(*) n FROM client_profiles p JOIN clients c ON c.id=p.client_id AND c.workspace_id=p.workspace_id JOIN json_each(?) j ON p.revision=json_extract(j.value,'$.revision') WHERE p.workspace_id=?";
  try{await env.DB.batch([h.sql(env,q,payload,u.workspace_id,...session,payload,u.workspace_id,rows.length),h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'client_profiles.imported',NULL,? WHERE ("+count.replace('SELECT count(*) n','SELECT count(*)')+")=?",h.uuid(),u.workspace_id,u.id,String(rows.length),payload,u.workspace_id,rows.length)])}catch(e){if(/unique|constraint/i.test(String(e.message)))throw h.err(409,'Lista s-a modificat; verifică din nou profilurile.');throw e}
  if((await h.first(env,count,payload,u.workspace_id))?.n!==rows.length)throw h.err(409,'Niciun profil importat. Verifică denumirile exacte, CUI și profilurile deja existente.');
  return h.json({imported:rows.length},201);
 }
 h.ok(Object.keys(b).every(k=>['client_id','revision','profile','confirm'].includes(k))&&typeof b.client_id==='string'&&b.client_id.length<=100&&(b.revision===null||typeof b.revision==='string'&&b.revision.length<=100)&&b.confirm===true,'Confirmă profilul și revizia.');
 const p=valid(b.profile),client=await h.first(env,'SELECT id FROM clients WHERE workspace_id=? AND id=?',u.workspace_id,b.client_id);
 if(!client)throw h.err(404,'Firmă inexistentă.');
 const revision=h.uuid();
 const args=fields.map(k=>p[k]);
 const edit=b.revision===null?h.sql(env,"INSERT INTO client_profiles(workspace_id,client_id,"+cols+",source,revision) SELECT ?,?,"+fields.map(()=>'?').join(',')+",'manual',? WHERE "+ownerCondition+" AND NOT EXISTS(SELECT 1 FROM client_profiles WHERE workspace_id=? AND client_id=?)",u.workspace_id,client.id,...args,revision,...session,u.workspace_id,client.id):h.sql(env,"UPDATE client_profiles SET "+fields.map(k=>k+'=?').join(',')+",source='manual',revision=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND revision=? AND "+ownerCondition,...args,revision,u.workspace_id,client.id,b.revision,...session);
 try{await env.DB.batch([edit,h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'client_profile.saved',?,'' WHERE EXISTS(SELECT 1 FROM client_profiles WHERE workspace_id=? AND client_id=? AND revision=?)",h.uuid(),u.workspace_id,u.id,client.id,u.workspace_id,client.id,revision)])}catch(e){if(/unique|constraint/i.test(String(e.message)))throw h.err(409,'Profilul a fost modificat. Reîncarcă pagina.');throw e}
 if(!await h.first(env,'SELECT 1 ok FROM client_profiles WHERE workspace_id=? AND client_id=? AND revision=?',u.workspace_id,client.id,revision))throw h.err(409,'Profilul a fost modificat. Reîncarcă pagina.');
 return h.json({ok:true,revision});
}
