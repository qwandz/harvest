// Migrations run against a cabinet that already has work in it, as production does.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openCabinet} from './support/cabinet.js';
test('existing cabinet, firm, document and session rows survive every later migration unchanged',async t=>{
 const TABLES=['workspaces','users','clients','documents','sessions'],before={};
 const cab=await openCabinet({beforeMigration:async(name,DB)=>{
  if(!name.startsWith('0113'))return;
  const put=(q,...a)=>DB.prepare(q).bind(...a).run();
  await put("INSERT INTO workspaces(id,name,access_mode) VALUES('harvest-owner','Cabinet vechi','private')");
  await put("INSERT INTO users(id,workspace_id,email,username,name,password_hash,role) VALUES('u1','harvest-owner','vechi@example.invalid','vechi','Contabil vechi','h','accountant')");
  await put("INSERT INTO clients(id,workspace_id,name,cui) VALUES('c1','harvest-owner','FIRMA VECHE SRL','87654321')");
  await put("INSERT INTO documents(id,workspace_id,client_id,uploader,source,object_key,name,mime,kind,sha256,data) VALUES('d1','harvest-owner','c1','u1','upload','k1','vechi.xml','application/xml','invoice','hash1','{}')");
  await put("INSERT INTO sessions(hash,user_id,expires) VALUES('s1','u1',2000000000)");
  for(const x of TABLES)before[x]=(await DB.prepare('SELECT * FROM '+x).all()).results;
 }});
 t.after(cab.close);
 for(const table of TABLES){
  const after=(await cab.DB.prepare('SELECT * FROM '+table).all()).results;assert.equal(after.length,before[table].length,table);
  for(const [i,row] of before[table].entries())for(const [k,v] of Object.entries(row))assert.deepEqual(after[i][k],v,table+'.'+k);
 }
 assert.deepEqual((await cab.DB.prepare('PRAGMA foreign_key_check').all()).results,[]);
});
