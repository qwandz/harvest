// The second copy: complete, private to the cabinet, gone after a definitive deletion, and enough to rebuild lost files.
import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {readFileSync} from 'node:fs';
import worker from '../src/worker.js';import {runOriginalCopies,copyUpload,dropCopy} from '../src/original-copies.js';
import {openCabinet,seedCabinet} from './support/cabinet.js';
const sha=b=>createHash('sha256').update(Buffer.from(b)).digest('hex');
const helper=(c,clock)=>{const sql=(e,s,...a)=>e.DB.prepare(s).bind(...a);return {all:async(...a)=>(await sql(...a).all()).results,first:(...a)=>sql(...a).first(),run:(...a)=>sql(...a).run(),now:()=>clock.t}};
const keysOf=async b=>(await b.list()).objects.map(o=>o.key).sort();
test('all originals lost: two firms are rebuilt from the second copy, byte for byte',{timeout:120000},async t=>{
 const c=await openCabinet();t.after(()=>c.close());const s=await seedCabinet(c,{firms:2}),[a,b]=s.clients;
 for(let i=0;i<18;i++)await s.upload(s.owner,i%2?a.id:b.id,s.png(20+i),'act-'+i+'.png','other');
 const tick=()=>worker.scheduled({cron:'*/15 5-23 * * *'},c.env),docs=(await c.DB.prepare('SELECT id,client_id,object_key,sha256 FROM documents ORDER BY id').all()).results;
 await tick();assert.equal((await keysOf(c.COPIES)).length,15,'one run is bounded');await tick();assert.deepEqual(await keysOf(c.COPIES),docs.map(d=>d.object_key).sort());
 const st=(await c.json('/originals',{cookie:s.owner})).copy;assert.deepEqual([st.enabled,st.total,st.copied],[true,docs.length,docs.length]);
 const started=performance.now();for(const d of docs)await c.FILES.delete(d.object_key);
 for(const f of [a,b]){const r=await c.post('/originals/check',{client_id:f.id,confirm:true},s.owner);assert.equal(r.missing,r.checked)}
 const open=(await c.json('/originals',{cookie:s.owner})).incidents;assert.equal(open.length,docs.length);assert(open.every(i=>i.copy===1));
 await c.post('/originals/from-copy',{document_id:docs[0].id,confirm:true},s.foreign,404);await c.post('/originals/from-copy',{document_id:docs[0].id,confirm:true},s.client,403);await c.post('/originals/from-copy',{document_id:docs[0].id},s.owner,400);
 // A changed copy is refused and the incident stays.
 const good=await(await c.COPIES.get(docs[0].object_key)).arrayBuffer();await c.COPIES.put(docs[0].object_key,'altceva');await c.post('/originals/from-copy',{document_id:docs[0].id,confirm:true},s.owner,409);assert.equal(await c.FILES.head(docs[0].object_key),null);await c.COPIES.put(docs[0].object_key,good);
 for(const d of docs){await c.post('/originals/from-copy',{document_id:d.id,confirm:true},s.owner);assert.equal(sha(await(await c.call('/documents/'+d.id+'/file',{cookie:s.owner})).arrayBuffer()),d.sha256);await c.call('/documents/'+d.id+'/file',{cookie:s.foreign,code:404})}
 assert.deepEqual((await c.json('/originals',{cookie:s.owner})).incidents,[]);t.diagnostic(docs.length+' originals rebuilt in '+Math.round(performance.now()-started)+' ms');
});
test('copies are looked at again, a lost record keeps its copy for 30 days, a deletion removes it at once',{timeout:120000},async t=>{
 const c=await openCabinet();t.after(()=>c.close());const s=await seedCabinet(c),clock={t:Math.floor(Date.now()/1000)},h=helper(c,clock),go=()=>runOriginalCopies(c.env,h);
 const all=(await go()).copied;assert(all>=2);assert.deepEqual(await go(),{copied:0,missing:0,failed:0,checked:0,removed:0});
 const [k1,k2]=await keysOf(c.COPIES);await c.COPIES.delete(k1);clock.t+=8*86400;assert.equal((await go()).checked,all);assert.equal((await go()).copied,1);assert(await c.COPIES.head(k1));
 await c.DB.prepare("INSERT INTO original_copies(object_key,workspace_id,state,size,copied_at,checked_at) VALUES('w/c/pierdut','w','copied',3,?,?)").bind(clock.t,clock.t).run();await c.COPIES.put('w/c/pierdut','abc');
 await go();clock.t+=29*86400;await go();assert(await c.COPIES.head('w/c/pierdut'));clock.t+=2*86400;assert.equal((await go()).removed,1);assert.equal(await c.COPIES.head('w/c/pierdut'),null);
 await dropCopy(c.env,h,k2);assert.equal(await c.COPIES.head(k2),null);
 assert.equal(await runOriginalCopies({...c.env,COPIES:undefined},h),null);
 // One unreadable file never blocks the rest.
 await c.DB.prepare('DELETE FROM original_copies').run();const real=c.FILES,r=await runOriginalCopies({...c.env,FILES:{get:k=>k===k1?Promise.reject(Error('x')):real.get(k)}},h);assert.deepEqual([r.failed,r.copied],[1,all-1]);
});
test('a batch of 60 papers is copied as it arrives, without waiting for the schedule',{timeout:120000},async t=>{
 const c=await openCabinet();t.after(()=>c.close());const s=await seedCabinet(c),later=[],real=worker.fetch,before=(await keysOf(c.COPIES)).length;
 worker.fetch=(req,env)=>real.call(worker,req,env,{waitUntil:p=>later.push(p)});t.after(()=>{worker.fetch=real});
 for(let i=0;i<60;i++)await s.upload(s.client,s.clients[0].id,s.png(40+i),'bon-'+i+'.png','receipt');
 assert.equal(later.length,60);assert((await Promise.all(later)).every(x=>x===true));assert.equal((await keysOf(c.COPIES)).length,before+60);
});
test('a failed copy never harms the upload, a deleted paper keeps none, and a late one is announced to the accountant',{timeout:120000},async t=>{
 const c=await openCabinet();t.after(()=>c.close());const s=await seedCabinet(c),clock={t:Math.floor(Date.now()/1000)},h=helper(c,clock);
 const {id,object_key}=await c.DB.prepare('SELECT id,object_key FROM documents LIMIT 1').first();
 assert.equal(await copyUpload({...c.env,COPIES:{put:()=>Promise.reject(Error('x'))}},h,id),false);assert.equal(await copyUpload(c.env,h,'absent'),false);
 const notice=async()=>(await c.json('/notifications',{cookie:s.owner})).items.find(i=>i.id==='copies-late');
 assert.equal(await notice(),undefined,'a new paper is not late');
 await c.DB.prepare("UPDATE documents SET created_at=datetime('now','-31 minutes') WHERE id=?").bind(id).run();
 const n=await notice();assert(n.urgent&&n.route==='recovery-integrity'&&n.text.startsWith('1 document așteaptă'));assert.equal((await c.json('/originals',{cookie:s.owner})).copy.late,1);
 assert.equal(await copyUpload(c.env,h,id),true);assert.equal(await notice(),undefined);
 // The record disappears between reading the file and writing down the copy.
 await c.COPIES.delete(object_key);await c.DB.prepare('DELETE FROM original_copies').run();let n2=0;
 const gone={...h,first:(e,q,...a)=>h.first(e,q,...(n2++?['alta/cheie',...a.slice(1)]:a))};
 assert.equal(await copyUpload(c.env,gone,id),false);assert.equal(await c.COPIES.head(object_key),null);
});
test('the copy bucket and its all-day schedule are part of the published configuration',()=>{
 const j=JSON.parse(readFileSync(new URL('../wrangler.jsonc',import.meta.url),'utf8'));assert.deepEqual(j.r2_buckets.map(b=>[b.binding,b.bucket_name,b.jurisdiction]),[['FILES','harvest-documents','eu'],['COPIES','harvest-documents-copy','eu']]);assert(j.triggers.crons.includes('*/15 5-23 * * *'));
});
