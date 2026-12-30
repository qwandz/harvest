import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {reviewInput,handleEtvaReview} from '../src/etva-review.js';
import {renderEtvaRows} from '../src/etva-review-ui.js';
const draft={client:'a',period:'2026-12',row:'12.1',measure:'vat',revision:0,owner:'CT-1',explanation:'',justified:false,confirm:true,
 prefill:'12,30',prefill_ref:'P1',journal:'-1.22',journal_ref:'J1',d300:'10',d300_ref:'D1'};
test('missing evidence never becomes zero and differences stay distinct and exact',()=>{
 const d=reviewInput(draft);assert.equal(d.prefill,230);assert.equal(d.journal,-1122);
 assert.equal(d.state,'open');
 assert.equal(reviewInput({...draft,prefill:null,prefill_ref:null}).state,'missing');
 assert.throws(()=>reviewInput({...draft,prefill:null}));
 assert.throws(()=>reviewInput({...draft,justified:true}));
 assert.throws(()=>reviewInput({...draft,journal:'1.123'}));
 assert.throws(()=>reviewInput({...draft,measure:'net'}));
 assert.equal(reviewInput({...draft,journal:'10',prefill:'10'}).state,'equal');
 const html=renderEtvaRows([{...d,...draft,prefill:null,journal:-1122,owner:'<script>'}]);
 assert.match(html,/—/);assert.match(html,/-11,22 RON/);assert(!html.includes('<script>'));
});
test('row revisions reject stale writes and workspace crossover, preserving original values',async t=>{
 const db=new DatabaseSync(':memory:');t.after(()=>db.close());
 db.exec(`CREATE TABLE workspaces(id PRIMARY KEY);CREATE TABLE users(id PRIMARY KEY,workspace_id,role);CREATE TABLE clients(id PRIMARY KEY,workspace_id);
 CREATE TABLE sessions(hash,user_id,expires);CREATE TABLE team_members(user_id);
 CREATE TABLE audit(id,workspace_id,user_id,action,target,detail);
 INSERT INTO workspaces VALUES('w');INSERT INTO users VALUES('u','w','accountant');INSERT INTO sessions VALUES('h','u',2);
 INSERT INTO clients VALUES('a','w'),('b','other');`);
 db.exec(readFileSync(new URL('../migrations/0119_etva_rows.sql',import.meta.url),'utf8'));
 db.batch=ops=>ops.map(x=>x());
 const h={json:x=>x,err:(_,msg)=>Error(msg),ok:(ok,msg)=>{if(!ok)throw Error(msg)},accountant:()=>{},checkClient:(_,u,id)=>({id}),tokenFrom:()=>'h',sha:x=>x,now:()=>1,uuid:()=>crypto.randomUUID(),sql:(_,sql,...args)=>()=>({meta:db.prepare(sql).run(...args)}),all:(_,sql,...args)=>db.prepare(sql).all(...args)};
 const run=body=>handleEtvaReview(new Request('https://example.invalid/api/etva-reviews?client=a&period=2026-12',body?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{}),{DB:db},{id:'u',workspace_id:'w'},h);
 assert.equal((await run(draft)).revision,1);await assert.rejects(run(draft),/modificat/);
 await assert.rejects(run({...draft,client:'b'}));
 await run({...draft,revision:1,justified:true,explanation:'Diferență documentată'});
 const {items}=await run();assert.equal(items.length,1);assert.equal(items[0].state,'explained');
 assert.equal(items[0].journal,-1122);assert.equal(items[0].values.d300,1000);
 assert.throws(()=>db.exec('DELETE FROM etva_row_reviews'),/immutable/);
 assert.equal(db.prepare('SELECT count(*) n FROM audit').get().n,2);
});
