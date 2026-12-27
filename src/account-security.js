import {factorClaim} from './mfa.js';
// Account operations: API receives no credential or session IDs except the authenticated cookie.
const publicId=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x);
const readBody=async(req,h)=>{
 h.ok((req.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()==='application/json','Cerere JSON necesară.');
 let body;try{body=await req.json()}catch{throw h.err(400,'Cerere JSON invalidă.')}
 h.ok(body&&typeof body==='object'&&!Array.isArray(body),'Cerere invalidă.');return body;
};
export async function handleAccountSecurity(req,env,u,h){
 const p=new URL(req.url).pathname,m=req.method;
 if(!['/api/account/sessions','/api/account/password','/api/account/sessions/revoke','/api/invite/list','/api/invite/revoke'].includes(p))return null;
 const current=await h.sha(h.tokenFrom(req));
 if(p==='/api/account/sessions'&&m==='GET'){
  const rows=await h.all(env,'SELECT public_id AS id,created_at,expires,hash=? AS current FROM sessions WHERE user_id=? AND expires>? ORDER BY current DESC,expires DESC LIMIT 101',current,u.id,h.now());
  return h.json({sessions:rows.slice(0,100).map(r=>({...r,current:!!r.current})),truncated:rows.length>100});
 }
 if(p==='/api/account/password'&&m==='POST'){
  await h.limit(req,env,'change-password-'+u.id);const b=await readBody(req,h);
  h.ok(h.passwordOk(b.current_password)&&h.passwordOk(b.new_password)&&b.new_password===b.password_confirmation&&b.new_password!==b.current_password&&b.confirm===true,'Introdu parola actuală și o parolă nouă distinctă, identică în ambele câmpuri (12–128 caractere).');
  const old=await h.first(env,'SELECT id,password_hash,mfa_revision,mfa_encrypted,mfa_last_step FROM users WHERE id=? AND workspace_id=?',u.id,u.workspace_id);
  if(!old||!h.equal(await h.pwhash(b.current_password,old.password_hash.split(':')[0]),old.password_hash))throw h.err(401,'Parola actuală este incorectă.');
  const claim=old.mfa_encrypted?await factorClaim(env,old,b.mfa_code,h,current):null;
  const next=await h.pwhash(b.new_password),token=h.rand(),hash=await h.sha(token),expires=h.now()+43200;
  // Compare-and-swap password hash plus valid session, then revoke and rotate
  // credentials in one atomic D1 batch. Subsequent statements are guarded by
  // the unique new salted hash, not by assumptions about changes().
  await env.DB.batch([
   ...(claim?[claim]:[]),
   h.sql(env,'UPDATE users SET password_hash=? WHERE id=? AND workspace_id=? AND password_hash=? AND mfa_revision=? AND EXISTS(SELECT 1 FROM sessions WHERE hash=? AND user_id=? AND expires>?)'+(claim?' AND changes()=1':''),next,u.id,u.workspace_id,old.password_hash,old.mfa_revision,current,u.id,h.now()),
   h.sql(env,'DELETE FROM sessions WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND password_hash=?)',u.id,u.id,next),
   h.sql(env,'INSERT INTO sessions(hash,user_id,expires) SELECT ?,id,? FROM users WHERE id=? AND password_hash=?',hash,expires,u.id,next),
   h.sql(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,id,? FROM users WHERE id=? AND password_hash=?',h.uuid(),u.workspace_id,u.id,'account.password_changed','',u.id,next)
  ]);
  if(!await h.first(env,'SELECT hash FROM sessions WHERE hash=? AND user_id=?',hash,u.id))throw h.err(409,'Contul s-a modificat. Autentifică-te din nou.');
  return h.json({ok:true},200,{'Set-Cookie':h.cookie(req,token)});
 }
 if(p==='/api/account/sessions/revoke'&&m==='POST'){
  const b=await readBody(req,h);h.ok(b.confirm===true&&(b.all_other===true||publicId(b.session_id)),'Selectează o sesiune și confirmă.');
  if(b.all_other!==true&&!await h.first(env,'SELECT public_id FROM sessions WHERE user_id=? AND public_id=? AND hash!=? AND expires>?',u.id,b.session_id,current,h.now()))throw h.err(404,'Sesiune indisponibilă.');
  const args=b.all_other===true?[]:[b.session_id];
  const clause=b.all_other===true?'':' AND public_id=?';
  const sql='DELETE FROM sessions WHERE user_id=? AND hash!=?'+clause+' AND EXISTS(SELECT 1 FROM sessions s WHERE s.hash=? AND s.user_id=? AND s.expires>?)';
  await env.DB.batch([h.sql(env,sql,u.id,current,...args,current,u.id,h.now()),
    h.sql(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE changes()>0',h.uuid(),u.workspace_id,u.id,'account.sessions_revoked',u.id,b.all_other===true?'other':'one')]);
  return h.json({ok:true});
 }
 if(p==='/api/invite/list'&&m==='GET'){
  h.accountant(u);const c=await h.checkClient(env,u,new URL(req.url).searchParams.get('client'));
  const rows=await h.all(env,'SELECT public_id AS id,email,expires FROM invitations WHERE workspace_id=? AND client_id=? AND consumed=0 AND expires>? ORDER BY expires DESC LIMIT 101',u.workspace_id,c.id,h.now());
  return h.json({invitations:rows.slice(0,100),truncated:rows.length>100});
 }
 if(p==='/api/invite/revoke'&&m==='POST'){
  h.accountant(u);const b=await readBody(req,h),c=await h.checkClient(env,u,b.client_id);
  h.ok(publicId(b.invitation_id)&&b.confirm===true,'Selectează invitația și confirmă.');
  if(!await h.first(env,'SELECT public_id FROM invitations WHERE public_id=? AND workspace_id=? AND client_id=? AND consumed=0 AND expires>?',b.invitation_id,u.workspace_id,c.id,h.now()))throw h.err(404,'Invitație indisponibilă.');
  await env.DB.batch([h.sql(env,'UPDATE invitations SET consumed=1 WHERE public_id=? AND workspace_id=? AND client_id=? AND consumed=0 AND expires>? AND EXISTS(SELECT 1 FROM sessions WHERE hash=? AND user_id=? AND expires>?)',b.invitation_id,u.workspace_id,c.id,h.now(),current,u.id,h.now()),
    h.sql(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE changes()=1',h.uuid(),u.workspace_id,u.id,'invite.revoked',c.id,'')]);
  return h.json({ok:true});
 }
 return h.json({error:'Metodă neacceptată.'},405);
}
