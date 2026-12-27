import {newSeed,validStep,makeRecoveryCodes,normalizeRecovery,recoveryHash} from './totp.js';
const credentialSQL='SELECT id,workspace_id,password_hash,mfa_revision,mfa_encrypted,mfa_last_step FROM users WHERE id=? AND workspace_id=?';
const sessionExists='EXISTS(SELECT 1 FROM sessions WHERE hash=? AND user_id=? AND expires>?)';
const audit=(h,env,u,action,revision)=>h.sql(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,id,? FROM users WHERE id=? AND mfa_revision=?',h.uuid(),u.workspace_id,u.id,action,'',u.id,revision);
export async function factorClaim(env,u,code,h,current=null){
 if(!u.mfa_encrypted)return null;
 // Shared account-level limit, regardless of client IP. The regular IP-level
 // limits remain in place as well. Count attempts before factor verification.
 const key=await h.sha('mfa-factor-user|'+u.id),window=Math.floor(h.now()/900);
 const rate=await h.first(env,'INSERT INTO login_attempts(key,count,window) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=CASE WHEN window=excluded.window THEN count+1 ELSE 1 END,window=excluded.window RETURNING count',key,window);
 if(rate.count>20)throw h.err(429,'Prea multe încercări de verificare. Reîncearcă peste 15 minute.');
 if(!h.encryptionReady(env))throw h.err(503,'Autentificarea în doi pași este temporar indisponibilă.');
 const payload=await h.crypt(env,'decrypt',u.mfa_encrypted);
 if(payload.user!==u.id)throw h.err(503,'Factorul de autentificare nu poate fi verificat.');
 const guard=current?' AND '+sessionExists:'',args=current?[current,u.id,h.now()]:[];
 if(typeof code==='string'&&/^\d{6}$/.test(code)){
  const step=await validStep(payload.seed,code,h.now(),u.mfa_last_step);if(step===null)throw h.err(401,'Cod invalid, expirat sau deja utilizat.');
  return h.sql(env,'UPDATE users SET mfa_last_step=? WHERE id=? AND password_hash=? AND mfa_revision=? AND mfa_encrypted IS NOT NULL AND mfa_last_step<?'+guard,step,u.id,u.password_hash,u.mfa_revision,step,...args);
 }
 const valid=normalizeRecovery(code);if(!valid)throw h.err(401,'Introdu un cod TOTP sau un cod de recuperare valid.');
 const hash=await recoveryHash(h,u.id,code);
 return h.sql(env,'DELETE FROM mfa_recovery WHERE user_id=? AND revision=? AND hash=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND password_hash=? AND mfa_revision=? AND mfa_encrypted IS NOT NULL)'+guard,u.id,u.mfa_revision,hash,u.id,u.password_hash,u.mfa_revision,...args);
}
export async function loginWithMfa(req,env,u,code,h){
 await h.limit(req,env,'mfa-login-'+u.id);
 if(!code)throw h.err(401,'Introdu codul din aplicația de autentificare sau un cod de recuperare.');
 const claim=await factorClaim(env,u,code,h);if(!claim)throw h.err(409,'Factorul de autentificare s-a modificat.');
 const token=h.rand(),hash=await h.sha(token);
 await env.DB.batch([claim,h.sql(env,'INSERT INTO sessions(hash,user_id,expires) SELECT ?,id,? FROM users WHERE id=? AND password_hash=? AND mfa_revision=? AND changes()=1 AND NOT EXISTS(SELECT 1 FROM team_members WHERE user_id=users.id AND active=0)',hash,h.now()+43200,u.id,u.password_hash,u.mfa_revision)]);
 if(!await h.first(env,'SELECT hash FROM sessions WHERE hash=? AND user_id=?',hash,u.id))throw h.err(401,'Cod invalid, expirat sau deja utilizat.');
 return h.json({user:{id:u.id,name:u.name,username:u.username,email:u.email,role:u.role,client_id:u.client_id}},200,{'Set-Cookie':h.cookie(req,token)});
}
const body=async(req,h)=>{h.ok((req.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()==='application/json','Cerere JSON necesară.');let b;try{b=await req.json()}catch{throw h.err(400,'Cerere JSON invalidă.')}h.ok(b&&typeof b==='object'&&!Array.isArray(b),'Cerere invalidă.');return b};
async function rotate(h,env,u,revision){const token=h.rand(),hash=await h.sha(token);return {token,hash,statements:[h.sql(env,'DELETE FROM sessions WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND mfa_revision=?)',u.id,u.id,revision),h.sql(env,'INSERT INTO sessions(hash,user_id,expires) SELECT ?,id,? FROM users WHERE id=? AND mfa_revision=?',hash,h.now()+43200,u.id,revision)]}}
async function recoveryStatements(h,env,u,revision){const codes=makeRecoveryCodes(),statements=[];for(const code of codes){const hash=await recoveryHash(h,u.id,code);statements.push(h.sql(env,'INSERT INTO mfa_recovery(user_id,revision,hash) SELECT id,?,? FROM users WHERE id=? AND mfa_revision=?',revision,hash,u.id,revision))}return {codes,statements}}
export async function handleMfa(req,env,u,h){
 const p=new URL(req.url).pathname,m=req.method;
 if(!['/api/mfa/status','/api/mfa/start','/api/mfa/enable','/api/mfa/disable','/api/mfa/recovery'].includes(p))return null;
 const current=await h.sha(h.tokenFrom(req)),record=await h.first(env,credentialSQL,u.id,u.workspace_id);
 if(!record)throw h.err(401,'Autentificare necesară.');
 if(p==='/api/mfa/status'&&m==='GET'){
  const count=await h.first(env,'SELECT count(*) AS n FROM mfa_recovery WHERE user_id=? AND revision=?',u.id,record.mfa_revision);
  return h.json({enabled:!!record.mfa_encrypted,available:h.encryptionReady(env),recovery_remaining:count.n});
 }
 if(m!=='POST')return h.json({error:'Metodă neacceptată.'},405);
 if(!h.encryptionReady(env))throw h.err(503,'Autentificarea în doi pași este temporar indisponibilă.');
 await h.limit(req,env,'mfa-account-'+u.id);const b=await body(req,h);
 h.ok(h.passwordOk(b.password)&&b.confirm===true,'Introdu parola actuală și confirmă.');
 if(!h.equal(await h.pwhash(b.password,record.password_hash.split(':')[0]),record.password_hash))throw h.err(401,'Parola actuală este incorectă.');
 if(p==='/api/mfa/start'){
  if(record.mfa_encrypted)throw h.err(409,'Autentificarea în doi pași este deja activă.');
  const seed=newSeed(),id=h.uuid(),encrypted=await h.crypt(env,'encrypt',{user:u.id,seed});
  await h.run(env,'INSERT INTO mfa_pending(user_id,id,session_hash,revision,encrypted,expires) SELECT id,?,?,?,?,? FROM users WHERE id=? AND password_hash=? AND mfa_revision=? AND mfa_encrypted IS NULL AND '+sessionExists+' ON CONFLICT(user_id) DO UPDATE SET id=excluded.id,session_hash=excluded.session_hash,revision=excluded.revision,encrypted=excluded.encrypted,expires=excluded.expires',id,current,record.mfa_revision,encrypted,h.now()+600,u.id,record.password_hash,record.mfa_revision,current,u.id,h.now());
  if(!await h.first(env,'SELECT id FROM mfa_pending WHERE user_id=? AND id=?',u.id,id))throw h.err(409,'Sesiunea s-a modificat. Reîncearcă.');
  return h.json({setup_id:id,secret:seed,expires_in:600});
 }
 if(p==='/api/mfa/enable'){
  if(record.mfa_encrypted)throw h.err(409,'Autentificarea în doi pași este deja activă.');
  const pending=await h.first(env,'SELECT * FROM mfa_pending WHERE user_id=? AND id=? AND revision=? AND session_hash=? AND expires>?',u.id,String(b.setup_id??'').slice(0,64),record.mfa_revision,current,h.now());
  if(!pending)throw h.err(409,'Configurarea a expirat. Începe din nou.');
  const payload=await h.crypt(env,'decrypt',pending.encrypted);if(payload.user!==u.id)throw h.err(503,'Configurarea nu poate fi verificată.');
  const step=await validStep(payload.seed,b.code,h.now());if(step===null)throw h.err(401,'Cod TOTP invalid sau expirat.');
  const revision=h.uuid(),rotation=await rotate(h,env,u,revision),recovery=await recoveryStatements(h,env,u,revision);
  await env.DB.batch([
   h.sql(env,'UPDATE users SET mfa_revision=?,mfa_encrypted=?,mfa_last_step=? WHERE id=? AND password_hash=? AND mfa_revision=? AND mfa_encrypted IS NULL AND '+sessionExists+' AND EXISTS(SELECT 1 FROM mfa_pending WHERE user_id=? AND id=? AND revision=? AND session_hash=? AND expires>?)',revision,pending.encrypted,step,u.id,record.password_hash,record.mfa_revision,current,u.id,h.now(),u.id,pending.id,record.mfa_revision,current,h.now()),
   h.sql(env,'DELETE FROM mfa_pending WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND mfa_revision=?)',u.id,u.id,revision),
   h.sql(env,'DELETE FROM mfa_recovery WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND mfa_revision=?)',u.id,u.id,revision),
   ...recovery.statements,...rotation.statements,audit(h,env,u,'account.mfa_enabled',revision)
  ]);
  if(!await h.first(env,'SELECT hash FROM sessions WHERE hash=? AND user_id=?',rotation.hash,u.id))throw h.err(409,'Sesiunea sau contul s-a modificat.');
  return h.json({enabled:true,recovery_codes:recovery.codes},200,{'Set-Cookie':h.cookie(req,rotation.token)});
 }
 if(!record.mfa_encrypted)throw h.err(409,'Autentificarea în doi pași nu este activă.');
 const claim=await factorClaim(env,record,b.code,h,current),revision=h.uuid(),rotation=await rotate(h,env,u,revision);
 const disabling=p==='/api/mfa/disable',recovery=disabling?{codes:[],statements:[]}:await recoveryStatements(h,env,u,revision);
 await env.DB.batch([
  claim,
  h.sql(env,'UPDATE users SET mfa_revision=?'+(disabling?',mfa_encrypted=NULL,mfa_last_step=-1':'')+' WHERE id=? AND password_hash=? AND mfa_revision=? AND changes()=1 AND '+sessionExists,revision,u.id,record.password_hash,record.mfa_revision,current,u.id,h.now()),
  h.sql(env,'DELETE FROM mfa_recovery WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND mfa_revision=?)',u.id,u.id,revision),
  ...recovery.statements,...rotation.statements,audit(h,env,u,disabling?'account.mfa_disabled':'account.mfa_recovery_rotated',revision)
 ]);
 if(!await h.first(env,'SELECT hash FROM sessions WHERE hash=? AND user_id=?',rotation.hash,u.id))throw h.err(401,'Cod invalid, expirat sau deja utilizat.');
 return h.json(disabling?{enabled:false}:{enabled:true,recovery_codes:recovery.codes},200,{'Set-Cookie':h.cookie(req,rotation.token)});
}
