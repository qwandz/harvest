import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,readdirSync} from 'node:fs';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {unstable_splitSqlQuery} from 'wrangler';import {createHash} from 'node:crypto';
import worker from '../src/worker.js';import {validateConfidentialBundle,validateSecretFields,validCnpChecksum,validIbanChecksum} from '../src/client-confidential.js';
const original=Buffer.from([80,75,3,4,6,8,10,12]),source={filename:'source-synthetic.docx',sha256:createHash('sha256').update(original).digest('hex'),base64:original.toString('base64'),paragraph_count:4,unassigned:[{index:0,text:'Section synthetic'},{index:3,text:''}]};
const fields={cnps:['0000000000000'],ibans:['RO00TEST0000000000000000'],phones:['+00 123 456 7890123'],notes:'SYNTHETIC_PRIVATE_MARKER'};
const pack={version:1,source,rows:[{name:'Firma A',cui:'12345678',fields,lines:[{index:1,text:'SYNTHETIC_PRIVATE_MARKER'}]},{name:'Firma B',cui:'12345679',fields:{cnps:[],ibans:[],phones:[],notes:''},lines:[{index:2,text:'Synthetic record B'}]}]};
test('bundle requires complete non-overlapping original paragraphs and exact fields; check digits never discard source',()=>{
 assert.equal(validateConfidentialBundle(pack).rows.length,2);assert.throws(()=>validateConfidentialBundle({...pack,source:{...source,paragraph_count:5}}));assert.throws(()=>validateConfidentialBundle({...pack,rows:[pack.rows[0],{...pack.rows[1],lines:[{index:1,text:'duplicate'}]}]}));assert.throws(()=>validateSecretFields({...fields,cnps:['123']}));assert.equal(validCnpChecksum('0000000000000'),true);assert.equal(validIbanChecksum('RO00TEST0000000000000000'),false);
});
test('encrypted owner-only source/record import atomic and exact, masked overview, CAS edits, retained original and audit without values',{timeout:90000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'private-client-test'},r2Buckets:{FILES:'private-client-test'},host:'127.0.0.1',port:0}));
 try{
 const DB=await mf.getD1Database('DB'),FILES=await mf.getR2Bucket('FILES'),origin='http://127.0.0.1:8184',secret='synthetic-private-source-12345',password='Synthetic-private-456',env={DB,FILES,BOOTSTRAP_SECRET:secret,TOKEN_ENCRYPTION_KEY:'synthetic-encryption-key-1234567890'};
 for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await DB.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8')).map(q=>DB.prepare(q)));
 let i=0;const call=async(path,{cookie,body,code=200}={})=>{const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++i)};if(cookie)headers.Cookie=cookie;if(body)headers['Content-Type']='application/json';const r=await worker.fetch(new Request(origin+'/api'+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined}),env);assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return r};
 const j=async(path,p)=>(await call(path,p)).json(),session=r=>r.headers.get('set-cookie').split(';')[0],base='/client-confidential';
 const owner=session(await call('/setup',{body:{workspace:'Demo',name:'Owner Demo',username:'private-owner',email:'private@example.invalid',secret,password}}));const peer=session(await call('/register',{body:{username:'private-peer',workspace:'Other',name:'Other',password,password_confirmation:password,pilot_ack:true}}));
 const a=(await j('/clients',{cookie:owner,body:{name:'Firma A',cui:'12345678',email:'fixture@example.invalid'},code:201})).client;await j('/clients',{cookie:owner,body:{name:'Firma B',cui:'12345679'},code:201});
 await call(base,{cookie:peer,code:403});const peerId=(await j('/me',{cookie:peer})).user.workspace_id;await DB.prepare("UPDATE workspaces SET access_mode='private' WHERE id=?").bind(peerId).run();
 await call(base+'/import',{cookie:owner,body:{confirm:true,bundle:{...pack,rows:[pack.rows[0],{...pack.rows[1],name:'Other'}]}},code:409});assert.deepEqual((await j(base,{cookie:owner})).records,[]);
 const created=await j(base+'/import',{cookie:owner,body:{confirm:true,bundle:pack},code:201});assert.equal(created.imported,2);assert.equal(created.paragraph_count,4);assert.equal(created.cnps,1);assert.equal(created.ibans,1);
 const overview=await j(base,{cookie:owner});assert.equal(overview.records.length,2);assert.doesNotMatch(JSON.stringify(overview),/SYNTHETIC_PRIVATE_MARKER|0000000000000|RO00TEST/);
 const cipher=await DB.prepare('SELECT encrypted FROM client_confidential WHERE client_id=?').bind(a.id).first();assert.doesNotMatch(cipher.encrypted,/SYNTHETIC_PRIVATE_MARKER|0000000000000|RO00TEST/);
 assert.deepEqual((await j(base,{cookie:peer})).records,[]);await call(base+'/reveal',{cookie:peer,body:{confirm:true,client_id:a.id},code:404});await call(base+'/source',{cookie:peer,body:{confirm:true,source_id:created.source_id},code:404});await call(base,{code:401});
 const details=await j(base+'/reveal',{cookie:owner,body:{confirm:true,client_id:a.id}});assert.deepEqual(details.data.fields,fields);assert.deepEqual(details.data.lines,pack.rows[0].lines);
 const saved=await j(base+'/source',{cookie:owner,body:{confirm:true,source_id:created.source_id}});assert.deepEqual(saved.source,source);
 await call(base+'/import',{cookie:owner,body:{confirm:true,bundle:pack},code:409});
 await call(base+'/edit',{cookie:owner,body:{confirm:true,client_id:a.id,revision:'stale',fields},code:400});
 await j(base+'/edit',{cookie:owner,body:{confirm:true,client_id:a.id,revision:details.revision,fields:{...fields,notes:'updated synthetic'}}});
 const updated=await j(base+'/reveal',{cookie:owner,body:{confirm:true,client_id:a.id}});assert.equal(updated.data.fields.notes,'updated synthetic');assert.deepEqual(updated.data.lines,details.data.lines);
 const audit=await DB.prepare('SELECT action,detail FROM audit').all();assert.doesNotMatch(JSON.stringify(audit),/SYNTHETIC_PRIVATE_MARKER|0000000000000|RO00TEST|updated synthetic/);
 const invite=await j('/invite',{cookie:owner,body:{client_id:a.id}});const code=new URL(invite.link).hash.split('=')[1];const portal=session(await call('/invite/redeem',{body:{code,username:'private-portal',name:'Portal',password}}));await call(base,{cookie:portal,code:403});await call(base+'/reveal',{cookie:portal,body:{confirm:true,client_id:a.id},code:403});
 assert.doesNotMatch(JSON.stringify(await j('/clients',{cookie:portal})),/SYNTHETIC_PRIVATE_MARKER|0000000000000|RO00TEST/);
 // Erasing one firm's file keeps the import that another firm still uses; the last one takes the import with it.
 const erase=(cookie,client_id,code=200)=>j('/personal-data/erase-confidential',{cookie,body:{confirm:true,client_id},code}),count=async t=>(await DB.prepare('SELECT count(*) n FROM '+t).first()).n;
 const other=(await DB.prepare('SELECT client_id FROM client_confidential WHERE client_id!=?').bind(a.id).first()).client_id;
 await erase(peer,a.id,404);await erase(portal,a.id,403);assert.equal(await count('client_confidential'),2);
 assert.deepEqual(await erase(owner,a.id),{ok:true,source_shared_with:1});assert.deepEqual([await count('client_confidential'),await count('client_source_bundles')],[1,1]);
 assert.deepEqual((await j(base+'/reveal',{cookie:owner,body:{confirm:true,client_id:a.id}})).data.fields.cnps,[]);await erase(owner,a.id,404);
 assert.deepEqual(await erase(owner,other),{ok:true,source_shared_with:0});assert.deepEqual([await count('client_confidential'),await count('client_source_bundles')],[0,0]);
 assert.equal((await DB.prepare("SELECT count(*) n FROM audit WHERE action='personal_data.confidential_erased'").first()).n,2);
 }finally{await mf.dispose()}
});
