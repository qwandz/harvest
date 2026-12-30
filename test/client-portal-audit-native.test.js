import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';import {Miniflare,convertV4MiniflareOptions} from 'miniflare';import {unstable_splitSqlQuery} from 'wrangler';import worker from '../src/worker.js';
// Valid tiny PNG; browser acceptance separately exercises camera chooser with an actual synthetic JPEG.
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==','base64');
const pdf=Buffer.from('%PDF-1.4\n% Synthetic portal fixture only\n%%EOF\n');
test('client portal native acceptance: invite, photos/PDF, exact month states, private chat and published report',{timeout:90000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'portal-audit-db'},r2Buckets:{FILES:'portal-audit-files'},host:'127.0.0.1',port:0}));
 const base='http://127.0.0.1:8218',password='Synthetic-portal-42',secret='synthetic-portal-bootstrap',period='2026-11';
 try{
 const DB=await mf.getD1Database('DB'),FILES=await mf.getR2Bucket('FILES'),env={DB,FILES,BOOTSTRAP_SECRET:secret,TOKEN_ENCRYPTION_KEY:'synthetic_'.repeat(5)};
 for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await DB.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8')).map(s=>DB.prepare(s)));
 let ip=0;const api=async(path,{method='GET',body,cookie,code=200}={})=>{const headers={Origin:base,'CF-Connecting-IP':'192.0.2.'+(++ip)};if(cookie)headers.Cookie=cookie;if(body&&!(body instanceof FormData)){headers['Content-Type']='application/json';body=JSON.stringify(body)}const r=await worker.fetch(new Request(base+'/api'+path,{method,headers,body}),env);assert.equal(r.status,code,path+': '+await r.clone().text());return r;};
 const post=(path,body,cookie,code=200)=>api(path,{method:'POST',body,cookie,code}),j=async r=>(await r).json(),session=r=>r.headers.get('set-cookie').split(';')[0];
 await post('/setup',{workspace:'Synthetic bootstrap',name:'Bootstrap',username:'portal-bootstrap',email:'boot@example.invalid',secret,password});
 const signup=async username=>session(await post('/register',{username,workspace:'Cabinet '+username,name:'Synthetic owner',password,password_confirmation:password,pilot_ack:true}));
 const owner=await signup('portal-audit-owner'),foreign=await signup('portal-audit-foreign');
 const add=async(name,cui,cookie)=>(await j(post('/clients',{name,cui},cookie,201))).client;
 const firm=await add('DEMO CLIENT SRL','87654321',owner),other=await add('DEMO OTHER','87654322',owner),outside=await add('FOREIGN DEMO','87654321',foreign);
 const invite=async(f,username)=>{const link=(await j(post('/invite',{client_id:f.id},owner))).link,code=new URL(link).hash.split('=')[1],r=await post('/invite/redeem',{code,username,name:'Synthetic client',password});assert.equal((await r.clone().json()).user.role,'client');await post('/invite/redeem',{code,username:username+'-again',name:'Synthetic duplicate',password},undefined,400);return session(r);};
 const client=await invite(firm,'portal-audit-client'),otherClient=await invite(other,'portal-audit-other');
 const staffLink=(await j(post('/team/invite',{client_ids:[firm.id],confirm:true},owner,201))).link,staff=session(await post('/team/redeem',{code:new URL(staffLink).hash.split('=')[1],username:'portal-audit-staff',name:'Synthetic staff',password,password_confirmation:password}));
 assert.equal((await j(api('/clients',{cookie:client}))).clients.length,1);
 const task=(await j(post('/tasks',{client_id:firm.id,period,title:'Fotografiază bonul',note:'PRIVATE INTERNAL NOTE',kind:'receipt',due_date:'2027-01-07'},owner,201))).id;
 const check=()=>j(api('/client/checklist?period='+period,{cookie:client}));
 let s=await check();assert.equal(s.request_states.waiting,1);assert.equal(s.packet.total,0);
 const upload=(bytes,name,mime,kind,month,taskId)=>{const f=new FormData();f.append('file',new File([bytes],name,{type:mime}));f.append('kind',kind);f.append('period',month);if(taskId)f.append('task_id',taskId);return f};
 const photo=await j(post('/documents',upload(png,'synthetic-receipt.png','image/png','receipt',period,task),client,201));assert(photo.request_linked);s=await check();assert.equal(s.request_states.received,1);assert.equal(s.packet.received,1);
 const document=await j(post('/documents',upload(pdf,'synthetic-other.pdf','application/pdf','other','2026-12'),client,201));assert.equal((await check()).packet.total,1);assert.equal((await j(api('/client/checklist?period=2026-12',{cookie:client}))).packet.total,1);
 await api('/documents/'+photo.id+'/file',{cookie:otherClient,code:404});await api('/documents/'+photo.id+'/file',{cookie:foreign,code:404});assert.deepEqual(Buffer.from(await (await api('/documents/'+photo.id+'/file',{cookie:client})).arrayBuffer()),png);
 await post('/documents/'+photo.id+'/approve',{data:{},confirm:true},client,403);
 await post('/documents/'+photo.id+'/reject',{note:'Fotografie mai clară, te rog.'},owner);s=await check();assert.equal(s.request_states.correction,1);assert.equal(s.packet.correction,1);assert.equal(s.documents[0].correction_message,'Fotografie mai clară, te rog.');
 await post('/documents/'+photo.id+'/approve',{data:{},note:'PRIVATE INTERNAL REVIEW',confirm:true},owner,400);await post('/documents/'+photo.id+'/approve',{data:{date:'2026-11-30',total:121,net:100,vat:21,currency:'RON'},note:'PRIVATE INTERNAL REVIEW',confirm:true},owner);s=await check();assert.equal(s.request_states.verified,1);assert.equal(s.packet.verified,1);assert(!JSON.stringify(s).includes('PRIVATE INTERNAL'));
 await api('/tasks/'+task,{method:'PATCH',body:{status:'done'},cookie:owner});assert.equal((await check()).request_states.closed,1);
 const msg=(await j(post('/hub/messages',{client_id:firm.id,text:'Bună! Am trimis actele.',document_id:photo.id},client,201))).id;
 const reply=(await j(post('/hub/messages',{client_id:firm.id,text:'Mulțumesc! Am verificat bonul.',document_id:photo.id},owner,201))).id;
 const read=await j(api('/hub/messages?client='+firm.id,{cookie:client}));assert.deepEqual(read.messages.map(m=>m.id),[msg,reply]);assert.equal(read.unread,1);assert.equal(read.messages[1].document_name,'synthetic-receipt.png');
 assert.equal((await j(api('/hub/unread',{cookie:client}))).clients[0].unread,1); // GET chat/unread does not mark read
 await post('/hub/messages/read',{client_id:firm.id,message_id:reply},client);assert.equal((await j(api('/hub/unread',{cookie:client}))).clients[0].unread,0);
 assert.equal((await j(api('/hub/messages?client='+firm.id,{cookie:owner}))).unread,1);await post('/hub/messages/read',{client_id:firm.id,message_id:msg},owner);
 await api('/hub/messages?client='+firm.id,{cookie:staff,code:403});await api('/hub/messages?client='+firm.id,{cookie:otherClient,code:404});await api('/hub/messages?client='+firm.id,{cookie:foreign,code:404});await post('/hub/messages',{client_id:other.id,text:'cross scope',document_id:photo.id},client,404);
 await post('/hub/messages',{client_id:firm.id,text:'from other month is valid',document_id:document.id},otherClient,404);
 const report=(target,title,month)=>{const f=new FormData();f.append('client_id',target);f.append('title',title);f.append('period',month);f.append('kind','situatie');f.append('confirm','on');f.append('file',new File([pdf],'synthetic-report.pdf',{type:'application/pdf'}));return f;};
 const published=(await j(post('/hub/reports',report(firm.id,'Raport fictiv firmă',period),owner,201))).id;
 const privateOther=(await j(post('/hub/reports',report(other.id,'ALTE DATE PRIVATE',period),owner,201))).id;
 const own=await j(api('/hub/deliverables?client='+firm.id+'&period='+period,{cookie:client}));assert.deepEqual(own.reports.map(r=>r.id),[published]);assert(!JSON.stringify(own).includes('ALTE DATE PRIVATE'));
 await api('/hub/reports/'+privateOther+'/file',{cookie:client,code:404});await api('/hub/reports/'+published+'/file',{cookie:foreign,code:404});await api('/hub/reports/'+published+'/file',{cookie:staff,code:403});
 assert.deepEqual(Buffer.from(await (await api('/hub/reports/'+published+'/file',{cookie:client})).arrayBuffer()),pdf);
 await post('/hub/reports/'+published+'/revoke',{confirm:true},owner);assert.equal((await j(api('/hub/deliverables?client='+firm.id+'&period='+period,{cookie:client}))).reports.length,0);
 await api('/hub/reports/'+published+'/file',{cookie:client,code:404});assert.equal((await FILES.list()).objects.length,4);assert.deepEqual((await DB.prepare('PRAGMA foreign_key_check').all()).results,[]);
 }finally{await mf.dispose();}
});
