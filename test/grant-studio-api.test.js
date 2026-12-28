import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {handleGrantStudio} from '../src/grant-studio.js';
import {emptyGrantStudio} from '../src/grant-studio-model.js';

test('owner-private studio drafts, same-firm source metadata, CAS and immutable freeze guard',async()=>{
 const db=new DatabaseSync(':memory:');
 try{
 for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8'));
 const uid=()=>crypto.randomUUID(),owner={id:'owner',workspace_id:'w',role:'accountant'},foreign={id:'foreign',workspace_id:'other',role:'accountant'},staff={id:'staff',workspace_id:'w',role:'client'},client={id:'client',workspace_id:'w',role:'client'};
 const a=uid(),b=uid(),c=uid(),review=uid(),reviewRevision=uid(),otherReview=uid(),otherRevision=uid(),document=uid(),otherDocument=uid(),invalidDocument=uid();
 const sql=(s,...a)=>db.prepare(s).run(...a),sha=async s=>Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))).toString('hex'),now=()=>Math.floor(Date.now()/1000);
 for(const w of ['w','other'])sql('INSERT INTO workspaces(id,name) VALUES(?,?)',w,w);
 for(const [id,w,cui] of [[a,'w','12345678'],[b,'w','23456789'],[c,'other','12345678']])sql('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)',id,w,'Synthetic',cui);
 for(const u of [owner,foreign,client,staff]){
  sql('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)',u.id,u.workspace_id,u===client?a:null,u.id+'@example.invalid',u.id,u.id,u.role,'unused');
  sql('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)',await sha(u.id),u.id,now()+3600);
 }
 sql('INSERT INTO team_members(user_id,workspace_id,active,revision) VALUES(?,?,?,?)',staff.id,staff.workspace_id,1,'synthetic');
 for(const [id,firm,rev] of [[review,a,reviewRevision],[otherReview,b,otherRevision]])sql("INSERT INTO grant_reviews(id,workspace_id,client_id,title,source_url,revision,created_by) VALUES(?,'w',?,'Synthetic call','https://ec.europa.eu/call',?,'owner')",id,firm,rev);
 for(const [id,firm,object,digest] of [[document,a,'w/'+a+'/'+document,'a'],[otherDocument,b,'w/'+b+'/'+otherDocument,'b'],[invalidDocument,a,'wrong/path','c']])sql("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data,raw_text) VALUES(?,'w',?,'owner','upload','other','PRIVATE FILENAME','application/pdf',?,?,'approved','{}','PRIVATE RAW CONTENT')",id,firm,object,digest.repeat(64));
 const prepared=(env,s,...args)=>({first:async()=>db.prepare(s).get(...args)??null,all:async()=>({results:db.prepare(s).all(...args)}),run:()=>db.prepare(s).run(...args)});
 let beforeBatch=null;
 const env={DB:{async batch(statements){if(beforeBatch){const f=beforeBatch;beforeBatch=null;f()}db.exec('BEGIN');try{const r=statements.map(s=>s.run());db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}}};
 const err=(status,message)=>Object.assign(Error(message),{status});
 const h={sql:prepared,err,sha,uuid:uid,now,tokenFrom:r=>r.headers.get('X-Token'),accountant:u=>{if(u.role!=='accountant')throw err(403,'Role')},ok:(x,m)=>{if(!x)throw err(400,m)},first:(env,s,...a)=>prepared(env,s,...a).first(),all:async(env,s,...a)=>(await prepared(env,s,...a).all()).results,checkClient:async(env,u,c)=>{if(!await prepared(env,'SELECT id FROM clients WHERE id=? AND workspace_id=?',c,u.workspace_id).first())throw err(404,'Firm')},limit:async()=>{},json:(v,s=200,headers={})=>Response.json(v,{status:s,headers})};
 const base='/api/grant-studio',query='?client='+a+'&review='+review;
 const call=async(path,{method='GET',body,u=owner,status=200}={})=>{
  let res;try{res=await handleGrantStudio(new Request('https://example.invalid'+base+path,{method,headers:{'X-Token':u?.id??'none','Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),env,u,h);}
  catch(e){res=Response.json({error:e.message},{status:e.status??500})}
  assert.equal(res.status,status,path+' '+(res.status===status?'':await res.clone().text()));return res.json();
 };
 const post=(p,body,status=201,u=owner)=>call(p,{method:'POST',body,status,u});
 await call(query,{u:null,status:401});await call(query,{u:client,status:403});await call(query,{u:staff,status:403});await call(query,{u:foreign,status:404});
 await call('?client='+b+'&review='+review,{status:404});
 const docs=(await call('/documents'+query)).documents;
 assert.equal(docs.length,1);assert.equal(docs[0].document_id,document);assert.ok(!JSON.stringify(docs).includes('PRIVATE'));
 const other=(await call('/documents?client='+b+'&review='+otherReview)).documents[0];
 const select=({document_id,source_hash,source_version})=>({document_id,source_hash,source_version});
 const payload={client:a,review,review_revision:reviewRevision,revision:null,data:emptyGrantStudio(),evidence:[],confirm:true};
 assert.equal((await call(query)).record,null);
 await post('/save',{...payload,evidence:[select(docs[0])]},400);
 const withEvidence=structuredClone(payload);withEvidence.data.budget.guide.evidenceReferences=[document];withEvidence.evidence=[select(docs[0])];
 const wrong=structuredClone(withEvidence);wrong.data.budget.guide.evidenceReferences=[otherDocument];wrong.evidence=[select(other)];
 await post('/save',wrong,409);
 const forged=structuredClone(withEvidence);forged.evidence[0].source_version='f'.repeat(64);
 await post('/save',forged,409);
 const created=(await post('/save',withEvidence)).record;
 assert.equal(created.evidence[0].document_id,document);
 assert.ok(!JSON.stringify(created).includes('PRIVATE'));
 await post('/save',withEvidence,409);
 await post('/freeze',{client:a,review,review_revision:reviewRevision,revision:created.revision,confirm:true},409);
 await call('/export'+query,{status:409});
 const update={...withEvidence,revision:created.revision};
 // Metadata changes between validation and write must cause zero-row CAS, with no audit event.
 const count=()=>db.prepare('SELECT count(*) AS n FROM audit').get().n,auditBefore=count();
 beforeBatch=()=>sql("UPDATE documents SET note='modified metadata' WHERE id=?",document);
 await post('/save',update,409);assert.equal(count(),auditBefore);
 const stale=await call(query);assert.deepEqual(stale.evidence_stale,[document]);assert.equal(stale.readiness.readyToFreeze,false);
 const currentDoc=(await call('/documents'+query)).documents[0];
 const saved=(await post('/save',{...update,evidence:[select(currentDoc)]})).record;
 assert.notEqual(saved.revision,created.revision);await post('/save',update,409);
 const changedReview=uid();sql('UPDATE grant_reviews SET revision=? WHERE id=?',changedReview,review);
 assert.equal((await call(query)).review_stale,true);
 await post('/save',{...update,revision:saved.revision,evidence:[select(currentDoc)]},409);
 const fresh=(await post('/save',{...update,revision:saved.revision,review_revision:changedReview,evidence:[select(currentDoc)]})).record;
 assert.equal(fresh.review_revision,changedReview);
 // SQL trigger prevents any mutation or deletion once fixed, even outside the API.
 sql("UPDATE grant_studio SET revision=?,frozen='{}' WHERE review_id=?",uid(),review);
 assert.throws(()=>sql('UPDATE grant_studio SET revision=? WHERE review_id=?',uid(),review),/grant_studio_guard/);
 assert.throws(()=>sql('DELETE FROM grant_studio WHERE review_id=?',review),/grant_studio_immutable/);
 assert.equal(db.prepare('SELECT raw_text FROM documents WHERE id=?').get(document).raw_text,'PRIVATE RAW CONTENT');
 }finally{db.close()}
});
