import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
const sha=x=>createHash('sha256').update(x).digest('hex');
const utf=x=>new TextEncoder().encode(x);
const pdf=utf('%PDF-1.4\nSYNTHETIC MAIL ATTACHMENT\n%%EOF');
const graphPdf=utf('%PDF-1.4\nSYNTHETIC GRAPH ATTACHMENT\n%%EOF');
const xml=readFileSync(new URL('./sample-invoice.xml',import.meta.url));
const emlSource=sha('synthetic local EML declaration not stored');
const password='Synthetic-mail-inbox-password-42';
const base='/mail-inbox';
const graph='/mail-graph';
function multipart(client,{bytes=pdf,name='Synthetic.pdf',mime='application/pdf',period='2026-12',kind='receipt',source=emlSource,attachmentHash=sha(bytes),...over}={}){
 const f=new FormData();
 const fields={client_id:client,kind,period,confirm:'on',source_sha256:source,attachment_sha256:attachmentHash,part_index:'1',part_mime:mime,part_encoding:'decoded_local',...over};
 for(const [k,v] of Object.entries(fields))f.append(k,v);
 f.append('attachment',new File([bytes],name,{type:mime}));
 return f;
}
test('actual worker native D1/R2 mailbox filing: strict tenant scope, declared provenance, duplicate-safe and revocation rollback',{timeout:90000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'mail-inbox-worker-synthetic'},r2Buckets:{FILES:'mail-inbox-worker-bucket'},host:'127.0.0.1',port:0}));
 const originalFetch=globalThis.fetch;
 try{
  const db=await mf.getD1Database('DB'),bucket=await mf.getR2Bucket('FILES'),origin='https://harvest.example.invalid';
  const tenant=randomUUID(),app=randomUUID(),subject=randomUUID();
  const env={DB:db,FILES:bucket,BOOTSTRAP_SECRET:'synthetic-inbox-bootstrap-only-12345',GRAPH_TENANT_ID:tenant,GRAPH_APP_ID:app,GRAPH_APP_SECRET:'synthetic-app-secret-no-network',GRAPH_REDIRECT_URI:origin+'/api/mail-graph/callback',MAIL_TOKEN_ENCRYPTION_KEY:'synthetic-mail-token-key-no-production-12345'};
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  const first=(s,...args)=>db.prepare(s).bind(...args).first(),all=async(s,...args)=>(await db.prepare(s).bind(...args).all()).results;
  let req=0;
  const call=async(path,{method='GET',body,cookie,code=200}={})=>{
   const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++req)};
   if(cookie)headers.Cookie=cookie;
   if(body!==undefined&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);
   assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return r;
  };
  const post=(path,body,cookie,code=200)=>call(path,{method:'POST',body,cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0];
  const owner=session(await post('/setup',{workspace:'Synthetic inbox owner',name:'Owner',username:'mailinboxowner',email:'inbox-owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password}));
  const peer=session(await post('/register',{workspace:'Synthetic peer inbox',name:'Peer',username:'mailinboxpeer',password,password_confirmation:password,pilot_ack:true}));
  const add=async(cookie,name,cui)=>(await(await post('/clients',{name,cui},cookie,201)).json()).client;
  const a=await add(owner,'Synthetic A','12345678'),b=await add(owner,'Synthetic B','23456789'),foreign=await add(peer,'Synthetic foreign','12345678');
  const invite=(await(await post('/invite',{client_id:a.id,email:'inbox-client@example.invalid'},owner)).json());
  const client=session(await post('/invite/redeem',{code:new URL(invite.link).hash.split('=')[1],username:'mailinboxclient',name:'Client',password}));
  const team=(await(await post('/team/invite',{email:'inbox-staff@example.invalid',client_ids:[a.id],confirm:true},owner,201)).json());
  const staff=session(await post('/team/redeem',{code:new URL(team.link).hash.split('=')[1],username:'mailinboxstaff',name:'Staff',password,password_confirmation:password}));
  const counts=async()=>({documents:(await first('SELECT count(*) n FROM documents')).n,provenance:(await first('SELECT count(*) n FROM mail_intake_provenance')).n,audit:(await first("SELECT count(*) n FROM audit WHERE action='mail.filed'")).n,objects:(await bucket.list()).objects.length});
  const empty={documents:0,provenance:0,audit:0,objects:0};
  await call(base+'?client='+a.id,{code:401});await call(base+'?client='+a.id,{cookie:client,code:403});await call(base+'?client='+a.id,{cookie:staff,code:403});await call(base+'?client='+a.id,{cookie:peer,code:404});
  await post(base+'/file-eml',multipart(a.id),client,403);
  await post(base+'/file-eml',multipart(a.id),staff,403);
  await post(base+'/file-eml',multipart(a.id),peer,404);
  await post(base+'/file-eml',multipart(foreign.id),owner,404);
  assert.deepEqual(await counts(),empty);
  await post(base+'/file-eml',multipart(a.id,{attachmentHash:'0'.repeat(64)}),owner,400);
  await post(base+'/file-eml',multipart(a.id,{mime:'image/png'}),owner,400);
  await post(base+'/file-eml',multipart(a.id,{name:'active.pdf',bytes:utf('<html>synthetic</html>')}),owner,400);
  await post(base+'/file-eml',multipart(a.id,{part_encoding:'base64'}),owner,400);
  await post(base+'/file-eml',multipart(a.id,{sender:'private-sender@example.invalid'}),owner,400);
  const oversize=new Uint8Array(5_242_881);oversize.set(pdf);await post(base+'/file-eml',multipart(a.id,{bytes:oversize}),owner,400);
  await post(base+'/file-eml',multipart(a.id,{bytes:xml,name:'Synthetic.xml',mime:'application/xml',kind:'receipt'}),owner,400);
  await post(base+'/file-eml',multipart(b.id,{bytes:xml,name:'Synthetic.xml',mime:'application/xml',kind:'invoice'}),owner,400);
  await post(base+'/file-eml',multipart(a.id,{bytes:utf('<svg/>'),name:'Synthetic.xml',mime:'application/xml',kind:'invoice'}),owner,422);
  assert.deepEqual(await counts(),empty);
  const filed=await(await post(base+'/file-eml',multipart(a.id),owner,201)).json();assert.equal(filed.duplicate,false);
  const doc=await first('SELECT * FROM documents WHERE id=?',filed.id),prov=await first('SELECT * FROM mail_intake_provenance WHERE document_id=?',filed.id);
  assert.equal(doc.client_id,a.id);assert.equal(doc.kind,'receipt');assert.equal(doc.status,'review');assert.equal(doc.intake_period,'2026-12');assert.equal(doc.source,'upload');assert.equal(doc.sha256,sha(pdf));assert.equal(doc.raw_text,'');
  assert.equal(doc.object_key,doc.workspace_id+'/'+a.id+'/'+doc.id);
  const object=await bucket.get(doc.object_key);assert.deepEqual(new Uint8Array(await object.arrayBuffer()),pdf);
  assert.equal(prov.source_type,'eml');assert.equal(prov.verification,'declared');assert.equal(prov.source_sha256,emlSource);assert.equal(prov.message_sha256,emlSource);assert.equal(prov.attachment_sha256,sha(pdf));assert.equal(prov.source_name_hash,sha('Synthetic.pdf'));assert.equal(prov.part_index,1);assert.equal(prov.part_mime,'application/pdf');assert.equal(prov.part_encoding,'decoded_local');
  const logs=await all("SELECT workspace_id,user_id,target,detail FROM audit WHERE action='mail.filed'");assert.equal(logs.length,1);assert.equal(logs[0].workspace_id,doc.workspace_id);assert.equal(logs[0].user_id,doc.uploader);assert.equal(logs[0].target,prov.id);assert.equal(logs[0].detail,'');
  const list=await(await call(base+'?client='+a.id,{cookie:owner})).json();assert.equal(list.rows.length,1);assert.equal(list.rows[0].document_id,filed.id);assert.equal(list.rows[0].status,'review');assert.equal((await(await call(base+'?client='+b.id,{cookie:owner})).json()).rows.length,0);
  assert.equal((await bucket.list()).objects.length,1);assert.deepEqual(await counts(),{documents:1,provenance:1,audit:1,objects:1});
  const dup=await(await post(base+'/file-eml',multipart(a.id,{period:'2027-01',kind:'invoice',name:'Another.pdf',source:'1'.repeat(64)}),owner)).json();assert.deepEqual(dup,{id:filed.id,duplicate:true});
  assert.equal((await first('SELECT intake_period,kind FROM documents WHERE id=?',filed.id)).intake_period,'2026-12');assert.equal((await first('SELECT kind FROM documents WHERE id=?',filed.id)).kind,'receipt');assert.deepEqual(await counts(),{documents:1,provenance:1,audit:1,objects:1});
  // Actual Graph worker route, synthetic fixed-host OAuth and file data only.
  const calls=[],graphMeta={'@odata.type':'#microsoft.graph.fileAttachment',id:'attachment==',name:'Graph synthetic.pdf',contentType:'application/pdf',size:graphPdf.length,isInline:false};let challenge='';
  globalThis.fetch=async(input,options={})=>{
   const z=new URL(typeof input==='string'||input instanceof URL?input:input.url);
   if(z.hostname==='login.microsoftonline.com'||z.hostname==='graph.microsoft.com'){
    calls.push(z.pathname);assert.equal(options.redirect,'error');
    if(z.hostname==='login.microsoftonline.com'){
     assert.equal(z.pathname,'/'+tenant+'/oauth2/v2.0/token');assert.equal(options.body.get('grant_type'),'authorization_code');assert.equal(options.body.get('redirect_uri'),env.GRAPH_REDIRECT_URI);
     const verifier=options.body.get('code_verifier');assert.equal(Buffer.from(await crypto.subtle.digest('SHA-256',utf(verifier))).toString('base64url'),challenge);
     return Response.json({access_token:'synthetic-graph-token-never-real',token_type:'Bearer',scope:'Mail.Read User.Read',expires_in:3600});
    }
    assert.equal(options.headers.Authorization,'Bearer synthetic-graph-token-never-real');
    if(z.pathname==='/v1.0/me')return Response.json({id:subject,userType:'Member'});
    if(z.pathname.endsWith('/$value'))return new Response(graphPdf);
    if(z.pathname.includes('/attachments/'))return Response.json(graphMeta);
    throw Error('Unexpected synthetic Graph path: '+z.pathname);
   }
   // Miniflare's local test transport may use fetch. Never allow live web traffic.
   assert.ok(['localhost','127.0.0.1','[::1]'].includes(z.hostname),'Unexpected external request: '+z.hostname);
   return originalFetch(input,options);
  };
  const auth=await(await post(graph+'/connect',{confirm:true},owner)).json();const authURL=new URL(auth.authorization_url);challenge=authURL.searchParams.get('code_challenge');
  const state=authURL.searchParams.get('state');await call(graph+'/callback?'+new URLSearchParams({state,code:'synthetic-auth-code'}),{cookie:owner,code:303});
  const connected=await(await call(graph+'/status',{cookie:owner})).json();assert.equal(connected.connected,true);
  const graphBody={client_id:a.id,kind:'receipt',period:'2026-12',confirm:true,message_id:'message==',attachment_id:'attachment==',connection_revision:connected.connection.revision};
  const graphFiled=await(await post(base+'/file-graph',graphBody,owner,201)).json();
  const gp=await first('SELECT * FROM mail_intake_provenance WHERE document_id=?',graphFiled.id);assert.equal(gp.source_type,'graph');assert.equal(gp.verification,'provider_observed');assert.equal(gp.attachment_sha256,sha(graphPdf));assert.equal(gp.part_index,null);assert.equal(gp.part_encoding,null);
  const gd=await first('SELECT * FROM documents WHERE id=?',graphFiled.id);assert.equal(gd.status,'review');assert.deepEqual(new Uint8Array(await(await bucket.get(gd.object_key)).arrayBuffer()),graphPdf);
  assert.ok(calls.some(x=>x.endsWith('/$value')));assert.deepEqual(await counts(),{documents:2,provenance:2,audit:2,objects:2});
  globalThis.fetch=originalFetch;
  // Remove the live owner session at the moment storage succeeds. The exact
  // guarded D1 insert must not happen, and unlinked bytes must be cleaned.
  let attemptedKey=null,removedKey=null;
  env.FILES={get:key=>bucket.get(key),head:key=>bucket.head(key),list:opts=>bucket.list(opts),put:async(key,bytes,opts)=>{attemptedKey=key;const result=await bucket.put(key,bytes,opts);await db.prepare('DELETE FROM sessions WHERE hash=?').bind(sha(owner.split('=')[1])).run();return result},delete:async key=>{removedKey=key;return bucket.delete(key)}};
  await post(base+'/file-eml',multipart(a.id,{bytes:utf('%PDF-1.4\nsynthetic revoked owner'),name:'Revoked.pdf'}),owner,409);
  assert.ok(attemptedKey);assert.equal(removedKey,attemptedKey);assert.equal(await bucket.get(attemptedKey),null);
  assert.deepEqual(await counts(),{documents:2,provenance:2,audit:2,objects:2});
  await call(base+'?client='+a.id,{cookie:owner,code:401});
 }finally{globalThis.fetch=originalFetch;await mf.dispose()}
});
