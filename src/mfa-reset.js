// Lost phone and no recovery codes: the cabinet owner, with their own password,
// removes the second factor of a person in the same cabinet. Never for themselves.
import {readBoundedJSON,REQUEST_LIMITS} from './request-limits.js';
export async function handleMfaReset(req,env,u,h){
 const p=new URL(req.url).pathname;if(p!=='/api/mfa-reset')return null;
 h.accountant(u);const w=u.workspace_id;
 if(req.method==='GET')return h.json({people:await h.all(env,"SELECT u.id,u.name,u.username,CASE WHEN tm.user_id IS NOT NULL THEN 'colleague' ELSE 'client' END AS kind,c.name AS client_name FROM users u LEFT JOIN team_members tm ON tm.user_id=u.id LEFT JOIN clients c ON c.id=u.client_id WHERE u.workspace_id=? AND u.id<>? AND u.mfa_encrypted IS NOT NULL ORDER BY u.name LIMIT 200",w,u.id)});
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'mfa-reset-'+u.id);const b=await readBoundedJSON(req,h.err,REQUEST_LIMITS.auth);
 h.ok(b.confirm===true&&h.passwordOk(b.password),'Introdu parola ta și confirmă că ai verificat identitatea persoanei.');
 const owner=await h.first(env,'SELECT password_hash FROM users WHERE id=? AND workspace_id=?',u.id,w);
 if(!owner||!h.equal(await h.pwhash(b.password,owner.password_hash.split(':')[0]),owner.password_hash))throw h.err(401,'Parola ta este incorectă.');
 const person=await h.first(env,'SELECT id FROM users WHERE id=? AND workspace_id=? AND id<>? AND mfa_encrypted IS NOT NULL',String(b.user_id??''),w,u.id);
 if(!person)throw h.err(404,'Persoana nu are 2FA activ în acest cabinet.');
 await env.DB.batch([
  h.sql(env,'UPDATE users SET mfa_encrypted=NULL,mfa_last_step=-1,mfa_revision=? WHERE id=? AND workspace_id=?',h.uuid(),person.id,w),
  h.sql(env,'DELETE FROM mfa_recovery WHERE user_id=?',person.id),h.sql(env,'DELETE FROM mfa_pending WHERE user_id=?',person.id),
  h.sql(env,'DELETE FROM sessions WHERE user_id=?',person.id),h.audit(env,u,'account.mfa_reset_by_owner',person.id)
 ]);
 return h.json({ok:true});
}
