/** Area as fractions of the photo; anything else is refused. */
export function correctionArea(x){
 if(x===undefined||x===null)return null;
 const keys=['x','y','width','height'];
 if(typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==4||!keys.every(k=>Number.isFinite(x[k])&&x[k]>=0&&x[k]<=1)||x.width<.02||x.height<.02||x.x+x.width>1.001||x.y+x.height>1.001)throw Error('Zona marcată nu este validă.');
 return Object.fromEntries(keys.map(k=>[k,Math.round(x[k]*1000)/1000]));
}
/** A refused document that already has a newer original no longer blocks the month. */
export const replacedSQL=d=>`(${d}.status='rejected' AND EXISTS(SELECT 1 FROM document_corrections fix JOIN documents newer ON newer.id=fix.replacement_id AND newer.workspace_id=${d}.workspace_id AND newer.client_id=${d}.client_id WHERE fix.document_id=${d}.id))`;
export async function correctionOf(env,h,d){
 const [own,older]=await Promise.all([
  h.first(env,'SELECT c.area,n.id,n.name FROM document_corrections c LEFT JOIN documents n ON n.id=c.replacement_id AND n.workspace_id=c.workspace_id AND n.client_id=c.client_id WHERE c.document_id=? AND c.workspace_id=?',d.id,d.workspace_id),
  h.first(env,'SELECT o.id,o.name FROM document_corrections c JOIN documents o ON o.id=c.document_id AND o.workspace_id=c.workspace_id AND o.client_id=c.client_id WHERE c.replacement_id=? AND c.workspace_id=? ORDER BY c.created_at DESC LIMIT 1',d.id,d.workspace_id)]);
 return {...(d.status==='rejected'&&own?{correction:{area:own.area?JSON.parse(own.area):null,replacement:own.id?{id:own.id,name:own.name}:null}}:{}),...(older?{replaces:older}:{})};
}
/** Checked before the new original is stored. */
export async function replacedDocument(env,h,u,client,id){
 if(!id)return null;
 const d=await h.first(env,"SELECT id,kind,intake_period FROM documents d WHERE id=? AND workspace_id=? AND client_id=? AND status='rejected' AND NOT "+replacedSQL('d'),id,u.workspace_id,client);
 if(!d)throw h.err(409,'Corectura nu mai este deschisă pentru acest document. Reîncarcă lista.');return d;
}
export async function linkReplacement(env,h,u,client,old,id){
 if(!old||old.id===id)return false;
 await env.DB.batch([
  h.sql(env,"INSERT INTO document_corrections(document_id,workspace_id,client_id,replacement_id) SELECT id,workspace_id,client_id,? FROM documents WHERE id=? AND workspace_id=? AND client_id=? AND status='rejected' ON CONFLICT(document_id) DO UPDATE SET replacement_id=excluded.replacement_id WHERE document_corrections.replacement_id IS NULL OR NOT EXISTS(SELECT 1 FROM documents WHERE id=document_corrections.replacement_id)",id,old.id,u.workspace_id,client),
  h.sql(env,"INSERT INTO workflow_task_documents(task_id,document_id) SELECT l.task_id,n.id FROM workflow_task_documents l JOIN workflow_tasks t ON t.id=l.task_id AND t.status IN ('open','submitted') JOIN documents n ON n.id=? AND n.kind=t.kind AND n.intake_period=t.period AND n.client_id=t.client_id WHERE l.document_id=? ON CONFLICT DO NOTHING",id,old.id),
  h.audit(env,u,'document.replaced',old.id)
 ]);return true;
}
