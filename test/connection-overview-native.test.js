import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
test('native connection overview returns only cabinet-local saved metadata, excludes expired/disabled grants and all pilot secrets',{timeout:90000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'connection-overview'},r2Buckets:{FILES:'connection-overview'},host:'127.0.0.1',port:0}));
 try{
 const DB=await mf.getD1Database('DB'),FILES=await mf.getR2Bucket('FILES'),origin='http://127.0.0.1:8184',secret='synthetic-connection-overview-12345',password='Synthetic-connect-456',env={DB,FILES,BOOTSTRAP_SECRET:secret,TOKEN_ENCRYPTION_KEY:'synthetic-encryption-key-1234567890',ANAF_ETRANSPORT_ENABLED:'true'};
 for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await DB.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8')).map(q=>DB.prepare(q)));
 let i=0;const call=async(path,{cookie,body,code=200}={})=>{const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++i)};if(cookie)headers.Cookie=cookie;if(body)headers['Content-Type']='application/json';const r=await worker.fetch(new Request(origin+'/api'+path,{method:body?'POST':'GET',headers,body:body?JSON.stringify(body):undefined}),env);assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return r};
 const j=async(path,p)=>(await call(path,p)).json(),session=r=>r.headers.get('set-cookie').split(';')[0];
 const owner=session(await call('/setup',{body:{workspace:'Demo',name:'Owner Demo',username:'overview-owner',email:'overview@example.invalid',secret,password}}));const peer=session(await call('/register',{body:{username:'overview-peer',workspace:'Other',name:'Other',password,password_confirmation:password,pilot_ack:true}}));
 const c=(await j('/clients',{cookie:owner,body:{name:'Fictiv A',cui:'12345678'},code:201})).client,other=(await j('/clients',{cookie:peer,body:{name:'Fictiv B',cui:'12345679'},code:201})).client;
 const me=(await j('/me',{cookie:owner})).user,pm=(await j('/me',{cookie:peer})).user;
 const run=(q,...a)=>DB.prepare(q).bind(...a).run();
 await run("INSERT INTO external_connections(workspace_id,client_id,provider,encrypted,revision,state) VALUES(?,?,?,?,?,'verified')",me.workspace_id,c.id,'fgo','DO-NOT-EXPOSE-SECRET','rev1');
 await run("INSERT INTO external_connections(workspace_id,client_id,provider,encrypted,revision,state) VALUES(?,?,?,?,?,'configured')",pm.workspace_id,other.id,'oblio','FOREIGN-SECRET','rev2');
 await run("INSERT INTO anaf_transport_apps(workspace_id,revision,encrypted) VALUES(?,?,?)",me.workspace_id,'transport-r1','TRANSPORT-SECRET');
 await run("INSERT INTO anaf_transport_grants(workspace_id,client_id,app_revision,company_cui,environment,encrypted,state) VALUES(?,?,?,?,?,?,'ready')",me.workspace_id,c.id,'transport-r1',c.cui,'test','TOKEN-SECRET');
 const now=Math.floor(Date.now()/1000);await run("INSERT INTO sorted_bridge_links(id,workspace_id,client_id,owner_id,code_expires,token_hash,token_expires,state) VALUES(?,?,?,?,?,?,?,'connected')",'link-one',me.workspace_id,c.id,me.id,now-1,'hash-one',now+3600);
 const r=await j('/integrations/status',{cookie:owner});assert.deepEqual(r.savedConnections.map(x=>x.provider).sort(),['etransport','fgo','sorted']);assert.ok(r.savedConnections.every(x=>x.client_id===c.id));assert.ok(r.savedConnections.find(x=>x.provider==='sorted').real_enabled===false);
 assert.doesNotMatch(JSON.stringify(r),/DO-NOT-EXPOSE|FOREIGN|TOKEN-SECRET|TRANSPORT-SECRET|hash-one|Fictiv B/);
 await run("UPDATE sorted_bridge_links SET token_expires=? WHERE id='link-one'",now-1);
 env.ANAF_ETRANSPORT_ENABLED='false';assert.deepEqual((await j('/integrations/status',{cookie:owner})).savedConnections.map(x=>x.provider),['fgo']);
 assert.deepEqual((await j('/integrations/status',{cookie:peer})).savedConnections,[]);await call('/integrations/status',{code:401});
 }finally{await mf.dispose()}
});
