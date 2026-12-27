import test from 'node:test';
import assert from 'node:assert/strict';
import {generateKeyPairSync,createHash,verify} from 'node:crypto';
import {validateRequest,mailtoRequest,sendIntegrationRelay,INTEGRATION_RECIPIENT} from '../src/integration-requests.js';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';
const input={software:'CIEL',version:'V7',name:'Test',email:'test@example.invalid',purpose:'Export în contabilitate',description:'Solicitare de test',confirm:true};
test('named products, other software, explicit consent and safe addressed email draft',()=>{
 const p=validateRequest(input);assert.equal(p.software,'CIEL');assert.equal(validateRequest({...input,software:'Alt software',other:'Custom ERP'}).software,'Custom ERP');
 assert.throws(()=>validateRequest({...input,confirm:false}));assert.throws(()=>validateRequest({...input,software:'Alt software'}));assert.match(mailtoRequest('test',p),new RegExp('^mailto:'+INTEGRATION_RECIPIENT.replace('.','\\.')+'\\?'));
 assert(!mailtoRequest('test',p).includes('password'));
});
test('relay only forwards to fixed Sorted HTTPS endpoint with verified public-key fingerprint and signed body',async()=>{
 const {privateKey,publicKey}=generateKeyPairSync('ec',{namedCurve:'prime256v1'}),env={HARVEST_RELAY_PRIVATE_KEY:privateKey.export({format:'der',type:'pkcs8'}).toString('base64'),HARVEST_RELAY_PUBLIC_KEY:publicKey.export({format:'der',type:'spki'}).toString('base64')};
 const fingerprint=createHash('sha256').update(env.HARVEST_RELAY_PUBLIC_KEY).digest('hex');let posts=0;
 const result=await sendIntegrationRelay(env,'example',validateRequest(input),{fetcher:async(url,opts)=>{assert.equal(url,'https://sorted.works/api/harvest-integration');assert.equal(opts.redirect,'error');if(opts.method==='GET')return Response.json({ready:true,fingerprint});
 posts++;const body=JSON.parse(opts.body);assert.equal(body.email,input.email);assert(!('recipient' in body));assert(verify('sha256',Buffer.from(opts.headers['X-Harvest-Timestamp']+'\n'+opts.body),{key:publicKey,dsaEncoding:'ieee-p1363'},Buffer.from(opts.headers['X-Harvest-Signature'],'base64')));return Response.json({accepted:true})}});
 assert.equal(result,true);assert.equal(posts,1);
 assert.equal(await sendIntegrationRelay(env,'example',validateRequest(input),{fetcher:async(url,opts)=>{assert.equal(opts.method,'GET');return Response.json({ready:true,fingerprint:'wrong'})}}),false);
});
function adapter(db){return{prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}}
test('request persists encrypted, sender-specific access, idempotency and rate limits, pending mailto fallback',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(x=>x.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 db.exec("INSERT INTO workspaces(id,name) VALUES('w','W'); INSERT INTO clients(id,workspace_id,name,cui) VALUES('c','w','C','12345')");
 for(const [id,role,client,char] of [['a','accountant',null,'a'],['b','client','c','b']]){db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash,username) VALUES(?,?,?,?,?,?,?,?)').run(id,'w',client,id+'@example.invalid',id,role,'unused',id+'test');const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600)}
 const env={DB:adapter(db),TOKEN_ENCRYPTION_KEY:'synthetic_'.repeat(5)},base='https://demo.example';
 const call=async(path='',body=null,char='a',status=200)=>{const res=await worker.fetch(new Request(base+'/api/integration-requests'+path,{method:body?'POST':'GET',headers:{Origin:base,Cookie:'harvest_session='+char.repeat(64),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env);assert.equal(res.status,status,await res.clone().text());return res.json()};
 const body={...input,request_key:crypto.randomUUID()};await call('',{...body,confirm:false},'a',400);
 const r=await call('',body);assert.equal(r.state,'pending');assert.match(r.mailto,/^mailto:adrian@sorted.works/);assert.equal((await call('',body)).id,r.id);
 assert(!db.prepare('SELECT encrypted FROM integration_requests').get().encrypted.includes(input.email));assert.equal((await call('',null,'b')).requests.length,0);await call('/'+r.id+'/draft',null,'b',404);assert.equal((await call('/'+r.id+'/draft')).mailto,r.mailto);
 await call('',{...input,request_key:crypto.randomUUID()});await call('',{...input,request_key:crypto.randomUUID()});await call('',{...input,request_key:crypto.randomUUID()},'a',429);assert.equal((await call()).requests.length,3);assert.equal((await call('',{...input,request_key:crypto.randomUUID()},'b')).state,'pending');db.close();
});
