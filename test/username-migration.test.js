import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../src/worker.js';
const migration=name=>readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8');
const hex=b=>Buffer.from(b).toString('hex');
async function hash(password,salt){
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveBits']);
 return salt+':'+hex(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt:new TextEncoder().encode(salt),iterations:100000},key,256));
}
function adapter(db){
 return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{for(const statement of statements)await statement.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};
}
test('existing cabinet owner gets email prefix alias without changing password or sessions',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(migration('0001_init.sql'));db.exec(migration('0002_saga_web.sql'));
 const password='synthetic-owner-password-123',stored=await hash(password,'synthetic-salt');
 db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run('harvest-owner','DEMO');
 db.prepare('INSERT INTO users(id,workspace_id,email,name,role,password_hash) VALUES(?,?,?,?,?,?)').run('owner','harvest-owner','demo@example.invalid','Demo Owner','accountant',stored);
 db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run('client','harvest-owner','DEMO SRL','12345678');
 db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash) VALUES(?,?,?,?,?,?,?)').run('legacy','harvest-owner','client','legacy@example.invalid','Demo Client','client',stored);
 const token='a'.repeat(64),tokenHash=hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(token)));
 db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(tokenHash,'owner',Math.floor(Date.now()/1000)+1200);
 db.exec(migration('0003_usernames.sql'));db.exec(migration('0008_public_signup.sql'));db.exec(migration('0016_account_security.sql'));db.exec(migration('0017_mfa.sql'));db.exec(migration('0018_team.sql'));db.exec(migration('0050_workspace_preset.sql'));
 // Current schema: existing free and private accounts keep the exact access mode.
 db.prepare("INSERT INTO workspaces(id,name,access_mode) VALUES(?,?,'pilot')").run('legacy-free','Legacy free');db.exec(migration('0103_plan_interest.sql'));
 assert.equal(db.prepare('SELECT requested_plan FROM workspaces WHERE id=?').get('legacy-free').requested_plan,'free');
 assert.equal(db.prepare('SELECT requested_plan FROM workspaces WHERE id=?').get('harvest-owner').requested_plan,null);
 const migrated=db.prepare('SELECT username,password_hash,mfa_revision,mfa_encrypted FROM users WHERE id=?').get('owner');assert.equal(migrated.mfa_revision,'');assert.equal(migrated.mfa_encrypted,null);
 assert.equal(migrated.username,'demo');assert.equal(migrated.password_hash,stored);
 assert.throws(()=>db.prepare('UPDATE users SET username=? WHERE id=?').run('DEMO','legacy'),/UNIQUE/);
 const env={DB:adapter(db)},origin='https://example.invalid';
 const login=(username,password)=>worker.fetch(new Request(origin+'/api/login',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({username,password})}),env);
 const response=await login('DEMO',password);assert.equal(response.status,200);assert.equal((await response.json()).user.username,'demo');
 assert.equal((await login('demo@example.invalid',password)).status,401);
 assert.equal((await login('demo','incorrect-password')).status,401);
 assert.equal((await login('legacy@example.invalid',password)).status,200);
 const session=await worker.fetch(new Request(origin+'/api/me',{headers:{Cookie:'harvest_session='+token}}),env);
 assert.equal(session.status,200);const me=await session.json();assert.equal(me.user.username,'demo');assert.equal(me.workspace.preset,'accountant');assert.equal(me.workspace.active_plan,'private');assert.equal(me.workspace.requested_plan,null);
 db.close();
});

test('new invitations require unique usernames and permit username login',async()=>{
 const db=new DatabaseSync(':memory:');for(const file of ['0001_init.sql','0002_saga_web.sql','0003_usernames.sql','0008_public_signup.sql','0016_account_security.sql','0017_mfa.sql','0018_team.sql','0050_workspace_preset.sql','0103_plan_interest.sql'])db.exec(migration(file));
 const env={DB:adapter(db),BOOTSTRAP_SECRET:'synthetic-bootstrap-key-long-enough'},origin='https://example.invalid',password='synthetic-test-password-123';
 const post=(path,body,cookie)=>worker.fetch(new Request(origin+'/api'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...(cookie?{Cookie:cookie}:{})},body:JSON.stringify(body)}),env);
 const setup=await post('/setup',{secret:env.BOOTSTRAP_SECRET,name:'Demo Owner',workspace:'DEMO',username:'owner',email:'owner@example.invalid',password});
 assert.equal(setup.status,200);const cookie=setup.headers.get('set-cookie').split(';')[0];
 const c=await post('/clients',{name:'DEMO SRL',cui:'12345678',email:'client@example.invalid'},cookie);assert.equal(c.status,201);
 const clientId=(await c.json()).client.id;
 const invite=await post('/invite',{client_id:clientId},cookie);assert.equal(invite.status,200);
 const code=new URL((await invite.json()).link).hash.slice(8);
 assert.equal((await post('/invite/redeem',{code,name:'Demo Client',username:'OWNER',password})).status,409);
 assert.equal((await post('/invite/redeem',{code,name:'Demo Client',username:'client-demo',password})).status,200);
 const login=await post('/login',{username:'CLIENT-DEMO',password});
 assert.equal(login.status,200);assert.equal((await login.json()).user.role,'client');
 assert.equal((await post('/invite/redeem',{code,name:'Demo Client',username:'other-client',password})).status,400);
 db.close();
});
