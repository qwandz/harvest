import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import {saveAccessCheck} from '../src/anaf-access.js';

test('e-Factura access follows the tested CUI and exact connection, with no success after revocation',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(`CREATE TABLE clients(id,workspace_id,cui);
 CREATE TABLE anaf_connections(workspace_id,app_revision,encrypted);
 CREATE TABLE integration_checks(workspace_id,client_id,provider,state,http_status,message,checked_at,PRIMARY KEY(workspace_id,client_id,provider));
 CREATE TABLE audit(id,workspace_id,user_id,action,target,detail);
 CREATE TABLE anaf_sync_reports(workspace_id,client_id);
 INSERT INTO clients VALUES('a','w','123'),('b','w','456'),('c','other','123');
 INSERT INTO anaf_connections VALUES('w','r','original');
 INSERT INTO anaf_sync_reports VALUES('w','a'),('w','b');`);
 db.exec(readFileSync(new URL('../migrations/0117_company_check_scope.sql',import.meta.url),'utf8'));
 db.batch=ops=>ops.map(f=>f());
 const save=(id,cui,state='verified')=>saveAccessCheck({db,stmt:(sql,...args)=>()=>({meta:db.prepare(sql).run(...args)}),
  workspace:'w',user:'u',client:{id,cui},event:crypto.randomUUID(),pin:{revision:'r',encrypted:'original'}},state,state==='verified'?200:403,'test');
 await save('a','123');await assert.rejects(save('b','123'));await assert.rejects(save('c','123'));
 assert.equal(db.prepare("SELECT count(*) n FROM integration_checks").get().n,1);
 await save('a','123','failed');
 assert.equal(db.prepare('SELECT state FROM integration_checks').get().state,'failed');
 db.exec("UPDATE clients SET cui='789' WHERE id='a'");
 assert.equal(db.prepare('SELECT count(*) n FROM integration_checks').get().n,0);
 assert.equal(db.prepare('SELECT client_id FROM anaf_sync_reports').get().client_id,'b');
 await assert.rejects(save('a','123'));
 db.exec("UPDATE anaf_connections SET encrypted='new'");await assert.rejects(save('b','456'));
 db.exec('DELETE FROM anaf_connections');await assert.rejects(save('b','456'));
 assert.equal(db.prepare('SELECT count(*) n FROM audit').get().n,2);
});
