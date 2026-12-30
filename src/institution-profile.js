import {readBoundedJSON} from './request-limits.js';
export const services=['onrc','ins','intrastat','afm','cnas','local','onpcsb','ceccar'];
export const decisions={confirmed:'Aplicabil',excluded:'Nu se aplică',review:'De verificat'};
export function splitInstitutions(rows){
 const result={confirmed:[],review:[],excluded:[]};
 for(const id of services){
  const row=rows.find(x=>x.service===id);
  result[row&&Object.hasOwn(decisions,row.state)?row.state:'review'].push(id);
 }
 return result;
}
export async function handleInstitutionProfile(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/institution-profile')return null;
 h.accountant(u);
 const write=req.method==='POST';
 if(!write&&req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const b=write?await readBoundedJSON(req,h.err,2048):Object.fromEntries(url.searchParams);
 h.ok(b&&typeof b.client==='string'&&b.client,'Alege firma.');
 const c=await h.checkClient(env,u,b.client),scope=[u.workspace_id,c.id,c.cui];
 if(!write)return h.json({items:await h.all(env,'SELECT service,state,revision,updated_at FROM institution_profiles WHERE workspace_id=? AND client_id=? AND cui=?',...scope)});
 h.ok(b.confirm===true&&b.cui===c.cui&&services.includes(b.service)&&typeof b.state==='string'&&Object.hasOwn(decisions,b.state)&&Number.isSafeInteger(b.revision)&&b.revision>=0,'Confirmă firma și decizia.');
 const [result]=await env.DB.batch([
  h.sql(env,`INSERT INTO institution_profiles(workspace_id,client_id,cui,service,revision,state,actor)
   SELECT ?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=? AND cui=?)
   AND EXISTS(SELECT 1 FROM sessions s JOIN users a ON a.id=s.user_id WHERE s.hash=? AND s.expires>? AND a.id=? AND a.workspace_id=? AND a.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members t WHERE t.user_id=a.id))
   AND coalesce((SELECT revision FROM institution_profiles WHERE workspace_id=? AND client_id=? AND cui=? AND service=?),0)=?
   ON CONFLICT(workspace_id,client_id,cui,service) DO UPDATE SET revision=excluded.revision,state=excluded.state,actor=excluded.actor,updated_at=CURRENT_TIMESTAMP`,
   ...scope,b.service,b.revision+1,b.state,u.id,...scope,await h.sha(h.tokenFrom(req)),h.now(),u.id,u.workspace_id,...scope,b.service,b.revision),
  h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'institution.scope',?,? WHERE changes()=1",h.uuid(),u.workspace_id,u.id,c.id,b.service+' '+b.state)
 ]);
 if(!result.meta.changes)throw h.err(409,'Firma, sesiunea sau decizia s-a modificat. Reîncarcă profilul.');
 return h.json({revision:b.revision+1});
}
