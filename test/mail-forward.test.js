import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {forwardConfig,forwardRecipient,receiveMailForward,handleMailForward,FORWARD_LIMITS} from '../src/mail-forward.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),err=(status,message)=>Object.assign(new Error(message),{status});
const sha=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof b==='string'?new TextEncoder().encode(b):b)),v=>v.toString(16).padStart(2,'0')).join('');
test('dedicated literal base configuration and exact recipient',()=>{
 const env={HARVEST_FORWARD_BASE:'forward@example.invalid',HARVEST_FORWARD_KEY:'a'.repeat(64)},cfg=forwardConfig(env);
 assert.ok(cfg);assert.equal(forwardRecipient(cfg,'forward+'+'b'.repeat(32)+'@example.invalid'),'b'.repeat(32));assert.equal(forwardRecipient(cfg,'forward@example.invalid'),null);assert.equal(forwardRecipient(cfg,'forward+'+'b'.repeat(32)+'@other.invalid'),null);assert.equal(forwardConfig({...env,HARVEST_FORWARD_BASE:'forward+other@example.invalid'}),null);assert.equal(forwardConfig({...env,HARVEST_FORWARD_KEY:'secret'}),null);
});
test('encrypted bounded quarantine, tenant owner CAS, dedup, revocation and discard',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(`CREATE TABLE users(id TEXT,workspace_id TEXT,role TEXT);CREATE TABLE workspaces(id TEXT,access_mode TEXT);CREATE TABLE sessions(hash TEXT,user_id TEXT,expires INTEGER);CREATE TABLE team_members(user_id TEXT);CREATE TABLE audit(id TEXT,workspace_id TEXT,user_id TEXT,action TEXT,target TEXT,detail TEXT);`);
 db.exec(readFileSync(new URL('../migrations/0074_mail_forward.sql',import.meta.url),'utf8'));
 const run=(q,...a)=>db.prepare(q).run(...a),first=(q,...a)=>db.prepare(q).get(...a),all=(q,...a)=>db.prepare(q).all(...a);
 const ws=id(1),owner=id(2),other=id(3),otherOwner=id(4),pilot=id(5),pilotOwner=id(6),tok='b'.repeat(64);
 for(const [w,o,mode] of [[ws,owner,'private'],[other,otherOwner,'private'],[pilot,pilotOwner,'pilot']]){run('INSERT INTO workspaces VALUES(?,?)',w,mode);run('INSERT INTO users VALUES(?,?,?)',o,w,'accountant');run('INSERT INTO sessions VALUES(?,?,4102444800)',await sha(tok),o)}
 let readyCommitThrows=false,readThrows=false,discardCommitThrows=false;
 const files=new Map(),env={HARVEST_FORWARD_BASE:'forward@example.invalid',HARVEST_FORWARD_KEY:'a'.repeat(64),DB:{prepare(q){return {bind(...a){return {first:async()=>{if(readThrows&&q.startsWith('SELECT state FROM mail_forward_items')){readThrows=false;throw Error('synthetic read uncertainty')}const value=first(q,...a)??null;if(readyCommitThrows&&q.startsWith("UPDATE mail_forward_items SET state='ready'")){readyCommitThrows=false;throw Error('synthetic committed ready response loss')}if(discardCommitThrows&&q.startsWith("UPDATE mail_forward_items SET state='discarding'")){discardCommitThrows=false;throw Error('synthetic committed discard response loss')}return value},run:async()=>run(q,...a)}}}},async batch(ss){db.exec('BEGIN');try{for(const x of ss)run(x.q,...x.a);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}},FILES:{async put(k,bytes,{httpMetadata}){files.set(k,{bytes:bytes.slice(),httpMetadata})},async get(k){const v=files.get(k);return v?{size:v.bytes.length,body:new Response(v.bytes).body,httpMetadata:v.httpMetadata}:null},async delete(k){files.delete(k)}}};
 const h={err,ok:(x,m)=>{if(!x)throw err(400,m)},accountant:u=>{if(u.role!=='accountant')throw err(403,'owner')},tokenFrom:()=>tok,sha,limit:async()=>{},uuid:()=>crypto.randomUUID(),first:async(e,q,...a)=>first(q,...a)??null,all:async(e,q,...a)=>all(q,...a),sql:(e,q,...a)=>({q,a}),json:r=>Response.json(r)};
 const u={id:owner,workspace_id:ws,role:'accountant',access_mode:'private'},otherU={...u,id:otherOwner,workspace_id:other};
 async function call(path,body,status=200,user=u){
  try{const r=await handleMailForward(new Request('https://example.invalid/api/mail-forward'+path,{method:body?'POST':'GET',headers:body?{'Content-Type':'application/json'}:undefined,body:body?JSON.stringify(body):undefined}),env,user,h);assert.equal(r.status,status);return r.headers.get('content-type')==='application/octet-stream'?new Uint8Array(await r.arrayBuffer()):await r.json()}catch(e){if(!e.status)throw e;assert.equal(e.status,status,e.message)}
 }
 const initial=await call('');assert.equal(initial.configured,true);assert.equal(initial.address,null);
 await call('/address',{action:'rotate',revision:null,confirm:true},403,{...u,role:'collaborator'});
 const pilotU={...u,id:pilotOwner,workspace_id:pilot,access_mode:'pilot'};
 assert.deepEqual(await call('',null,200,pilotU),{configured:false,address:null,revision:null,active:false,items:[],next:null,limits:FORWARD_LIMITS});
 await call('/address',{action:'rotate',revision:null,confirm:true},403,pilotU);
 await call('/items/'+id(99)+'/file',null,403,pilotU);
 const a=await call('/address',{action:'rotate',revision:null,confirm:true});assert.match(a.address,/^forward\+[a-f0-9]{32}@example.invalid$/);
 await call('/address',{action:'rotate',revision:null,confirm:true},409);
 const bytes=new TextEncoder().encode('From: synthetic@example.invalid\r\nSubject: Synthetic private\r\n\r\nSynthetic message only.');
 async function receive(to=a.address,data=bytes,size=data.length){let rejected=false;await receiveMailForward({to,rawSize:size,raw:new Response(data).body,setReject(){rejected=true}},env);return rejected}
 await assert.rejects(()=>receiveMailForward({to:'forward@example.invalid',rawSize:bytes.length,raw:new Response(bytes).body,setReject(){throw Error('synthetic rejection failure')}},env),/Temporary forwarding quarantine failure/);
 assert.equal(await receive('forward@example.invalid'),true);assert.equal(await receive(a.address,bytes,bytes.length+1),true);assert.equal(await receive(a.address,bytes,FORWARD_LIMITS.raw_bytes+1),true);assert.equal(files.size,0);
 assert.equal(await receive(),false);assert.equal(await receive(),false);assert.equal(files.size,1);
 const list=await call('');assert.equal(list.items.length,1);const item=list.items[0];assert.equal(item.state,'ready');assert.equal(item.source_sha256,await sha(bytes));assert.ok(!JSON.stringify(list).includes('Synthetic private'));assert.equal((await call('',null,200,otherU)).items.length,0);
 const k='mail-forward/'+ws+'/'+item.id,cipher=files.get(k).bytes;assert.equal(cipher.length,bytes.length+28);assert.notDeepEqual(cipher.subarray(0,bytes.length),bytes);assert.deepEqual(await call('/items/'+item.id+'/file'),bytes);await call('/items/'+item.id+'/file',null,404,otherU);
 cipher[20]^=1;await call('/items/'+item.id+'/file',null,409);cipher[20]^=1;
 const revoked=await call('/address',{action:'revoke',revision:a.revision,confirm:true});assert.equal(revoked.active,false);assert.equal(await receive(),true);
 const newer=await call('/address',{action:'rotate',revision:revoked.revision,confirm:true});assert.notEqual(newer.address,a.address);
 await call('/items/'+item.id+'/discard',{confirm:true});assert.equal(files.size,0);assert.equal((await call('')).items.length,0);
 const put=env.FILES.put;
 env.FILES.put=async()=>{throw Error('synthetic storage failure')};
 await assert.rejects(()=>receive(newer.address,new TextEncoder().encode('temporary failure')),/Temporary forwarding quarantine failure/);
 assert.equal(files.size,0);assert.equal((await call('')).items.length,0);
 env.FILES.put=async(...args)=>{await put(...args);run('UPDATE mail_forward_addresses SET active=0 WHERE workspace_id=?',ws)};
 assert.equal(await receive(newer.address,new TextEncoder().encode('revoked in flight')),true);assert.equal(files.size,0);
 env.FILES.put=put;
 const activeAgain=await call('/address',{action:'rotate',revision:newer.revision,confirm:true});
 const committed=new TextEncoder().encode('committed ready uncertainty');
 readyCommitThrows=true;await assert.rejects(()=>receive(activeAgain.address,committed),/Temporary forwarding quarantine failure/);
 assert.equal(files.size,1);assert.equal((await call('')).items[0].state,'ready');assert.equal(await receive(activeAgain.address,committed),false);
 let preserved=(await call('')).items[0];assert.deepEqual(await call('/items/'+preserved.id+'/file'),committed);await call('/items/'+preserved.id+'/discard',{confirm:true});
 const unreadable=new TextEncoder().encode('committed ready and read uncertainty');
 readyCommitThrows=true;readThrows=true;await assert.rejects(()=>receive(activeAgain.address,unreadable),/Temporary forwarding quarantine failure/);
 assert.equal(files.size,1);assert.equal((await call('')).items[0].state,'ready');assert.equal(await receive(activeAgain.address,unreadable),false);
 preserved=(await call('')).items[0];assert.deepEqual(await call('/items/'+preserved.id+'/file'),unreadable);await call('/items/'+preserved.id+'/discard',{confirm:true});
 env.FILES.put=async(...args)=>{await put(...args);run('UPDATE mail_forward_addresses SET active=0 WHERE workspace_id=?',ws)};
 discardCommitThrows=true;await assert.rejects(()=>receive(activeAgain.address,new TextEncoder().encode('discard CAS response lost')),/Temporary forwarding quarantine failure/);
 assert.equal(files.size,1);preserved=(await call('')).items[0];assert.equal(preserved.state,'discarding');await call('/items/'+preserved.id+'/discard',{confirm:true});assert.equal(files.size,0);
 env.FILES.put=put;const finalAlias=await call('/address',{action:'rotate',revision:activeAgain.revision,confirm:true});
 const daily=first("SELECT messages FROM mail_forward_daily WHERE scope=?", 'w:'+ws);assert.equal(daily.messages,6);
 for(let i=0;i<14;i++)assert.equal(await receive(finalAlias.address,new TextEncoder().encode('synthetic '+i)),false);
 assert.equal(await receive(finalAlias.address,new TextEncoder().encode('over daily limit')),true);
 assert.equal(first("SELECT messages FROM mail_forward_daily WHERE scope=?", 'w:'+ws).messages,20);
 run('DELETE FROM sessions WHERE user_id=?',owner);await call('',null,403);
 db.close();
});
