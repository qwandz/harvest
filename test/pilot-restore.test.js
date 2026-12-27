// This test exercises a wholly synthetic snapshot/restore model in an isolated
// temporary directory. It never opens .wrangler, an account or a real database.
import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,copyFileSync,rmSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash} from 'node:crypto';
const sha=x=>createHash('sha256').update(x).digest('hex');
test('synthetic paired database and original file backup can be restored with integrity and scope checks',()=>{
 const dir=mkdtempSync(join(tmpdir(),'harvest-restore-synthetic-'));
 let src,restored;
 try{
  const live=join(dir,'source.sqlite'),snapshot=join(dir,'backup.sqlite'),target=join(dir,'restored.sqlite');
  src=new DatabaseSync(live);
  for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())src.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
  const original=Buffer.from('%PDF-1.4 synthetic fixture only'),key='w/c/d',hash=sha(original);
  src.exec("INSERT INTO workspaces(id,name) VALUES('w','Synthetic A'),('other','Synthetic B'); INSERT INTO clients(id,workspace_id,name,cui) VALUES('c','w','Synthetic client','12345678'),('oc','other','Other synthetic client','12345678'); INSERT INTO users(id,workspace_id,email,name,username,role,password_hash) VALUES('u','w','synthetic@example.invalid','Synthetic owner','synthetic','accountant','not-a-password')");
  src.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,data,status,intake_period) VALUES('d','w','c','u','upload','other','demo.pdf','application/pdf',?,?,'{}','review','2026-12')").run(key,hash);
  src.exec("INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,created_by) VALUES('t','w','c','2026-12','Synthetic task','u')");
  mkdirSync(join(dir,'source-objects'));mkdirSync(join(dir,'backup-objects'));mkdirSync(join(dir,'restored-objects'));
  writeFileSync(join(dir,'source-objects','object'),original);
  // Quiesced synthetic state: coherent metadata + file snapshot.
  src.prepare('VACUUM INTO ?').run(snapshot);
  copyFileSync(join(dir,'source-objects','object'),join(dir,'backup-objects','object'));
  src.close();src=null;
  rmSync(live);rmSync(join(dir,'source-objects'),{recursive:true});
  copyFileSync(snapshot,target);copyFileSync(join(dir,'backup-objects','object'),join(dir,'restored-objects','object'));
  restored=new DatabaseSync(target);
  assert.equal(restored.prepare('PRAGMA quick_check').get().quick_check,'ok');
  assert.deepEqual(restored.prepare('PRAGMA foreign_key_check').all(),[]);
  const row=restored.prepare("SELECT id,object_key,sha256,status FROM documents WHERE workspace_id='w' AND client_id='c'").get();
  assert.equal(row.object_key,key);assert.equal(row.status,'review');assert.equal(sha(readFileSync(join(dir,'restored-objects','object'))),row.sha256);
  assert.equal(restored.prepare("SELECT count(*) n FROM documents WHERE workspace_id='other'").get().n,0);
  assert.equal(restored.prepare("SELECT count(*) n FROM workflow_tasks WHERE workspace_id='w'").get().n,1);
 }finally{if(src)src.close();if(restored)restored.close();rmSync(dir,{recursive:true,force:true})}
});
