import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';

test('only byte-identical mail and ZIP XML from the same firm form a pair with one possible approval',t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 const hash='a'.repeat(64),changed='b'.repeat(64);
 db.exec(`CREATE TABLE workspaces(id PRIMARY KEY);CREATE TABLE clients(id PRIMARY KEY);
 CREATE TABLE documents(id PRIMARY KEY,workspace_id,client_id,source,kind,mime,sha256,anaf_id,status);
 CREATE TABLE mail_intake_provenance(workspace_id,client_id,document_id,attachment_sha256,part_mime);
 INSERT INTO workspaces VALUES('w');INSERT INTO clients VALUES('a'),('b');
 INSERT INTO documents VALUES('zip','w','a','anaf','invoice','application/zip','ziphash','17','review');`);
 db.exec(readFileSync(new URL('../migrations/0118_invoice_origins.sql',import.meta.url),'utf8'));
 const add=db.prepare("INSERT INTO anaf_invoice_origins VALUES('zip','w',?,?,'received','17','12')");
 assert.throws(()=>add.run('b',hash),/scope/);
 add.run('a',hash);
 for(const [id,c,h] of [['mail','a',hash],['other','b',hash],['corrected','a',changed]]){
  db.prepare("INSERT INTO documents VALUES(?,'w',?,'upload','invoice','application/xml',?,NULL,'review')").run(id,c,h);
  db.prepare("INSERT INTO mail_intake_provenance VALUES('w',?,?,?,'application/xml')").run(c,id,h);
 }
 assert.deepEqual(db.prepare('SELECT mail_id FROM invoice_origin_pairs').all().map(r=>r.mail_id),['mail']);
 db.exec("UPDATE documents SET status='approved' WHERE id='mail'");
 assert.throws(()=>db.exec("UPDATE documents SET status='approved' WHERE id='zip'"),/already_approved/);
 db.exec("UPDATE documents SET status='review' WHERE id='mail';UPDATE documents SET status='approved' WHERE id='zip'");
 assert.throws(()=>db.exec("UPDATE documents SET status='approved' WHERE id='mail'"),/already_approved/);
 db.exec("UPDATE documents SET status='approved' WHERE id IN ('other','corrected')");
 assert.throws(()=>db.exec("DELETE FROM documents WHERE id='zip'"),/linked_or_protected/);
 assert.throws(()=>db.exec("DELETE FROM anaf_invoice_origins"),/retained/);
});
