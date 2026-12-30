import test from 'node:test';import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {DOCUMENT_LIFECYCLE_COLUMNS} from '../src/document-lifecycle.js';import {activityLocalDay} from '../src/accountant-activity.js';
function adapter(db){return{prepare(s){return{bind(...args){return{first:async()=>db.prepare(s).get(...args)??null,run:async()=>db.prepare(s).run(...args),all:async()=>({results:db.prepare(s).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}}}
const migrationFiles=readdirSync(new URL('../migrations/',import.meta.url)).sort(),migration=n=>readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8');
const migrations=(before=false)=>{const db=new DatabaseSync(':memory:');for(const n of migrationFiles)if(!before||n<'0109')db.exec(migration(n));return db;};
test('schema move preserves all source columns and guards each durable direct FK except explicitly disposable caches and snapshotted reads',()=>{
 const db=migrations();try{
 assert.deepEqual(db.prepare('PRAGMA table_info(documents)').all().map(x=>x.name),DOCUMENT_LIFECYCLE_COLUMNS);
 assert.deepEqual(db.prepare('PRAGMA table_info(archived_documents)').all().map(x=>x.name).slice(0,DOCUMENT_LIFECYCLE_COLUMNS.length),DOCUMENT_LIFECYCLE_COLUMNS);
 const guard=db.prepare("SELECT sql FROM sqlite_master WHERE name IN ('documents_lifecycle_delete_guard','documents_lifecycle_journal_source_guard','documents_lifecycle_anaf_origin_guard','documents_lifecycle_validation_guard','documents_lifecycle_declaration_check_guard')").all().map(r=>r.sql).join('\n');
 for(const {name} of db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all())if(name!=='client_activity_document_reads')for(const f of db.prepare('PRAGMA foreign_key_list("'+name.replaceAll('"','""')+'")').all())if(f.table==='documents'){if(name==='document_ocr_previews'){assert.equal(f.on_delete,'CASCADE');assert.equal(f.from,'document_id');}else assert(guard.includes('"'+name+'"')&&guard.includes('"'+f.from+'"'),name+'.'+f.from);}
 assert.match(guard,/journal_drafts j.*instr\(j.description,OLD.id\)/);assert.match(guard,/journal_draft_versions v.*instr\(v.description,OLD.id\)/);
 }finally{db.close()}
});
test('additive migration preserves populated active history; rollback leaves original untouched',()=>{
 const db=migrations(true);try{
 db.exec("INSERT INTO workspaces(id,name) VALUES('w','w'); INSERT INTO clients(id,workspace_id,name,cui) VALUES('c','w','c','1234'); INSERT INTO users(id,workspace_id,email,name,role,password_hash) VALUES('u','w','a@example.invalid','a','accountant','unused'); INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256) VALUES('d','w','c','u','upload','receipt','fixture.pdf','application/pdf','w/c/d','sha');");
 const old=db.prepare('SELECT * FROM documents').all();db.exec('BEGIN');db.exec(migration('0109_document_lifecycle.sql'));db.exec('ROLLBACK');
 assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name='archived_documents'").get(),undefined);assert.deepEqual(db.prepare('SELECT * FROM documents').all(),old);
 db.exec(migration('0109_document_lifecycle.sql'));assert.deepEqual(db.prepare('SELECT * FROM documents').all(),old);assert.equal(db.prepare('SELECT count(*) n FROM archived_documents').get().n,0);
 }finally{db.close()}
});
test('actual Worker lifecycle: scoping, exact archive/restore, duplicate re-upload, CAS, evidence guards and retryable purge',async()=>{
 const db=migrations(),files=new Map();let failDelete=false,deleteCalls=0,interleave=null;
 const env={DB:adapter(db),FILES:{put:async(k,b)=>files.set(k,new Uint8Array(b)),get:async k=>{if(interleave){const f=interleave;interleave=null;f()}return files.has(k)?{arrayBuffer:async()=>files.get(k).slice().buffer,body:files.get(k)}:null},delete:async k=>{deleteCalls++;if(failDelete)throw Error('synthetic failure');files.delete(k)}},BOOTSTRAP_SECRET:'synthetic-test-lifecycle-bootstrap-123',TOKEN_ENCRYPTION_KEY:'synthetic-test-lifecycle-key-1234567890'};
 const origin='https://example.invalid',password='synthetic-lifecycle-password-123',root='/document-lifecycle';let n=0;
 const call=async(path,method='GET',data,cookie='',code=200)=>{const headers={Origin:origin,Cookie:cookie,'CF-Connecting-IP':'192.0.2.'+(++n%200+1)};if(data&&!(data instanceof FormData))headers['Content-Type']='application/json';const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body:data instanceof FormData?data:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));if(r.headers.get('content-type')?.startsWith('application/json'))return {...await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]};return r;};
 try{
 const a=await call('/setup','POST',{workspace:'Synthetic cabinet',name:'Owner',username:'lifecycle-owner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
 const f=await call('/register','POST',{workspace:'Foreign cabinet',name:'Foreign',username:'foreign-lifecycle',password,password_confirmation:password,pilot_ack:true});
 const firm=(await call('/clients','POST',{name:'Synthetic firm',cui:'12345678'},a.cookie,201)).client,ff=(await call('/clients','POST',{name:'Foreign firm',cui:'12345678'},f.cookie,201)).client;
 const invite=await call('/invite','POST',{client_id:firm.id,email:'portal@example.invalid'},a.cookie),portal=await call('/invite/redeem','POST',{code:new URL(invite.link).hash.split('=')[1],username:'lifecycle-portal',name:'Portal',password});
 const staffLink=await call('/team/invite','POST',{client_ids:[firm.id],email:'staff@example.invalid',confirm:true},a.cookie,201),staff=await call('/team/redeem','POST',{code:new URL(staffLink.link).hash.split('=')[1],username:'lifecycle-staff',name:'Staff',password,password_confirmation:password});
 const uploader=(await call('/me','GET',null,portal.cookie)).user.id,owner=(await call('/me','GET',null,a.cookie)).user.id,workspace=db.prepare('SELECT workspace_id FROM users WHERE id=?').get(owner).workspace_id;
 const form=(client,text,period='2026-12',kind='receipt')=>{const p=new FormData();p.append('file',new File(['%PDF-1.4\n'+text+'\n%%EOF'],'fixture-'+text+'.pdf',{type:'application/pdf'}));p.append('kind',kind);p.append('period',period);p.append('client_id',client.id);return p;};
 const upload=async(text,cookie=portal.cookie,client=firm,period='2026-12',kind='receipt')=>(await call('/documents','POST',form(client,text,period,kind),cookie,201)).id;
 const preview=id=>call(root+'/'+id+'/preview','GET',null,a.cookie);
 const archive=async(id,reason='test',code=200,revision=null)=>call(root+'/'+id+'/archive','POST',{revision:revision??(await preview(id)).revision,reason,confirm:true},a.cookie,code);
 const restore=async(id,rev,code=200)=>call(root+'/'+id+'/restore','POST',{revision:rev,confirm:true},a.cookie,code);
 const purge=async(id,rev,code=200)=>call(root+'/'+id+'/purge','POST',{revision:rev,confirm:true,typed:'STERGE DEFINITIV'},a.cookie,code);
 const archived=async()=> (await call(root,'GET',null,a.cookie)).documents;
 const id=await upload('independent'),doc=db.prepare('SELECT * FROM documents WHERE id=?').get(id);
 assert.equal(doc.uploader,uploader);assert(files.has(doc.object_key));
 db.prepare("UPDATE documents SET status='approved' WHERE id=?").run(id);
 const expected=db.prepare('SELECT * FROM documents WHERE id=?').get(id);
 db.prepare('INSERT INTO client_activity_document_reads(workspace_id,user_id,document_id) VALUES(?,?,?)').run(workspace,owner,id);
 db.prepare("INSERT INTO document_ocr_previews(document_id,workspace_id,client_id,source_sha,kind,engine,state,attempts,raw_text,finished_at) VALUES(?,?,?,?,?,'local-neural-v1','ready',1,'temporary suggestion',CURRENT_TIMESTAMP)").run(id,workspace,firm.id,doc.sha256,doc.kind);
 const seen=db.prepare('SELECT * FROM client_activity_document_reads WHERE document_id=?').get(id),other=await upload('foreign',f.cookie,ff);
 for(const c of [portal.cookie,staff.cookie]){await call(root,'GET',null,c,403);await call(root+'/'+id+'/preview','GET',null,c,403)}
 await call(root,'GET',null,'',401);await call(root+'/'+other+'/preview','GET',null,a.cookie,404);await call(root+'/'+id+'/preview','GET',null,f.cookie,404);
 const stale=(await preview(id)).revision;db.prepare("UPDATE documents SET note='concurrent edit' WHERE id=?").run(id);await archive(id,'test',409,stale);
 db.prepare('UPDATE documents SET note=? WHERE id=?').run(expected.note,id);
 const race=(await preview(id)).revision;interleave=()=>db.prepare("UPDATE documents SET note='during original read' WHERE id=?").run(id);
 await archive(id,'test',409,race);assert.equal(db.prepare('SELECT note FROM documents WHERE id=?').get(id).note,'during original read');assert.equal(db.prepare('SELECT count(*) n FROM archived_documents WHERE id=?').get(id).n,0);db.prepare('UPDATE documents SET note=? WHERE id=?').run(expected.note,id);
 await archive(id);assert.equal(deleteCalls,0);assert(files.has(doc.object_key));assert.equal(db.prepare('SELECT * FROM documents WHERE id=?').get(id),undefined);assert.equal(db.prepare('SELECT * FROM client_activity_document_reads WHERE document_id=?').get(id),undefined);assert.equal(db.prepare('SELECT * FROM document_ocr_previews WHERE document_id=?').get(id),undefined);
 await call('/documents/'+id,'GET',null,a.cookie,404);await call('/documents/'+id+'/file','GET',null,portal.cookie,404);assert(!(await call('/documents','GET',null,portal.cookie)).documents.some(d=>d.id===id));assert(!(await call('/archive','GET',null,a.cookie)).documents.some(d=>d.id===id));
 const row=(await archived()).find(d=>d.id===id);assert.equal(row.state,'archived');assert.equal(row.can_purge,true);assert.equal(row.status,'approved');
 for(const k of ['data','raw_text','sha256','object_key','note','uploader','seen_json'])assert(!Object.hasOwn(row,k),k);
 await call(root+'/'+id+'/file','GET',null,portal.cookie,403);await call(root+'/'+id+'/file','GET',null,f.cookie,404);
 const original=await call(root+'/'+id+'/file','GET',null,a.cookie);assert.equal(await original.text(),'%PDF-1.4\nindependent\n%%EOF');
 const hist=await call('/accountant/activity?day='+activityLocalDay(),'GET',null,a.cookie);assert(hist.events.some(e=>e.action==='document.archived'&&e.source.id===id&&e.source.state==='archived'));
 const inv=await call('/recovery-integrity?client='+firm.id,'GET',null,a.cookie);assert(inv.items.some(x=>x.id===id&&x.record_state==='archived'));
 const duplicate=await upload('independent');assert.notEqual(duplicate,id);await restore(id,row.revision,409);assert((await archived()).some(d=>d.id===id));
 assert.equal(await (await call(root+'/'+id+'/file','GET',null,a.cookie)).text(),'%PDF-1.4\nindependent\n%%EOF');
 await archive(duplicate,'inactive');await restore(id,row.revision);assert.deepEqual(db.prepare('SELECT * FROM documents WHERE id=?').get(id),expected);assert.deepEqual(db.prepare('SELECT * FROM client_activity_document_reads WHERE document_id=?').get(id),seen);assert(files.has(doc.object_key));assert(!(await archived()).some(d=>d.id===id));assert.equal(deleteCalls,0);
 await archive(id);const row2=(await archived()).find(d=>d.id===id);await purge(id,row.revision,409);assert(files.has(doc.object_key));
 await call(root+'/'+id+'/purge','POST',{revision:row2.revision,confirm:true,typed:'NO'},a.cookie,400);
 failDelete=true;await purge(id,row2.revision,503);assert(files.has(doc.object_key));assert.equal((await archived()).find(d=>d.id===id).state,'deleting');await restore(id,row2.revision,409);await call(root+'/'+id+'/file','GET',null,a.cookie,409);
 failDelete=false;await purge(id,row2.revision);assert(!files.has(doc.object_key));assert(!(await archived()).some(d=>d.id===id));assert(db.prepare('SELECT id FROM document_purge_tombstones WHERE id=?').get(id));
 const purgedHist=await call('/accountant/activity?day='+activityLocalDay(),'GET',null,a.cookie);assert(purgedHist.events.some(e=>e.action==='document.purged'&&e.source.id===id&&e.source.state==='purged'));assert(!JSON.stringify(purgedHist.events.filter(e=>e.source.id===id)).includes('fixture-independent.pdf'));
 const fresh=await upload('independent');assert.notEqual(fresh,id);assert.notEqual(fresh,duplicate);
 const linked=await upload('linked');const message=await call('/hub/messages','POST',{client_id:firm.id,text:'Synthetic attachment',document_id:linked},a.cookie,201);await archive(linked,'test',409);assert(db.prepare('SELECT id FROM documents WHERE id=?').get(linked));assert.equal(db.prepare('SELECT document_id FROM client_messages WHERE id=?').get(message.id).document_id,linked);
 const submitted=await upload('submitted',portal.cookie,firm,'2026-10');db.prepare("INSERT INTO monthly_packets(workspace_id,client_id,period,status,submitted_at,submitted_by) VALUES(?,?,?,'submitted',CURRENT_TIMESTAMP,?)").run(workspace,firm.id,'2026-10',uploader);await archive(submitted,'test',409);
 const approved=await upload('approved');db.prepare("UPDATE documents SET status='approved',data=json_set(data,'$.total',123.45) WHERE id=?").run(approved);await archive(approved,'test');const approvedRow=(await archived()).find(x=>x.id===approved);assert.equal(approvedRow.can_purge,false);await purge(approved,approvedRow.revision,409);
 const archivedNormal=(await archived()).find(d=>d.id===duplicate);assert.equal(archivedNormal.can_purge,false);await purge(duplicate,archivedNormal.revision,409);
 }finally{db.close()}
});
test('native local D1 and R2: exact archive move, populated fixture and reupload/restore',{timeout:90000},async()=>{
 const {Miniflare,convertV4MiniflareOptions}=await import('miniflare'),{unstable_splitSqlQuery}=await import('wrangler');
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'lifecycle-native-synthetic'},r2Buckets:['FILES'],host:'127.0.0.1',port:0}));
 try{
 const db=await mf.getD1Database('DB'),FILES=await mf.getR2Bucket('FILES'),env={DB:db,FILES},origin='https://example.invalid';
 for(const name of migrationFiles)await db.batch(unstable_splitSqlQuery(migration(name)).map(s=>db.prepare(s)));
 const firm=crypto.randomUUID(),owner=crypto.randomUUID(),workspace='synthetic-workspace',cookie='harvest_session='+'a'.repeat(64);
 const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode('a'.repeat(64)))).toString('hex');
 await db.batch([db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').bind(workspace,'Synthetic cabinet'),db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').bind(firm,workspace,'Synthetic firm','12345678'),db.prepare('INSERT INTO users(id,workspace_id,email,name,role,password_hash) VALUES(?,?,?,?,?,?)').bind(owner,workspace,'native@example.invalid','Owner','accountant','unused'),db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').bind(hash,owner,Math.floor(Date.now()/1000)+3600)]);
 // Representative active population, not a production performance/SLA claim.
 for(let offset=0;offset<300;offset+=50)await db.batch(Array.from({length:50},(_,i)=>{const d=crypto.randomUUID(),h=(offset+i+1).toString(16).padStart(64,'0');return db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,intake_period) VALUES(?,?,?,?,'upload','receipt','Synthetic population','application/pdf',?,?,'2026-12')").bind(d,workspace,firm,owner,workspace+'/'+firm+'/'+d,h)}));
 let seq=1;const call=async(path,method='GET',data=null,expected=200)=>{const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,Cookie:cookie,'CF-Connecting-IP':'192.0.2.'+(seq++),...(data instanceof FormData?{}:{'Content-Type':'application/json'})},body:data instanceof FormData?data:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,expected,path+' '+(r.status===expected?'':await r.clone().text()));return r.json()};
 const upload=async()=>{const f=new FormData();f.append('file',new File(['%PDF-1.4\nsynthetic native lifecycle'],'native.pdf',{type:'application/pdf'}));f.append('kind','receipt');f.append('period','2026-12');f.append('client_id',firm);return (await call('/documents','POST',f,201)).id};
 const id=await upload(),rev=(await call('/document-lifecycle/'+id+'/preview')).revision;
 const begin=performance.now();await call('/document-lifecycle/'+id+'/archive','POST',{revision:rev,reason:'test',confirm:true});
 console.log('Synthetic native D1, 301 active documents, archive end-to-end ms:',Math.round(performance.now()-begin));
 assert.equal((await db.prepare('SELECT count(*) n FROM documents').first()).n,300);
 const archived=(await call('/document-lifecycle')).documents.find(d=>d.id===id);assert(archived);
 assert(await FILES.get(workspace+'/'+firm+'/'+id));
 const replacement=await upload();assert.notEqual(replacement,id);
 await call('/document-lifecycle/'+id+'/restore','POST',{revision:archived.revision,confirm:true},409);
 assert(await FILES.get(workspace+'/'+firm+'/'+id));
 const replacementRev=(await call('/document-lifecycle/'+replacement+'/preview')).revision;await call('/document-lifecycle/'+replacement+'/archive','POST',{revision:replacementRev,reason:'test',confirm:true});
 await call('/document-lifecycle/'+id+'/restore','POST',{revision:archived.revision,confirm:true});
 assert(await db.prepare('SELECT id FROM documents WHERE id=?').bind(id).first());
 const pending=(await call('/document-lifecycle')).documents.find(d=>d.id===replacement);await call('/document-lifecycle/'+replacement+'/purge','POST',{revision:pending.revision,confirm:true,typed:'STERGE DEFINITIV'});assert.equal(await FILES.get(workspace+'/'+firm+'/'+replacement),null);
 }finally{await mf.dispose()}
});
