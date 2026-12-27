// Synthetic paired database and exact-key R2-object model. Never opens
// .wrangler, .dev.vars, an account, or a real database; no network access.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,copyFileSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import worker from '../src/worker.js';
const sha=x=>createHash('sha256').update(x).digest('hex');
const objectPath=(dir,key)=>join(dir,sha(key));
const plain=x=>JSON.parse(JSON.stringify(x));
function schemaInventory(db){
 const schema=plain(db.prepare("SELECT type,name,tbl_name,sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%' ORDER BY type,name").all());
 const counts=schema.filter(r=>r.type==='table').map(r=>({table:r.name,rows:db.prepare('SELECT count(*) n FROM "'+r.name.replaceAll('"','""')+'"').get().n}));
 return {schema,counts};
}
function expectedObjects(db){
 const entries=plain(db.prepare("SELECT 'document' AS kind,id,workspace_id,client_id,object_key AS key,sha256 AS expected_sha FROM documents UNION ALL SELECT 'export',id,workspace_id,client_id,object_key,NULL FROM exports ORDER BY key").all());
 assert.equal(new Set(entries.map(x=>x.key)).size,entries.length,'duplicate object key in metadata');
 return entries;
}
function manifestFor(db,dir){
 return expectedObjects(db).map(e=>{const bytes=readFileSync(objectPath(dir,e.key));const digest=sha(bytes);if(e.expected_sha!==null)assert.equal(digest,e.expected_sha,'document SHA mismatch');return {...e,sha256:digest,bytes:bytes.length};});
}
function verifyObjects(db,dir,manifest){
 const expected=expectedObjects(db);assert.equal(manifest.length,expected.length,'manifest count');
 assert.deepEqual(manifest.map(({sha256,bytes,...e})=>e),expected,'manifest metadata/key mismatch');
 assert.deepEqual(readdirSync(dir).sort(),manifest.map(e=>sha(e.key)).sort(),'missing or orphan object');
 for(const e of manifest){const data=readFileSync(objectPath(dir,e.key));assert.equal(data.length,e.bytes,'object bytes');assert.equal(sha(data),e.sha256,'object SHA');if(e.expected_sha!==null)assert.equal(e.sha256,e.expected_sha,'document SHA mismatch');}
}
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('synthetic paired database and exact-key original/export backup restores schema, inventory, access and immutable history',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'harvest-restore-synthetic-'));let src,restored;
 try{
 const live=join(dir,'source.sqlite'),snapshot=join(dir,'backup.sqlite'),target=join(dir,'restored.sqlite');
 const sourceObjects=join(dir,'source-objects'),backupObjects=join(dir,'backup-objects'),restoredObjects=join(dir,'restored-objects'),manifestFile=join(dir,'manifest.json');
 for(const d of [sourceObjects,backupObjects,restoredObjects])mkdirSync(d);
 src=new DatabaseSync(live);for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())src.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const expiry=Math.floor(Date.now()/1000)+3600;
 src.exec("INSERT INTO workspaces(id,name) VALUES('w','Synthetic A'),('other','Synthetic B'); INSERT INTO clients(id,workspace_id,name,cui) VALUES('c','w','Synthetic client','12345678'),('c2','w','Second synthetic client','23456789'),('oc','other','Other synthetic client','12345678');");
 for(const [id,workspace,role,client,token] of [['u','w','accountant',null,'a'],['customer','w','client','c','b'],['staff','w','client',null,'c'],['foreign','other','accountant',null,'d']]){
 src.prepare("INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,'synthetic-not-a-password')").run(id,workspace,client,id+'@example.invalid','Synthetic '+id,id+'-test',role);
 src.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(sha(token.repeat(64)),id,expiry);
 }
 src.prepare("INSERT INTO invitations(hash,workspace_id,client_id,email,expires) VALUES('synthetic-invite','w','c','invite@example.invalid',?)").run(expiry);
 // MFA values are inert placeholders; no authentic credential, seed or code is used.
 src.exec("UPDATE users SET mfa_revision='synthetic-revision',mfa_encrypted='synthetic-fixture-only',mfa_last_step=1 WHERE id='u'; INSERT INTO mfa_recovery(user_id,revision,hash) VALUES('u','synthetic-revision','synthetic-recovery-hash'); INSERT INTO team_members(user_id,workspace_id,revision) VALUES('staff','w','synthetic-team'); INSERT INTO team_grants(user_id,workspace_id,client_id) VALUES('staff','w','c');");
 src.prepare("INSERT INTO mfa_pending(user_id,id,session_hash,revision,encrypted,expires) VALUES('u','synthetic-pending',?,'synthetic-revision','synthetic-fixture-only',?)").run(sha('a'.repeat(64)),expiry);
 src.prepare("INSERT INTO team_invites(id,hash,workspace_id,email,expires) VALUES('team-invite','team-invite-hash','w','team@example.invalid',?)").run(expiry);
 src.exec("INSERT INTO team_invite_grants(invitation_id,client_id) VALUES('team-invite','c');");
 const objects=new Map();
 const doc=(id,w,c,u,kind,status,data,correction=null)=>{
  const key=w+'/'+c+'/originals/'+id+'.pdf',bytes=Buffer.from('%PDF-1.4 synthetic '+id+' only');objects.set(key,bytes);
  src.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,data,status,intake_period,client_correction) VALUES(?,?,?,?,'upload',?,?,'application/pdf',?,?,?,?,'2026-12',?)").run(id,w,c,u,kind,id+'.pdf',key,sha(bytes),JSON.stringify(data),status,correction);
 };
 doc('d','w','c','u','invoice','approved',{currency:'RON',total:10});
 doc('r','w','c','customer','other','rejected',{},'Synthetic correction');
 doc('aa2','w','c2','u','other','review',{});
 doc('aa3','other','oc','foreign','other','review',{});
 const exportKey='w/c/exports/synthetic.xml';objects.set(exportKey,Buffer.from('<synthetic/>'));
 src.prepare("INSERT INTO exports(id,workspace_id,client_id,user_id,document_ids,object_key) VALUES('e','w','c','u','[\"d\"]',?)").run(exportKey);
 for(const [key,data] of objects)writeFileSync(objectPath(sourceObjects,key),data);
 src.exec("INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,kind,created_by) VALUES('t','w','c','2026-12','Synthetic request','other','u'); INSERT INTO workflow_task_documents(task_id,document_id) VALUES('t','r');");
 src.prepare("INSERT INTO cabinet_workflow_profiles(id,workspace_id,label,tasks,created_by) VALUES('p','w','Synthetic profile',?,'u')").run(JSON.stringify([{key:'synthetic-task',title:'Synthetic',kind:'other',optional:true}]));
 src.prepare("INSERT INTO bank_statements(id,workspace_id,client_id,user_id,account,name,format,signature,source,rows,row_count,date_from,date_to,credit,debit,source_format,mt940_statement_key,mt940_fingerprint) VALUES('s','w','c','u','SYNTH','Synthetic','csv','synthetic-signature','synthetic',?,1,'2026-12-01','2026-12-01',1000,0,'mt940','synthetic-statement',?)").run(JSON.stringify([{cents:1000}]),sha('synthetic-statement'));
 src.prepare("INSERT INTO bank_allocations(id,statement_id,row_index,document_id,workspace_id,client_id,user_id,direction,row_cents,amount_cents,invoice_cents,basis,source_hash,source_revision) VALUES('a','s',0,'d','w','c','u','incoming',1000,400,1000,'total',?,'')").run(sha('synthetic-invoice-source'));
 src.prepare("INSERT INTO commercial_drafts(id,workspace_id,client_id,created_by,title,recipient,lines,revision) VALUES('estimate','w','c','u','Synthetic estimate','Synthetic recipient',?,'e-rev')").run(JSON.stringify([{description:'Synthetic service',net:100,tax:0}]));
 src.exec("INSERT INTO commercial_catalog(id,workspace_id,client_id,created_by,name,name_key,net,tax,revision) VALUES('catalog','w','c','u','Synthetic service','synthetic service',100,0,'catalog-rev'); INSERT INTO commercial_recipients(id,workspace_id,client_id,created_by,name,name_key,revision) VALUES('recipient','w','c','u','Synthetic recipient','synthetic recipient','recipient-rev');");
 const accountId='a0000000-0000-4000-8000-000000000001',accountRevision='b0000000-0000-4000-8000-000000000001',journalId='c0000000-0000-4000-8000-000000000001';
 src.prepare("INSERT INTO work_accounts(id,workspace_id,client_id,created_by,name,code,revision) VALUES(?,'w','c','u','Synthetic account','100',?)").run(accountId,accountRevision);
 const lines=JSON.stringify(['debit','credit'].map(side=>({account_id:accountId,account_revision:accountRevision,code:'100',name:'Synthetic account',side,amount:100})));
 src.prepare("INSERT INTO journal_drafts(id,workspace_id,client_id,created_by,entry_date,description,lines,revision) VALUES(?,'w','c','u','2026-12-01','First saved state',?,'draft-1')").run(journalId,lines);
 src.prepare("UPDATE journal_drafts SET description='Second saved state',revision='draft-2' WHERE id=?").run(journalId);
 const before=schemaInventory(src),manifest=manifestFor(src,sourceObjects);verifyObjects(src,sourceObjects,manifest);
 // Quiesced synthetic state: coherent metadata + exact keys, SHA and byte sizes.
 src.prepare('VACUUM INTO ?').run(snapshot);for(const e of manifest)copyFileSync(objectPath(sourceObjects,e.key),objectPath(backupObjects,e.key));
 writeFileSync(manifestFile,JSON.stringify({database_sha256:sha(readFileSync(snapshot)),objects:manifest}));
 src.close();src=null;rmSync(live);rmSync(sourceObjects,{recursive:true});
 const saved=JSON.parse(readFileSync(manifestFile,'utf8'));assert.equal(sha(readFileSync(snapshot)),saved.database_sha256);
 copyFileSync(snapshot,target);for(const e of saved.objects)copyFileSync(objectPath(backupObjects,e.key),objectPath(restoredObjects,e.key));
 assert.equal(sha(readFileSync(target)),saved.database_sha256);
 restored=new DatabaseSync(target);assert.equal(restored.prepare('PRAGMA quick_check').get().quick_check,'ok');assert.deepEqual(restored.prepare('PRAGMA foreign_key_check').all(),[]);
 assert.deepEqual(schemaInventory(restored),before);verifyObjects(restored,restoredObjects,saved.objects);
 const file=objectPath(restoredObjects,manifest[0].key),correct=readFileSync(file);writeFileSync(file,Buffer.alloc(correct.length,0));assert.throws(()=>verifyObjects(restored,restoredObjects,saved.objects),/object SHA/);writeFileSync(file,correct);
 rmSync(file);assert.throws(()=>verifyObjects(restored,restoredObjects,saved.objects),/missing or orphan/);writeFileSync(file,correct);
 const orphan=join(restoredObjects,sha('unexpected-key'));writeFileSync(orphan,'synthetic orphan');assert.throws(()=>verifyObjects(restored,restoredObjects,saved.objects),/missing or orphan/);rmSync(orphan);
 assert.throws(()=>verifyObjects(restored,restoredObjects,[...saved.objects,saved.objects[0]]),/manifest count/);verifyObjects(restored,restoredObjects,saved.objects);
 // Restored Worker access is exercised only against synthetic cookie/session hashes and object model.
 const env={DB:adapter(restored),FILES:{get:async key=>{try{return {body:readFileSync(objectPath(restoredObjects,key))}}catch{return null}}}},origin='https://example.invalid';
 const get=async(path,token,status=200)=>{const response=await worker.fetch(new Request(origin+'/api'+path,{headers:{Origin:origin,...(token?{Cookie:'harvest_session='+token.repeat(64)}:{})}}),env);assert.equal(response.status,status,path);return response};
 assert.deepEqual(Buffer.from(await (await get('/documents/d/file','a')).arrayBuffer()),objects.get('w/c/originals/d.pdf'));
 assert.deepEqual(Buffer.from(await (await get('/exports/e','a')).arrayBuffer()),objects.get(exportKey));
 await get('/documents/aa3/file','a',404);await get('/documents/d/file','d',404);await get('/documents/aa2/file','b',404);await get('/documents/d/file','',401);
 await get('/staff/documents/d/file','c');await get('/staff/documents/aa2/file','c',404);await get('/documents/d/file','c',403);
 const review=await (await get('/client/checklist?period=2026-12','b')).json();assert.equal(review.documents.find(d=>d.id==='r').correction_message,'Synthetic correction');
 const journalPath='/journal-drafts/'+journalId+'/history';const history=await (await get(journalPath,'a')).json();assert.deepEqual(history.versions.map(v=>v.description),['Second saved state','First saved state']);assert.deepEqual(history.versions[0].totals,{debit:100,credit:100});
 await get(journalPath,'b',403);await get(journalPath,'c',403);await get(journalPath,'d',404);
 // Representative constraints still operate after restoration.
 assert.throws(()=>restored.prepare("DELETE FROM team_members WHERE user_id='staff'").run(),/immutable/i);
 assert.throws(()=>restored.prepare("UPDATE bank_allocations SET amount_cents=401 WHERE id='a'").run(),/immutable/);
 assert.throws(()=>restored.prepare("DELETE FROM bank_statements WHERE id='s'").run(),/bank_allocation_legacy_conflict/);
 assert.throws(()=>restored.prepare("UPDATE cabinet_workflow_profiles SET label='Mutation' WHERE id='p'").run(),/immutable/);
 assert.throws(()=>restored.prepare("INSERT INTO bank_statements(id,workspace_id,client_id,user_id,account,name,format,signature,source,rows,row_count,date_from,date_to,credit,debit,source_format,mt940_statement_key,mt940_fingerprint) SELECT 'duplicate',workspace_id,client_id,user_id,account,name,format,'different',source,rows,row_count,date_from,date_to,credit,debit,source_format,mt940_statement_key,mt940_fingerprint FROM bank_statements WHERE id='s'").run(),/UNIQUE/);
 assert.throws(()=>restored.prepare("UPDATE journal_draft_versions SET description='Mutation' WHERE draft_id=?").run(journalId),/immutable/);
 assert.throws(()=>restored.prepare("DELETE FROM journal_draft_versions WHERE draft_id=?").run(journalId),/immutable/);
 const changed=restored.prepare("UPDATE journal_drafts SET description='Third saved state',revision='draft-3' WHERE id=? AND revision='draft-2'").run(journalId);assert.equal(changed.changes,1);
 assert.equal(restored.prepare("UPDATE journal_drafts SET description='Stale',revision='draft-stale' WHERE id=? AND revision='draft-2'").run(journalId).changes,0);
 assert.equal(restored.prepare('SELECT count(*) n FROM journal_draft_versions WHERE draft_id=?').get(journalId).n,3);
 restored.prepare("UPDATE journal_drafts SET archived_at=CURRENT_TIMESTAMP,revision='draft-4' WHERE id=? AND revision='draft-3'").run(journalId);
 assert.equal(restored.prepare("SELECT event FROM journal_draft_versions WHERE draft_id=? AND version_no=4").get(journalId).event,'archived');
 assert.throws(()=>restored.prepare("DELETE FROM journal_drafts WHERE id=?").run(journalId),/immutable/);
 // A rehearsal-only revocation step: restored credentials are not used in any real service.
 restored.exec('DELETE FROM sessions; DELETE FROM mfa_pending; UPDATE invitations SET consumed=1; UPDATE team_invites SET state=\'revoked\' WHERE state=\'pending\';');
 await get('/documents/d/file','a',401);await get('/staff/documents/d/file','c',401);
 }finally{if(src)src.close();if(restored)restored.close();rmSync(dir,{recursive:true,force:true})}
});
