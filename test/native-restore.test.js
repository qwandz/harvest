// Local Workerd/Miniflare persistence rehearsal. Never reads existing state or invokes a remote provider.
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,rmSync,readFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import worker from '../src/worker.js';
test('local Workerd D1 and R2 persistence restores original and immutable journal history',{timeout:60000},async()=>{
const dir=mkdtempSync(join(tmpdir(),'harvest-native-synthetic-'));
const source=join(dir,'source'),dest=join(dir,'restored');
process.env.WRANGLER_SEND_METRICS='false';process.env.WRANGLER_LOG_PATH=join(dir,'wrangler.log');
const {unstable_splitSqlQuery}=await import('wrangler');
const sha=b=>createHash('sha256').update(b).digest('hex');
const base='http://127.0.0.1:8125', password='Synthetic-restore-password-42', secret='synthetic-bootstrap-secret-42';
let mf,env,db,files;
async function open(root){
 mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'restore-fixture-db'},r2Buckets:{FILES:'restore-fixture-bucket'},resourcePersistencePath:root,host:'127.0.0.1',port:0}));
 db=await mf.getD1Database('DB');files=await mf.getR2Bucket('FILES');env={DB:db,FILES:files,TOKEN_ENCRYPTION_KEY:'synthetic_'.repeat(5),BOOTSTRAP_SECRET:secret};
}
async function api(path,{method='GET',body,cookie,code=200}={}){
 const headers={Origin:base};if(cookie)headers.Cookie=cookie;if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body)}
 const r=await worker.fetch(new Request(base+'/api'+path,{method,headers,body}),env);assert.equal(r.status,code,await r.clone().text());return r;
}
const post=(path,body,cookie,code=200)=>api(path,{method:'POST',body,cookie,code});
const session=r=>r.headers.get('set-cookie').split(';')[0];
const login=async username=>session(await post('/login',{username,password}));
try{
 await open(source);
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort()){const stmts=unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));try{await db.batch(stmts.map(s=>db.prepare(s)))}catch(e){throw new Error(name+': '+e.message)}}
 const owner=session(await post('/setup',{workspace:'Synthetic restore',name:'Test Owner',username:'restoreowner',email:'owner@example.invalid',secret,password}));
 const peer=session(await post('/register',{workspace:'Synthetic peer',name:'Other Owner',username:'restorepeer',password,password_confirmation:password,pilot_ack:true}));
 const client=(await (await post('/clients',{name:'Synthetic client',cui:'12345678'},owner,201)).json()).client;
 const form=new FormData(),bytes=Buffer.from('%PDF-1.4\nSynthetic document only\n%%EOF\n');form.set('file',new File([bytes],'synthetic.pdf',{type:'application/pdf'}));form.set('client_id',client.id);form.set('kind','other');form.set('period','2026-12');
 await post('/documents',form,owner,201);
 const doc=await db.prepare('SELECT id,object_key,sha256 FROM documents WHERE client_id=?').bind(client.id).first();
 assert.equal(doc.sha256,sha(bytes));
 const obj=await files.get(doc.object_key);assert.equal(sha(Buffer.from(await obj.arrayBuffer())),doc.sha256);assert.equal((await files.list()).objects.length,1);
 const acc=async(code,name)=>(await (await post('/work-accounts',{client:client.id,code,name,classification:'',confirm:true},owner,201)).json()).account;
 const one=await acc('A01','Debit'),two=await acc('A02','Credit');
 const input={client:client.id,entry_date:'2026-12-01',description:'Synthetic draft',lines:[{account_id:one.id,account_revision:one.revision,side:'debit',amount:'12.34'},{account_id:two.id,account_revision:two.revision,side:'credit',amount:'12.34'}],confirm:true};
 let draft=(await (await post('/journal-drafts',input,owner,201)).json()).draft;
 draft=(await (await api('/journal-drafts/'+draft.id,{method:'PATCH',body:{entry_date:input.entry_date,lines:input.lines,confirm:true,description:'Before backup',revision:draft.revision},cookie:owner})).json()).draft;
 const snapshot=await db.prepare("SELECT name, type, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all();
 const prior=await db.prepare('SELECT * FROM journal_draft_versions ORDER BY version_no').all();
 assert.equal(prior.results.length,2);
 await mf.dispose();mf=null;
 cpSync(source,dest,{recursive:true});rmSync(source,{recursive:true,force:true});
 await open(dest);
 assert.deepEqual((await db.prepare("SELECT name, type, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY name").all()).results,snapshot.results);
 assert.deepEqual((await db.prepare('PRAGMA foreign_key_check').all()).results,[]);
 assert.deepEqual((await db.prepare('SELECT * FROM journal_draft_versions ORDER BY version_no').all()).results,prior.results);
 const restoredOwner=await login('restoreowner'),restoredPeer=await login('restorepeer');
 const original=await api('/documents/'+doc.id+'/file',{cookie:restoredOwner});assert.equal(sha(Buffer.from(await original.arrayBuffer())),doc.sha256);
 await api('/documents/'+doc.id+'/file',{cookie:restoredPeer,code:404});
 await api('/journal-drafts/'+draft.id+'/history',{cookie:restoredPeer,code:404});
 const h=await (await api('/journal-drafts/'+draft.id+'/history',{cookie:restoredOwner})).json();assert.equal(h.versions.length,2);assert.equal(h.versions[0].description,'Before backup');
 let denied=false;try{await db.prepare('DELETE FROM journal_draft_versions WHERE draft_id=?').bind(draft.id).run()}catch(e){denied=e.message.includes('journal_version_immutable')}assert(denied);
 await api('/journal-drafts/'+draft.id,{method:'PATCH',body:{entry_date:input.entry_date,lines:input.lines,confirm:true,description:'Stale',revision:crypto.randomUUID()},cookie:restoredOwner,code:409});
 await api('/journal-drafts/'+draft.id,{method:'PATCH',body:{entry_date:input.entry_date,lines:input.lines,confirm:true,description:'After restore',revision:draft.revision},cookie:restoredOwner});
 assert.equal((await (await api('/journal-drafts/'+draft.id+'/history',{cookie:restoredOwner})).json()).versions.length,3);
 console.log('Native Workerd local D1+R2 persistence restored into a different directory. All migrations/schema preserved, actual uploaded document hash/tenant isolation, historical draft/CAS/immutable trigger verified after restoring. No live data.');
}finally{if(mf)await mf.dispose();rmSync(dir,{recursive:true,force:true})}
});
