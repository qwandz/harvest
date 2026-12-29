import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import {handleAnafFiling} from '../src/anaf-filing-api.js';
const enc=s=>new TextEncoder().encode(s);
const sha=async v=>Buffer.from(await crypto.subtle.digest('SHA-256',typeof v==='string'?enc(v):v)).toString('hex');
const err=(status,message)=>Object.assign(new Error(message),{status});
const one=async(env,sql,...args)=>env.DB.prepare(sql).bind(...args).first();
const all=async(env,sql,...args)=>(await env.DB.prepare(sql).bind(...args).all()).results;
const h={sha,tokenFrom:req=>req.headers.get('Authorization'),now:()=>Math.floor(Date.now()/1000),uuid:()=>crypto.randomUUID(),sql:(env,sql,...args)=>env.DB.prepare(sql).bind(...args),first:one,all,err,ok:(value,message)=>{if(!value)throw err(400,message);},json:(value,status=200)=>Response.json(value,{status}),accountant:u=>{if(u.role!=='accountant')throw err(403,'forbidden');},checkClient:async(env,u,client)=>{const c=await one(env,'SELECT * FROM clients WHERE workspace_id=? AND id=?',u.workspace_id,client);if(!c)throw err(404,'not found');return c;},limit:async()=>{}};
const origin='https://example.invalid';

test('Native D1/R2 filing API: immutable exact source chain, role/scope/CAS denial and stale-byte blocking', {timeout:90000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'filing-native'},r2Buckets:{FILES:'filing-native'},host:'127.0.0.1',port:0}));
 try{
 const DB=await mf.getD1Database('DB'),FILES=await mf.getR2Bucket('FILES'),env={DB,FILES};
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await DB.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>DB.prepare(s)));
 const run=(s,...args)=>DB.prepare(s).bind(...args).run();
 const owner={id:'owner',workspace_id:'w',role:'accountant'},peer={id:'peer',workspace_id:'other',role:'accountant'},clientUser={id:'client',workspace_id:'w',role:'client'},staff={id:'staff',workspace_id:'w',role:'client'};
 await run("INSERT INTO workspaces(id,name,access_mode) VALUES('w','Synthetic cabinet','pilot'),('other','Synthetic cabinet other','private')");
 for(const [id,w,cui] of [['firm','w','12345678'],['firm2','w','12345679'],['otherfirm','other','12345678']])await run('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic '+id,cui);
 for(const a of [owner,peer,clientUser,staff]){
  await run('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',a.id,a.workspace_id,a.id==='client'?'firm':null,a.id+'@example.invalid',a.id,a.id+'-test',a.role,'unused');
  await run('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',await sha(a.id),a.id,h.now()+3600);
 }
 await run("INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic')");
 const upload=async (id,content,mime='application/pdf',client='firm',u=owner)=>{
  const key=u.workspace_id+'/'+client+'/'+id,bytes=enc(content),hash=await sha(bytes);
  await run("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,intake_period) VALUES(?,?,?,?,?,?,?,?,?,?,?)",id,u.workspace_id,client,u.id,'upload','other',id,mime,key,hash,'2026-11');
  await FILES.put(key,bytes,{httpMetadata:{contentType:mime}});return {key,hash,bytes};
 };
 const src=await upload('source','<fiction/>','application/xml'),proof=await upload('proof','%PDF-1.4\n%synthetic validation'),pdf=await upload('form','%PDF-1.4\n%synthetic unsigned'),signed=await upload('signed','%PDF-1.4\n%synthetic observed signed'),receipt=await upload('receipt','%PDF-1.4\n%synthetic receipt');
 await upload('wrong','<fiction/>','application/xml','firm2');await upload('clientdoc','%PDF-1.4\n%synthetic client','application/pdf','firm',clientUser);
 const call=async(path,method='GET',body=null,status=200,u=owner)=>{
  let r;try{r=await handleAnafFiling(new Request(origin+'/api/anaf-filing'+path,{method,headers:{Authorization:u?.id??'none','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,u,h);}catch(e){r=Response.json({error:e.message},{status:e.status||500});}
  const data=await r.json();if(status!==null)assert.equal(r.status,status,path+' '+JSON.stringify(data));return {status:r.status,...data};
 };
 const report={form:'D390',period:'2026-11',version:'synthetic release v1',unit:'test whole'},body={client:'firm',report,source_document:'source',confirm:true};
 await call('?client=firm','GET',null,401,null);await call('?client=firm','GET',null,403,clientUser);await call('?client=firm','GET',null,403,staff);await call('?client=firm','GET',null,404,peer);
 assert(!(await call('?client=firm')).documents.some(d=>d.id==='clientdoc'));
 await call('','POST',{...body,source_document:'wrong'},404);await call('','POST',{...body,source_document:'clientdoc'},404);await call('','POST',{...body,confirm:false},400);
 await call('','POST',{...body,source_document:{id:'source',sha256:src.hash}},400);
 const first=(await call('','POST',body,201)).packet;assert.equal(first.source.sha256,src.hash);assert.equal(first.stage,'unsigned-source');
 await call('','POST',body,409);
 const today=new Date().toISOString().slice(0,10),event=(kind,f)=>({kind,confirm:true,...f}),post=(packet,event,status=201)=>call('/event','POST',{client:'firm',packet:packet.packet,revision:packet.revision,event},status);
 const check=event('validation-observed',{source_sha256:src.hash,outcome:'passed',tool:'synthetic only',tool_version:'1',observed_on:today,evidence:'proof'});
 await post(first,{...check,evidence:{document:'proof',sha256:proof.hash}},400);
 await post(first,{...check,evidence:'wrong'},404);
 const race=await Promise.all([post(first,check,null),post(first,check,null)]);assert.deepEqual(race.map(x=>x.status).sort(),[201,409]);const validated=race.find(x=>x.status===201).packet;
 assert.equal(validated.validation.evidence.sha256,proof.hash);
 const convert=event('unsigned-pdf-observed',{source_sha256:src.hash,validation_evidence_sha256:proof.hash,pdf:'form',conversion_tool:'synthetic',conversion_version:'1'});
 const form=(await post(validated,convert)).packet;assert.equal(form.pdf.sha256,pdf.hash);
 const handoff=event('signing-handoff',{unsigned_pdf_sha256:pdf.hash,mandate_reviewed:true,local_signing_only:true});
 const handed=(await post(form,handoff)).packet;
 const sign=event('signed-pdf-observed',{unsigned_pdf_sha256:pdf.hash,signed_pdf:'signed',local_signature_reviewed:true,same_declaration_reviewed:true});
 const marked=(await post(handed,sign)).packet;assert.equal(marked.signed.sha256,signed.hash);
 const submit=event('submission-index-observed',{signed_sha256:signed.hash,channel:'e-guvernare',index:'123456',observed_on:today,same_upload_reviewed:true});
 const sent=(await post(marked,submit)).packet;
 const review=event('receipt-reviewed',{signed_sha256:signed.hash,index:'123456',registration:'INTERNT-123456',submission_date:today,receipt_date:today,receipt:'receipt',outcome:'accepted',retrieved_from:'anaf-status',authority_signature_reviewed:true,identity_reviewed:true,receipt_identity:{cui:'12345678',form:'D390',period:'2026-11'}});
 await post(sent,{...review,receipt_identity:{...review.receipt_identity,period:'2026-10'}},409);
 const saved=(await post(sent,review)).packet;assert.equal(saved.stage,'acceptance-receipt-reported');assert.equal(saved.receipt.receipt.sha256,receipt.hash);assert.equal(saved.signature_verified_by_harvest,false);assert.equal(saved.filing_performed_by_harvest,false);assert.equal(saved.authority_decision_verified_by_harvest,false);
 assert.equal((await call('?client=firm')).packets[0].revision,6);
 await assert.rejects(run('UPDATE anaf_filing_events SET seq=1 WHERE packet_id=?',first.packet),/anaf_filing_immutable/);
 await assert.rejects(run('DELETE FROM anaf_filing_artifacts WHERE packet_id=?',first.packet),/anaf_filing_immutable/);
 // Replacing an R2 object even with same PDF bytes changes its version; historical
 // evidence cannot proceed unless the original's exact identity is current.
 const src2=await upload('source2','<fiction version="2"/>','application/xml'),proof2=await upload('proof2','%PDF-1.4\n%synthetic validation 2');
 const p2=(await call('','POST',{...body,source_document:'source2'},201)).packet;
 const v2={...check,source_sha256:src2.hash,evidence:'proof2'};
 await FILES.put(src2.key,src2.bytes,{httpMetadata:{contentType:'application/xml'}});
 await post(p2,v2,409);
 // Revoke session and verify owner check at entry (atomic insert separately guarded).
 await run('DELETE FROM sessions WHERE user_id=?',owner.id);await call('?client=firm','GET',null,403);
 assert.equal((await one(env,'SELECT count(*) AS n FROM anaf_filing_events')).n,6);
 assert.equal((await one(env,'SELECT count(*) AS n FROM declaration_work')).n,0);
 assert.deepEqual((await DB.prepare('PRAGMA foreign_key_check').all()).results,[]);
 }finally{await mf.dispose()}
});
