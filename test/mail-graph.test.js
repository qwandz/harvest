import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {handleMailGraph,fetchMailGraphAttachment} from '../src/mail-graph.js';
test('native D1 Graph OAuth state, PKCE, tenant/owner CAS and bounded mock attachments',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'mail-graph-test'},host:'127.0.0.1',port:0}));
 try{
 const db=await mf.getD1Database('DB'),origin='https://harvest.example.invalid',base='/api/mail-graph',tenant=crypto.randomUUID(),subject=crypto.randomUUID(),app=crypto.randomUUID();
 const env={DB:db,BOOTSTRAP_SECRET:'synthetic-bootstrap-mail-1234567',GRAPH_TENANT_ID:tenant,GRAPH_APP_ID:app,GRAPH_APP_SECRET:'mock-only-secret-123456789',GRAPH_REDIRECT_URI:origin+base+'/callback',MAIL_TOKEN_ENCRYPTION_KEY:'mock-only-mail-key-not-production-123456789'};
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
 const setup=await worker.fetch(new Request(origin+'/api/setup',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify({workspace:'Synthetic mail',name:'Owner',username:'mailmockowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password:'Synthetic-mail-password-42'})}),env);
 assert.equal(setup.status,200);const cookie=setup.headers.get('set-cookie').split(';')[0];
 const u=await db.prepare('SELECT u.id,u.workspace_id,u.role,w.access_mode FROM users u JOIN workspaces w ON w.id=u.workspace_id').first();
 const err=(status,message)=>Object.assign(Error(message),{status}),sha=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof x==='string'?new TextEncoder().encode(x):x)),b=>b.toString(16).padStart(2,'0')).join('');
 const bytes=new TextEncoder().encode('%PDF-synthetic'),meta={'@odata.type':'#microsoft.graph.fileAttachment',id:'attachment==',name:'Synthetic.pdf',contentType:'application/pdf',size:bytes.length,isInline:false};
 let calls=[],challenge='',race=false,nextLink=null;
 const h={accountant:u=>{if(u.role!=='accountant')throw err(403,'owner')},ok:(v,m)=>{if(!v)throw err(400,m)},err,sha,now:()=>Math.floor(Date.now()/1000),uuid:()=>crypto.randomUUID(),tokenFrom:r=>r.headers.get('cookie')?.split('=')[1],
 sql:(e,s,...a)=>e.DB.prepare(s).bind(...a),first:(e,s,...a)=>e.DB.prepare(s).bind(...a).first(),limit:async()=>{},json:(o,status=200)=>Response.json(o,{status}),
 fetcher:async(url,options)=>{
  const z=new URL(url);calls.push(z.pathname);assert.equal(options.redirect,'error');
  if(z.hostname==='login.microsoftonline.com'){
   assert.equal(z.pathname,'/'+tenant+'/oauth2/v2.0/token');const p=options.body;
   assert.equal(p.get('grant_type'),'authorization_code');assert.equal(p.get('client_id'),app);assert.equal(p.get('redirect_uri'),env.GRAPH_REDIRECT_URI);
   const v=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(p.get('code_verifier')));assert.equal(Buffer.from(v).toString('base64url'),challenge);
   return Response.json({access_token:'synthetic-access-token-never-real',token_type:'Bearer',scope:'Mail.Read User.Read',expires_in:3600});
  }
  assert.equal(z.hostname,'graph.microsoft.com');assert.equal(options.headers.Authorization,'Bearer synthetic-access-token-never-real');
  if(z.pathname==='/v1.0/me')return Response.json({id:subject,userType:'Member'});
  if(z.pathname==='/v1.0/me/mailFolders/inbox/messages')return Response.json({value:[{id:'message==',receivedDateTime:'2024-01-01T01:00:00Z',subject:'Synthetic subject',from:{emailAddress:{address:'fake@example.invalid'}},hasAttachments:true}],...(nextLink?{'@odata.nextLink':nextLink}:{})});
  if(z.pathname.endsWith('/attachments'))return Response.json({value:[meta,{...meta,id:'inline==',isInline:true}]});
  if(z.pathname.endsWith('/$value')){if(race)await db.prepare('DELETE FROM mail_graph_connections WHERE owner_id=?').bind(u.id).run();return new Response(bytes)}
  if(z.pathname.includes('/attachments/'))return Response.json(meta);
  throw Error('Unexpected Graph URL');
 }};
 const request=(path,{method='GET',body,session=cookie}={})=>new Request(origin+base+path,{method,headers:{Cookie:session,Origin:origin,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
 async function invoke(path,opts={},code=200,user=u){let r;try{r=await handleMailGraph(request(path,opts),env,user,h)}catch(e){assert.equal(e.status,code,e.message);return null}assert.equal(r.status,code);return r;}
 const initial=await(await invoke('/status')).json();assert.equal(initial.connected,false);assert.equal(initial.configured,true);assert.equal(calls.length,0);
 const connect=async()=>{const a=await(await invoke('/connect',{method:'POST',body:{confirm:true}})).json(),url=new URL(a.authorization_url);assert.equal(url.hostname,'login.microsoftonline.com');assert.equal(url.pathname,'/'+tenant+'/oauth2/v2.0/authorize');assert.equal(url.searchParams.get('code_challenge_method'),'S256');assert.equal(url.searchParams.get('scope'),'https://graph.microsoft.com/Mail.Read https://graph.microsoft.com/User.Read');assert.ok(!a.authorization_url.includes(env.GRAPH_APP_SECRET));challenge=url.searchParams.get('code_challenge');return url.searchParams.get('state')};
 const state=await connect();assert.equal(calls.length,0);
 const cb=await invoke('/callback?'+new URLSearchParams({state,code:'mock-auth-code'}),{},303);assert.equal(cb.headers.get('location'),origin+'/#mail-inbox');assert.equal(cb.headers.get('referrer-policy'),'no-referrer');assert.equal(cb.headers.get('cache-control'),'no-store');
 const oldCalls=calls.length;const replay=await invoke('/callback?'+new URLSearchParams({state,code:'mock-auth-code'}),{},303);assert.ok(replay.headers.get('location').endsWith('-error'));assert.equal(replay.headers.get('referrer-policy'),'no-referrer');assert.equal(replay.headers.get('cache-control'),'no-store');assert.equal(calls.length,oldCalls);
 const connected=await(await invoke('/status')).json(),rev=connected.connection.revision;assert.equal(connected.connection.label,'Cutie profesională conectată');assert.ok(!Object.hasOwn(connected.connection,'mailbox_subject'));assert.ok(!JSON.stringify(connected).includes(subject));
 const stored=await db.prepare('SELECT encrypted FROM mail_graph_connections').first();assert.ok(!stored.encrypted.includes('synthetic-access-token'));
 const listURL='https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?',select='id,receivedDateTime,subject,from,hasAttachments';
 for(const bad of ['https://example.invalid/steal',listURL+new URLSearchParams({'$select':select+',body','$top':'25'}),listURL+'$select='+encodeURIComponent(select)+'&$top=25&$top=1',listURL+new URLSearchParams({'$select':select,'$top':'26'}),listURL+new URLSearchParams({'$top':'25'})]){
  nextLink=bad;const messages=await(await invoke('/messages?connection_revision='+rev)).json();assert.equal(messages.rows[0].subject,'Synthetic subject');assert.equal(messages.next,null);assert.equal(messages.has_more,true);
 }
 nextLink=listURL+new URLSearchParams({'$select':select,'$top':'25','$skip':'25','$orderby':'receivedDateTime desc'});
 const page=await(await invoke('/messages?connection_revision='+rev)).json();assert.ok(page.next);assert.ok(!page.next.includes('graph.microsoft.com'));nextLink=null;
 const paged=await(await invoke('/messages?'+new URLSearchParams({connection_revision:rev,cursor:page.next}))).json();assert.equal(paged.rows.length,1);assert.equal(paged.next,null);
 const att=await(await invoke('/attachments?'+new URLSearchParams({connection_revision:rev,message_id:'message=='}))).json();assert.equal(att.rows[0].eligible,true);assert.equal(att.rows[1].eligible,false);
 const payload={connection_revision:rev,message_id:'message==',attachment_id:'attachment=='};
 const result=await fetchMailGraphAttachment(request('/virtual'),env,u,h,payload);assert.deepEqual(result.bytes,bytes);assert.equal(result.name,meta.name);const guard=result.guard();assert.ok(await h.first(env,'SELECT 1 AS ok WHERE '+guard.sql,...guard.args));
 race=true;await assert.rejects(fetchMailGraphAttachment(request('/virtual'),env,u,h,payload),e=>e.status===409);assert.equal(await h.first(env,'SELECT 1 AS ok WHERE '+guard.sql,...guard.args),null);
 const next=await connect();await invoke('/disconnect',{method:'POST',body:{confirm:true}});const pre=calls.length;const canceled=await invoke('/callback?'+new URLSearchParams({state:next,code:'x'}),{},303);assert.ok(canceled.headers.get('location').endsWith('-error'));assert.equal(calls.length,pre);
 assert.equal((await db.prepare('SELECT count(*) n FROM documents').first()).n,0);
 const aud=await db.prepare("SELECT detail FROM audit WHERE action LIKE 'mail.graph_%'").all();assert.ok(aud.results.every(x=>x.detail===''));
 }finally{await mf.dispose()}
});
