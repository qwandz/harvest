import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {encodeBase32,decodeBase32,totp,validStep} from '../src/totp.js';
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{for(const s of statements)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('RFC 6238 SHA-1 test vectors, base32, drift and replay counter',async()=>{
 const secret=encodeBase32(new TextEncoder().encode('12345678901234567890'));
 assert.equal(secret,'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ');
 assert.equal(new TextDecoder().decode(decodeBase32(secret)),'12345678901234567890');
 for(const [seconds,expected] of [[59,'94287082'],[1111111109,'07081804'],[1111111111,'14050471'],[1234567890,'89005924'],[2000000000,'69279037'],[20000000000,'65353130']])assert.equal(await totp(secret,Math.floor(seconds/30),8),expected);
 assert.equal(await validStep(secret,'287082',59),1);assert.equal(await validStep(secret,'287082',59,1),null);
 assert.equal(await validStep(secret,'123',59),null);
});
test('opt-in MFA guards sign-in, revokes old sessions, encrypts seed, rejects replay, scopes pending and recovery, reauthenticates changes',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const env={DB:adapter(db),BOOTSTRAP_SECRET:'synthetic-setup-secret-test-only-00',TOKEN_ENCRYPTION_KEY:'synthetic-data-encryption-test-key-only'},origin='https://example.invalid',password='synthetic-old-password-42',newPassword='synthetic-new-password-43';
 const call=async(path,method='GET',data,session='',status=200,orig=origin)=>{
  const response=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:orig,'CF-Connecting-IP':'192.0.2.9',Cookie:session,'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);
  assert.equal(response.status,status,path+' '+(response.status===status?'':await response.clone().text()));return {...await response.json(),cookie:response.headers.get('set-cookie')?.split(';')[0]};
 };
 const owner=await call('/setup','POST',{workspace:'Synthetic cabinet',name:'Test Owner',username:'testowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
 const second=await call('/login','POST',{username:'testowner',password});
 const pilot=await call('/register','POST',{username:'trial-test',workspace:'Test pilot',name:'Test Pilot',password,password_confirmation:password,pilot_ack:true});
 const initial=await call('/mfa/status','GET',null,owner.cookie);assert.equal(initial.enabled,false);
 const start=await call('/mfa/start','POST',{password,confirm:true},owner.cookie);assert.match(start.secret,/^[A-Z2-7]{32}$/);assert(!JSON.stringify(db.prepare('SELECT encrypted FROM mfa_pending').all()).includes(start.secret));
 const step=Math.floor(Date.now()/30000),code=await totp(start.secret,step);
 await call('/mfa/enable','POST',{password,confirm:true,setup_id:start.setup_id,code},second.cookie,409);
 await call('/mfa/enable','POST',{password,confirm:true,setup_id:start.setup_id,code},pilot.cookie,409);
 await call('/mfa/enable','POST',{password,confirm:true,setup_id:start.setup_id,code},owner.cookie,403,'https://wrong.invalid');
 const enabled=await call('/mfa/enable','POST',{password,confirm:true,setup_id:start.setup_id,code},owner.cookie);
 assert.equal(enabled.recovery_codes.length,8);assert.equal(new Set(enabled.recovery_codes).size,8);assert.notEqual(enabled.cookie,owner.cookie);
 assert(!JSON.stringify(db.prepare('SELECT mfa_encrypted FROM users').all()).includes(start.secret));
 assert(!JSON.stringify(db.prepare('SELECT hash FROM mfa_recovery').all()).includes(enabled.recovery_codes[0]));
 await call('/me','GET',null,owner.cookie,401);await call('/me','GET',null,second.cookie,401);
 await call('/login','POST',{username:'testowner',password},'',401);
 await call('/login','POST',{username:'testowner',password,mfa_code:code},'',401);
 const freshCode=await totp(start.secret,step+1);
 // The next timestep is accepted for limited clock drift, but can only be used once.
 const login=await call('/login','POST',{username:'testowner',password,mfa_code:freshCode});assert(login.cookie);
 await call('/login','POST',{username:'testowner',password,mfa_code:freshCode},'',401);
 await call('/login','POST',{username:'trial-test',password,mfa_code:enabled.recovery_codes[0]});
 const recover=await call('/login','POST',{username:'testowner',password,mfa_code:enabled.recovery_codes[0]});assert(recover.cookie);
 await call('/login','POST',{username:'testowner',password,mfa_code:enabled.recovery_codes[0]},'',401);
 const st=await call('/mfa/status','GET',null,recover.cookie);assert.equal(st.enabled,true);assert.equal(st.recovery_remaining,7);assert(!JSON.stringify(st).includes(start.secret));
 const cp={current_password:password,new_password:newPassword,password_confirmation:newPassword,confirm:true};
 await call('/account/password','POST',cp,recover.cookie,401);
 const changed=await call('/account/password','POST',{...cp,mfa_code:enabled.recovery_codes[1]},recover.cookie);
 await call('/me','GET',null,recover.cookie,401);await call('/me','GET',null,login.cookie,401);
 await call('/login','POST',{username:'testowner',password,mfa_code:enabled.recovery_codes[2]},'',401);
 const regenerated=await call('/mfa/recovery','POST',{password:newPassword,confirm:true,code:enabled.recovery_codes[2]},changed.cookie);
 assert.equal(regenerated.recovery_codes.length,8);
 await call('/me','GET',null,changed.cookie,401);
 await call('/login','POST',{username:'testowner',password:newPassword,mfa_code:enabled.recovery_codes[3]},'',401);
 const off=await call('/mfa/disable','POST',{password:newPassword,confirm:true,code:regenerated.recovery_codes[0]},regenerated.cookie);
 assert.equal(off.enabled,false);assert.equal(db.prepare('SELECT count(*) n FROM mfa_recovery').get().n,0);
 assert.equal((await call('/mfa/status','GET',null,off.cookie)).enabled,false);
 await call('/login','POST',{username:'testowner',password:newPassword});
 const audit=JSON.stringify(db.prepare('SELECT * FROM audit').all());assert(!audit.includes(start.secret));assert(!audit.includes(enabled.recovery_codes[0]));
 assert(audit.includes('account.mfa_enabled'));assert(audit.includes('account.mfa_disabled'));db.close();
});
