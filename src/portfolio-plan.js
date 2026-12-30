export function planState(r,workMonth,due,fits){
 if(r.record_id)return r.work_month!==workMonth||r.due_date!==due||r.profile_revision&&r.profile_revision!==r.revision?'changed':'existing';
 return r.applicability==='required'&&fits?'new':'review';
}
export const portfolioSQL=`SELECT p.client_id,p.id AS profile,p.form_code,p.variant,p.cadence,p.source_url,p.revision,p.applicability,c.name,c.cui,
 r.id AS record_id,r.due_date,r.work_month,r.state,g.profile_revision
 FROM declaration_profiles p JOIN clients c ON c.id=p.client_id AND c.workspace_id=p.workspace_id
 LEFT JOIN declaration_work r ON r.workspace_id=p.workspace_id AND r.client_id=p.client_id AND r.form_code=p.form_code AND r.variant=p.variant AND r.report_period=?
 LEFT JOIN declaration_profile_generated g ON g.record_id=r.id AND g.profile_id=p.id
 WHERE p.workspace_id=? AND p.form_code=? AND p.archived_at IS NULL
 AND (p.applicability<>'not_required' OR r.id IS NOT NULL)
 ORDER BY c.name,c.id,p.variant,p.id LIMIT 51 OFFSET ?`;

// One transaction per page. Only records generated with fresh IDs in this
// transaction can acquire lineage and a creation event.
export async function commitPlan(req,env,u,h,b,allowed){
 const items=b.items.map(({profile,revision,cui,client})=>({profile,revision,cui,client,id:h.uuid(),audit:h.uuid()}));
 const raw=JSON.stringify(items);
 const session=await h.sha(h.tokenFrom(req));
 const inserted=`FROM json_each(?) j JOIN declaration_work r ON r.id=j.value->>'id' AND r.id=r.revision AND r.workspace_id=?`;
 try{
  const result=await env.DB.batch([
   h.sql(env,`INSERT INTO declaration_work(id,workspace_id,client_id,form_code,title,report_period,variant,work_month,due_date,state,note,revision,created_by)
    SELECT j.value->>'id',p.workspace_id,p.client_id,p.form_code,p.title,?,p.variant,?,?,'planned',?,j.value->>'id',?
    FROM json_each(?) j JOIN declaration_profiles p ON p.id=j.value->>'profile' AND p.revision=j.value->>'revision'
    JOIN clients c ON p.client_id=c.id AND p.workspace_id=c.workspace_id AND c.cui=j.value->>'cui' AND c.id=j.value->>'client'
    WHERE p.workspace_id=? AND p.form_code=? AND p.applicability='required' AND p.archived_at IS NULL
    AND p.cadence IN(SELECT value FROM json_each(?))
    AND EXISTS(SELECT 1 FROM sessions s JOIN users a ON a.id=s.user_id WHERE s.hash=? AND a.id=? AND s.expires>? AND a.workspace_id=p.workspace_id AND a.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members t WHERE t.user_id=a.id))
    AND NOT EXISTS(SELECT 1 FROM declaration_work d WHERE d.workspace_id=p.workspace_id AND d.client_id=p.client_id AND d.form_code=p.form_code AND d.variant=p.variant AND d.report_period=?)`,
    b.report_period,b.work_month,b.due_date,b.note.trim(),u.id,raw,u.workspace_id,b.code,JSON.stringify(allowed),session,u.id,h.now(),b.report_period),
   h.sql(env,`INSERT INTO declaration_profile_generated(record_id,profile_id,profile_revision)
    SELECT r.id,j.value->>'profile',j.value->>'revision' ${inserted}`,raw,u.workspace_id),
   h.sql(env,`INSERT INTO audit(id,workspace_id,user_id,action,target,detail)
    SELECT j.value->>'audit',r.workspace_id,?,'declaration.created',r.id,'' ${inserted}`,u.id,raw,u.workspace_id),
   h.sql(env,`SELECT j.value->>'profile' AS profile ${inserted}`,raw,u.workspace_id)
  ]);
  return {created:result[3].results.map(x=>x.profile)};
 }catch(e){
  if(/declaration_guard|declaration_profile_guard|UNIQUE constraint/.test(e.message))throw h.err(409,'Lot nesalvat. Verifică limitele lunii și profilurile selectate.');
  throw e;
 }
}
