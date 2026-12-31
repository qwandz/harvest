import {readBoundedJSON} from './request-limits.js';
import {REPORTS} from './saft-review.js';
import {currentValidators} from './validator-versions.js';
import {validDueDate} from './workflow.js';
const LIMIT=300,int=(n,max=1e7)=>Number.isInteger(n)&&n>=0&&n<=max,text=(v,n)=>typeof v==='string'&&v.length<=n&&!/[\u0000-\u0008\u000b-\u001f\u007f]/.test(v);
/** What the accountant saved after checking a D406 file in the browser. The file itself is never sent here. */
export async function handleSaftRuns(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/saft-runs')return null;h.accountant(u);
 if(req.method==='GET'){
  const c=await h.checkClient(env,u,url.searchParams.get('client'));
  const rows=await h.all(env,'SELECT r.id,r.report,r.starts,r.ends,r.segment,r.segments,r.file_name,r.sha256,r.bad,r.checks,r.outcome,r.validator,r.errors,r.items,r.created_at,x.name author FROM saft_runs r JOIN users x ON x.id=r.created_by WHERE r.workspace_id=? AND r.client_id=? ORDER BY r.created_at DESC,r.rowid DESC LIMIT 20',u.workspace_id,c.id);
  return h.json({validator:(await currentValidators(env,h)).D406||'',runs:rows.map(r=>({...r,items:JSON.parse(r.items)}))});
 }
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,600_000),c=await h.checkClient(env,u,b.client_id);
 h.ok(b.confirm===true&&Object.hasOwn(REPORTS,b.report)&&validDueDate(b.starts)&&validDueDate(b.ends)&&b.starts<=b.ends&&int(b.segments,999999)&&int(b.segment,b.segments)&&b.segment>0&&text(b.file_name,200)&&b.file_name&&/^[a-f0-9]{64}$/.test(b.sha256||'')&&int(b.bad)&&int(b.checks),'Verifică fișierul D406 și încearcă din nou.');
 h.ok(['none','ok','errors'].includes(b.outcome)&&Array.isArray(b.items)&&b.items.length<=LIMIT&&int(b.errors)&&(b.outcome==='errors')===(b.errors>0)&&b.items.length<=b.errors&&(b.outcome==='none'?b.validator==='':text(b.validator,40)&&!!b.validator.trim())&&b.items.every(i=>i&&text(i.key,900)&&text(i.message,400)&&text(i.record,120)&&(i.line===null||int(i.line,1e9))),'Raportul validatorului este incomplet. Alege din nou raportul și versiunea.');
 await h.limit(req,env,'saft-runs-'+u.workspace_id,60);
 const id=h.uuid(),items=b.items.map(({key,message,record,line})=>({key,message,record,line}));
 await env.DB.batch([h.sql(env,'INSERT INTO saft_runs(id,workspace_id,client_id,report,starts,ends,segment,segments,file_name,sha256,bad,checks,outcome,validator,errors,items,created_by) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,u.workspace_id,c.id,b.report,b.starts,b.ends,b.segment,b.segments,b.file_name,b.sha256,b.bad,b.checks,b.outcome,b.validator.trim(),b.errors,JSON.stringify(items),u.id),h.audit(env,u,'saft.checked',c.id,b.outcome)]);
 return h.json({id},201);
}
