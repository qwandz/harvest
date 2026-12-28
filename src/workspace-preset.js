import {readBoundedJSON} from './request-limits.js';

// Presentation preference only: these values never participate in role,
// permission, workspace access mode, document, or accounting decisions.
export const WORKSPACE_PRESETS=Object.freeze(['accountant','law','business']);
export const DEFAULT_WORKSPACE_PRESET='accountant';
const validRevision=v=>v===''||(typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v));

// Called for optional explicit setup/registration input before any account
// or workspace write. Do not coerce null, booleans, case or unknown values.
export function workspacePresetInput(body,h){
 if(!Object.hasOwn(body,'workspace_preset'))return DEFAULT_WORKSPACE_PRESET;
 h.ok(WORKSPACE_PRESETS.includes(body.workspace_preset),'Alege interfața de lucru.');
 return body.workspace_preset;
}
const project=r=>({preset:r.preset,revision:r.revision,choices:WORKSPACE_PRESETS});
const read=(env,u,h)=>h.first(env,'SELECT presentation_preset AS preset,presentation_revision AS revision FROM workspaces WHERE id=?',u.workspace_id);
export async function handleWorkspacePreset(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/workspace-preset')return null;
 if(!u)throw h.err(401,'Autentificare necesară.');
 h.accountant(u);
 if(url.search)throw h.err(400,'Parametri nevalizi.');
 if(req.method==='GET'){
  const r=await read(env,u,h);if(!r)throw h.err(404,'Spațiu de lucru inexistent.');
  return h.json(project(r));
 }
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'workspace-preset-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096);
 h.ok(Object.keys(b).length===3&&Object.keys(b).every(k=>['preset','revision','confirm'].includes(k))&&b.confirm===true&&WORKSPACE_PRESETS.includes(b.preset)&&validRevision(b.revision),'Confirmă interfața de lucru și revizia actuală.');
 const old=await read(env,u,h);if(!old)throw h.err(404,'Spațiu de lucru inexistent.');
 if(old.revision!==b.revision)throw h.err(409,'Interfața a fost modificată. Reîncarcă setările.');
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
 const sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 // Even a repeated selection must see a live owner session; it is a no-op
 // and must not rotate the revision or create an audit record.
 if(old.preset===b.preset){
  const current=await h.first(env,'SELECT presentation_preset AS preset,presentation_revision AS revision FROM workspaces WHERE id=? AND presentation_revision=? AND '+session,u.workspace_id,b.revision,...sa);
  if(!current)throw h.err(409,'Interfața sau sesiunea s-a modificat.');
  return h.json(project(current));
 }
 const revision=h.uuid();
 await env.DB.batch([
  h.sql(env,'UPDATE workspaces SET presentation_preset=?,presentation_revision=? WHERE id=? AND presentation_revision=? AND presentation_preset<>? AND '+session,b.preset,revision,u.workspace_id,b.revision,b.preset,...sa),
  h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,'workspace.preset_changed',u.workspace_id)
 ]);
 const current=await read(env,u,h);
 if(!current||current.revision!==revision)throw h.err(409,'Interfața sau sesiunea s-a modificat. Reîncarcă setările.');
 return h.json(project(current));
}
