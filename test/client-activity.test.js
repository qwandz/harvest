import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {validClientActivity,clientActivityHTML} from '../src/client-activity-ui.js';
function adapter(db){return{prepare(s){return{bind(...args){return{first:async()=>db.prepare(s).get(...args)??null,run:async()=>db.prepare(s).run(...args),all:async()=>({results:db.prepare(s).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}}}
test('owner home activity uses actual portal messages and uploads; tenant, role, receipts, duplicate, ordering, and bounds',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const storage=new Map(),env={DB:adapter(db),FILES:{put:async(k,b)=>storage.set(k,new Uint8Array(b)),delete:async k=>storage.delete(k)},BOOTSTRAP_SECRET:'synthetic-activity-bootstrap-1234',TOKEN_ENCRYPTION_KEY:'synthetic-activity-test-key-123456789'},origin='https://example.invalid',password='synthetic-activity-password-42';
 let ip=0;const call=async(path,method='GET',data,cookie='',code=200)=>{const headers={Origin:origin,Cookie:cookie,'CF-Connecting-IP':'192.0.2.'+(++ip%200+1)};if(data&&!(data instanceof FormData))headers['Content-Type']='application/json';const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body:data instanceof FormData?data:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return {...await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 try{
 const a=await call('/setup','POST',{workspace:'Synthetic cabinet',name:'Owner',username:'activity-owner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
 const f=await call('/register','POST',{workspace:'Foreign synthetic',name:'Foreign',username:'foreign-activity',password,password_confirmation:password,pilot_ack:true});
 const c=(await call('/clients','POST',{name:'Synthetic company',cui:'12345678'},a.cookie,201)).client,other=(await call('/clients','POST',{name:'Foreign company',cui:'12345678'},f.cookie,201)).client;
 const addClient=async (owner,firm,alias)=>{const i=await call('/invite','POST',{client_id:firm.id,email:alias+'@example.invalid'},owner.cookie);return call('/invite/redeem','POST',{code:new URL(i.link).hash.split('=')[1],username:alias,name:alias,password})};
 const portal=await addClient(a,c,'client-activity'),outside=await addClient(f,other,'foreign-client-activity');
 const staffLink=await call('/team/invite','POST',{client_ids:[c.id],email:'staff@example.invalid',confirm:true},a.cookie,201),staff=await call('/team/redeem','POST',{code:new URL(staffLink.link).hash.split('=')[1],username:'activity-staff',name:'Staff',password,password_confirmation:password});
 const init=()=>call('/hub/client-activity','GET',null,a.cookie),missing=await init();assert.deepEqual({items:missing.items,total:missing.total,unread_messages:missing.unread_messages,unread_documents:missing.unread_documents},{items:[],total:0,unread_messages:0,unread_documents:0});
 const send=(user,firm,text)=>call('/hub/messages','POST',{client_id:firm.id,text},user.cookie,201);
 const pdf=(name,content,firm)=>{const p=new FormData();p.append('file',new File(['%PDF-1.4\n'+content+'\n%%EOF'],name,{type:'application/pdf'}));p.append('kind','other');p.append('period','2026-12');if(firm)p.append('client_id',firm.id);return p};
 const m=await send(portal,c,'Bună, <script>alert(1)</script> '+ 'a'.repeat(190));await send(a,c,'Not an incoming message');await send(outside,other,'Not this cabinet');
 const d=await call('/documents','POST',pdf('portal-file.pdf','portal contents'),portal.cookie,201);const otherDoc=await call('/documents','POST',pdf('accountant-file.pdf','manual',c),a.cookie,201);const foreignDoc=await call('/documents','POST',pdf('foreign-file.pdf','foreign'),outside.cookie,201);
 const dup=await call('/documents','POST',pdf('portal-file.pdf','portal contents'),portal.cookie,201);assert.equal(dup.id,d.id);assert(dup.duplicate);
 const r=await init();assert(validClientActivity(r));assert.equal(r.total,2);assert.equal(r.unread_messages,1);assert.equal(r.unread_documents,1);assert.deepEqual(new Set(r.items.map(x=>x.id)),new Set([m.id,d.id]));assert(r.items.every(x=>x.client_id===c.id&&x.author_name==='client-activity'));assert.equal(r.items.find(x=>x.id===m.id).preview.length,160);
 assert(!JSON.stringify(r).includes('portal contents'));assert(!JSON.stringify(r).includes('sha256'));
 const html=clientActivityHTML(r,{icon:()=>'<svg></svg>'});assert(html.includes('client-activity ți-a scris'));assert(html.includes('portal-file.pdf'));assert(html.includes('&lt;script&gt;'));assert(!html.includes('<script>'));assert(html.includes('#hub?client='+c.id));assert(html.includes('document='+d.id));
 for(const user of [portal,staff]){await call('/hub/client-activity','GET',null,user.cookie,403);await call('/hub/client-activity/document-seen','POST',{document_id:d.id},user.cookie,403)}await call('/hub/client-activity','GET',null,'',401);
 for(const id of [foreignDoc.id,otherDoc.id])await call('/hub/client-activity/document-seen','POST',{document_id:id},a.cookie,404);
 await call('/hub/client-activity/document-seen','POST',{document_id:d.id},a.cookie);await call('/hub/client-activity/document-seen','POST',{document_id:d.id},a.cookie);assert.equal(db.prepare('SELECT COUNT(*) n FROM client_activity_document_reads').get().n,1);assert.equal(db.prepare('SELECT status FROM documents WHERE id=?').get(d.id).status,'review');
 const seen=await init();assert.equal(seen.unread_documents,0);assert.equal(seen.unread_messages,1);assert.equal(seen.items[0].id,m.id);
 await call('/hub/messages/read','POST',{client_id:c.id,message_id:m.id},a.cookie);assert.equal((await init()).unread_messages,0);
 const later=await send(portal,c,'New after previous acknowledgement');assert.equal((await init()).items[0].id,later.id);
 db.prepare("UPDATE client_messages SET created_at=datetime('now','-8 days') WHERE id=?").run(m.id);assert(!(await init()).items.some(x=>x.id===m.id));
 for(let i=0;i<22;i++)await send(portal,c,'More '+i);const bounded=await init();assert.equal(bounded.items.length,20);assert.equal(bounded.unread_messages,23);assert.equal(bounded.total,24);assert(validClientActivity(bounded));
 assert.equal((await call('/hub/client-activity','GET',null,f.cookie)).total,2);
 }finally{db.close()}
});
