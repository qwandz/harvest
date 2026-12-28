import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {readConnector,connectorCredentials} from '../src/connectors.js';
import worker from '../src/worker.js';
const token='synthetic_api_token',CUI='12345678',today='2026-12-27';
const json=x=>Response.json(x);
test('FGO identity, exact firm and read scope, bounded outgoing list with no writes',async()=>{
 let calls=[];const f=async(url,opts)=>{calls.push(url);assert.equal(opts.method,'GET');assert.equal(opts.redirect,'error');assert.equal(opts.headers['Fgo-Cod-Unic'],CUI);assert.equal(opts.headers.Authorization,'Bearer '+token);if(url.endsWith('/identitate'))return json({data:{drepturi:['facturi:citire']}});assert.match(url,/limit=25/);assert.match(url,/data_emitere_de_la=2026-11-28/);return json({data:[{serie:'FGO',numar:'42',data_emitere:'2026-12-24',valuta:'RON',valoare_totala:121,status:'emisa'}],meta:{pagination:{next_cursor:null}}})};
 const v=await readConnector('fgo',{token},CUI,{preview:true,fetcher:f,today});assert.deepEqual(v.rows,[{reference:'FGO 42',day:'2026-12-24',total:121,currency:'RON',status:'emisa'}]);assert.equal(calls.length,2);
 await assert.rejects(()=>readConnector('fgo',{token},CUI,{fetcher:async()=>json({data:{drepturi:['facturi:emitere']}})}),/facturi:citire/);
});
test('Oblio uses authorization then exact selected company only; strips sensitive data and link',async()=>{
 const urls=[];const f=async(url,opts)=>{urls.push(url);assert.equal(opts.redirect,'error');if(url.endsWith('/authorize/token')){assert.equal(opts.method,'POST');assert.equal(opts.body.get('client_id'),'test@example.invalid');assert.equal(opts.body.get('client_secret'),token);return json({access_token:'synthetic_bearer_token',token_type:'Bearer'})}assert.equal(opts.method,'GET');if(url.endsWith('/companies'))return json({status:200,data:[{cif:'RO'+CUI,company:'Test'},{cif:'99999999',company:'Other'}]});assert.match(url,/cif=RO12345678/);return json({status:200,data:[{seriesName:'TEST',number:'43',issueDate:'2026-12-24',total:'123.45',currency:'RON',draft:'0',canceled:'0',link:'https://example.invalid/private',client:{email:'private@example.invalid'}}]})};
 const v=await readConnector('oblio',{token,email:'test@example.invalid'},CUI,{preview:true,fetcher:f,today});assert.equal(v.rows[0].reference,'TEST 43');assert.equal(v.rows[0].total,123.45);assert(!JSON.stringify(v).includes('private'));assert.equal(urls.length,3);
 await assert.rejects(()=>readConnector('oblio',{token,email:'test@example.invalid'},CUI,{fetcher:async(url)=>url.endsWith('/authorize/token')?json({access_token:'synthetic_bearer_token',token_type:'Bearer'}):json({status:200,data:[{cif:'99999999'}]})}),/nu este autorizat/);
});
test('SmartBill preview respects selected CUI and bearer token and never follows pagination URLs',async()=>{
 const result=await readConnector('smartbill',{token,vatPrefix:true},CUI,{preview:true,fetcher:async(url,opts)=>{assert.equal(url,'https://ws.smartbill.ro/SBORO/api/v3/companies/RO12345678/vat-rates?limit=25');assert.equal(opts.method,'GET');assert.equal(opts.headers.Authorization,'Bearer '+token);return json({items:[{name:'Test',percentage:21,isReverseCharge:false}],pagination:{next:'https://example.invalid'}})}});
 assert.deepEqual(result.rows,[{name:'Test',percentage:21,reverse:false}]);assert.equal(result.more,true);
 assert.throws(()=>connectorCredentials('smartbill',{token:'bad\r\nheader'}));
 await assert.rejects(()=>readConnector('smartbill',{token},CUI,{fetcher:async()=>new Response('SENSITIVE ERROR',{status:401})}),e=>e.httpStatus===401&&!e.message.includes('SENSITIVE'));
});
function adapter(db){return{prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}}
test('connector keys encrypted, per-firm and per-tenant, pilot denied, check/preview/remove',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const env={DB:adapter(db),TOKEN_ENCRYPTION_KEY:'synthetic-'.repeat(5)};
 for(const [id,mode] of [['w','private'],['o','private'],['p','pilot']])db.prepare('INSERT INTO workspaces(id,name,access_mode) VALUES(?,?,?)').run(id,id,mode);
 for(const [id,w] of [['c1','w'],['c2','o'],['c3','p']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,id,CUI);
 for(const [id,w,client,role,char] of [['a','w',null,'accountant','a'],['b','w','c1','client','b'],['c','o',null,'accountant','c'],['d','p',null,'accountant','d']]){
 db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash,username) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,role,'unused',id+'test');const h=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(h,id,Math.floor(Date.now()/1000)+3600);
 }
 const base='https://example.test',call=async(path,body=null,char='a',status=200)=>{const r=await worker.fetch(new Request(base+'/api/connectors'+path,{method:body?'POST':'GET',headers:{Origin:base,Cookie:'harvest_session='+char.repeat(64),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env);assert.equal(r.status,status,await r.clone().text());return r.json()};
 const data={provider:'fgo',client_id:'c1',token,confirm:true};
 await call('/config',data,'b',403);await call('/config',data,'c',404);await call('/config',{...data,client_id:'c3'},'d',403);await call('/config',{...data,confirm:false},'a',400);
 await call('/config',data);assert(!db.prepare('SELECT encrypted FROM external_connections').get().encrypted.includes(token));assert(!JSON.stringify(await call('')).includes(token));assert.deepEqual((await call('',null,'c')).connections,[]);
 await call('/preview',data,'a',409);
 let old=globalThis.fetch;let calls=0;globalThis.fetch=async(url,opts)=>{calls++;assert.match(url,/^https:\/\/api\.fgo\.ro\/v2\//);assert.equal(opts.headers['Fgo-Cod-Unic'],CUI);if(url.endsWith('/identitate'))return json({data:{drepturi:['facturi:citire']}});return json({data:[],meta:{pagination:{next_cursor:null}}})};
 try{assert.equal((await call('/check',{provider:'fgo',client_id:'c1'})).state,'verified');const rateKey=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('fgo|identity-read|'+CUI+'|'+env.TOKEN_ENCRYPTION_KEY))).toString('hex');db.prepare('UPDATE login_attempts SET window=? WHERE key=?').run(Date.now()+1000,rateKey);await call('/preview',{provider:'fgo',client_id:'c1'},'a',429);assert.equal(db.prepare('SELECT state FROM external_connections').get().state,'verified');db.prepare('DELETE FROM login_attempts WHERE key=?').run(rateKey);assert.deepEqual((await call('/preview',{provider:'fgo',client_id:'c1'})).rows,[]);assert.equal(calls,3);
 await call('/config',{...data,token:'another_synthetic_key'});await call('/preview',data,'a',409);await call('/remove',{provider:'fgo',client_id:'c1'});assert.deepEqual((await call('')).connections,[])}finally{globalThis.fetch=old;db.close()}
});
