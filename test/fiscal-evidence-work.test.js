import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {zipSync,strToU8} from 'fflate';
import {parseUBL} from '../src/documents.js';
import {compareInvoiceEvidence,handleFiscalEvidenceWork} from '../src/fiscal-evidence-work.js';
import {fiscalEvidenceHTML} from '../src/fiscal-evidence-work-ui.js';
const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),err=(status,message)=>Object.assign(new Error(message),{status});
const xml=readFileSync(new URL('./sample-invoice.xml',import.meta.url),'utf8'),sha=async x=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',typeof x==='string'?new TextEncoder().encode(x):x)),v=>v.toString(16).padStart(2,'0')).join('');
test('local comparison distinguishes unavailable and real differences, no account or fiscal claim',()=>{
 const source=parseUBL(xml),reviewed=structuredClone(source);reviewed.total=122;reviewed.seller.cui='12345678';reviewed.lines[0].account='628';delete reviewed.payable;
 const r=compareInvoiceEvidence(source,reviewed);
 assert.equal(r.official_validation,'not_run');assert.equal(r.fields.find(x=>x.field==='total').state,'different');assert.equal(r.fields.find(x=>x.field==='seller.cui').state,'match');assert.equal(r.fields.find(x=>x.field==='payable').state,'not_comparable');assert.ok(!r.fields.some(x=>x.field.includes('account')));
});
test('scoped original hash inspection, explicit private snapshot, immutable review and stale sources',async()=>{
 const db=new DatabaseSync(':memory:');db.exec(`
 CREATE TABLE users(id TEXT,workspace_id TEXT,role TEXT);
 CREATE TABLE sessions(hash TEXT,user_id TEXT,expires INTEGER);
 CREATE TABLE team_members(user_id TEXT);
 CREATE TABLE clients(id TEXT,workspace_id TEXT,cui TEXT);
 CREATE TABLE documents(id TEXT,workspace_id TEXT,client_id TEXT,name TEXT,kind TEXT,status TEXT,mime TEXT,object_key TEXT,sha256 TEXT,source TEXT,intake_period TEXT,data TEXT);
 CREATE TABLE hub_reports(id TEXT,workspace_id TEXT,client_id TEXT,name TEXT,kind TEXT,state TEXT,object_key TEXT,sha256 TEXT,size_bytes INT,period TEXT);
 CREATE TABLE audit(id TEXT,workspace_id TEXT,user_id TEXT,action TEXT,target TEXT,detail TEXT);
 `);
 db.exec(readFileSync(new URL('../migrations/0069_fiscal_evidence_work.sql',import.meta.url),'utf8'));
 const ws=id(1),owner=id(2),client=id(3),doc=id(4),report=id(5),other=id(6),zip=id(7),session='a'.repeat(64),period='2026-12';
 const run=(q,...a)=>db.prepare(q).run(...a),first=(q,...a)=>db.prepare(q).get(...a),all=(q,...a)=>db.prepare(q).all(...a);
 run('INSERT INTO users VALUES(?,?,?)',owner,ws,'accountant');run('INSERT INTO sessions VALUES(?,?,100)',await sha(session),owner);run('INSERT INTO clients VALUES(?,?,?)',client,ws,'87654321');
 const files=new Map(),key=ws+'/'+client+'/'+doc,zipKey=ws+'/'+client+'/'+zip,reportKey=ws+'/'+client+'/reports/'+report;
 function object(k,bytes,mime,version='v1'){const meta={size:bytes.length,version,etag:'e'+version,httpMetadata:{contentType:mime}};files.set(k,{meta,bytes})}
 const xmlBytes=strToU8(xml),zipBytes=zipSync({'invoice.xml':xmlBytes,'signature.xml':strToU8('<Signature/>')}),pdf=strToU8('%PDF-1.4 synthetic');
 object(key,xmlBytes,'application/xml');object(zipKey,zipBytes,'application/zip');object(reportKey,pdf,'application/pdf');
 const reviewed=parseUBL(xml);reviewed.total=122;
 for(const [d,k,bytes,mime] of [[doc,key,xmlBytes,'application/xml'],[zip,zipKey,zipBytes,'application/zip']])run('INSERT INTO documents VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',d,ws,client,'Synthetic invoice','invoice','approved',mime,k,await sha(bytes),'anaf',period,JSON.stringify(reviewed));
 run('INSERT INTO hub_reports VALUES(?,?,?,?,?,?,?,?,?,?)',report,ws,client,'Synthetic report','situatie','published',reportKey,await sha(pdf),pdf.length,period);
 const accesses=[];
 const h={err,ok:(x,m)=>{if(!x)throw err(400,m)},accountant:u=>{if(u.role!=='accountant')throw err(403,'owner')},tokenFrom:()=>session,sha,now:()=>1,uuid:()=>crypto.randomUUID(),limit:async()=>{},checkClient:async(e,u,c)=>{if(!first('SELECT id FROM clients WHERE id=? AND workspace_id=?',c,u.workspace_id))throw err(404,'missing')},first:async(e,q,...a)=>first(q,...a)??null,all:async(e,q,...a)=>all(q,...a),sql:(e,q,...a)=>({q,a}),json:(o,status=200)=>Response.json(o,{status})};
 const env={DB:{async batch(ss){db.exec('BEGIN');try{for(const s of ss)run(s.q,...s.a);db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}},FILES:{async head(k){accesses.push(k);return files.get(k)?.meta??null},async get(k){accesses.push(k);const o=files.get(k);return o?{...o.meta,body:new Response(o.bytes).body}:null}}};
 const u={role:'accountant',workspace_id:ws,id:owner};
 async function call(path,body,status=200,user=u){try{const r=await handleFiscalEvidenceWork(new Request('https://example.invalid/api/fiscal-evidence-work'+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,user,h);assert.equal(r.status,status);return await r.json()}catch(e){if(!e.status)throw e;assert.equal(e.status,status,e.message)}}
 const b={client,period,confirm:true},q='?client='+client+'&period='+period;
 assert.equal((await call(q+'&mode=efactura')).rows.length,2);
 await call('/inspect',{...b,document:doc},403,{...u,role:'collaborator'});
 await call('/inspect',{...b,document:other},404);
 const result=await call('/inspect',{...b,document:doc});assert.equal(result.fields.find(x=>x.field==='total').state,'different');
 assert.equal((await call('/inspect',{...b,document:zip})).original_mime,'application/zip');
 object(key,strToU8('corrupt'),'application/xml','v2');await call('/inspect',{...b,document:doc},409);
 object(key,xmlBytes,'application/xml','v3');
 const selection=['document:'+doc,'report:'+report],preview=await call('/preview',{...b,selection});
 assert.equal(preview.snapshot.ready,true);assert.equal(preview.snapshot.items.length,2);assert.equal(preview.snapshot.published,false);
 await call('/review',{...b,selection,note:'Synthetic',fingerprint:'b'.repeat(64)},409);
 const reviewedPackage=await call('/review',{...b,selection,note:'Synthetic',fingerprint:preview.fingerprint},201);
 assert.equal((await call('/review/'+reviewedPackage.id+'/check',b)).stale,false);
 assert.equal((await call('/reviews'+q)).rows.length,1);
 assert.throws(()=>run('UPDATE fiscal_package_reviews SET note=? WHERE id=?','tamper',reviewedPackage.id),/immutable/);
 run("UPDATE hub_reports SET state='revoked' WHERE id=?",report);
 const checked=await call('/review/'+reviewedPackage.id+'/check',b);assert.equal(checked.stale,true);assert.equal(checked.current.ready,false);
 assert.equal(first('SELECT status FROM documents WHERE id=?',doc).status,'approved');
 assert.equal(first('SELECT count(*) n FROM audit').n,1);
 await call('/preview',{...b,selection:['document:'+other]},404);
 run('UPDATE documents SET object_key=? WHERE id=?','private/foreign',doc);
 const hits=accesses.length;await call('/inspect',{...b,document:doc},409);assert.equal(accesses.length,hits);
 db.close();
});
test('UI escapes source titles and labels diagnostic limits',()=>{
 const html=fiscalEvidenceHTML({filters:{mode:'package',client:id(1),period:'2026-12'},selection:[],data:{rows:[{name:'<img>',state:'approved',kind:'invoice',period_basis:'intake',source:'anaf',token:'document:'+id(2)}]}},[{id:id(1),name:'<script>'}]);
 assert.ok(html.includes('&lt;img&gt;'));assert.ok(!html.includes('<script>'));assert.match(html,/Maximum 12 artefacte/);
});
