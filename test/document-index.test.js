import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {documentIndex,reviewCountsSQL} from '../src/document-index.js';
import {invoiceQuery,invoicePreview,selectionMap} from '../src/invoice-batch.js';
import {createHash} from 'node:crypto';

function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE clients(id,name,cui,workspace_id);
 INSERT INTO clients VALUES ('a','Cabinet','123','w'),('b','Second','456','w'),('x','Other','789','outside');
 CREATE TABLE documents(id TEXT,workspace_id,client_id,created_at,updated_at,intake_period,kind,status,name,data,duplicate_key,source,note);
 CREATE TABLE journal_drafts_source_view(workspace_id,client_id,archived_at,source_document_id,legacy_source_document_id);`);
 const add=db.prepare("INSERT INTO documents VALUES(?,?,?,'2027-01-02 09:00:00','1',?,'invoice',?,'scan.pdf',?,NULL,NULL,NULL)");
 for(let i=0;i<301;i++)add.run(String(i).padStart(3,'0'),'w','a',i<102?'2026-12':'2027-01',i?'approved':'review',JSON.stringify({date:'2026-12-12',number:'F'+i,seller:{name:i?'Other':'Needle'}}));
 add.run('bad','w','b',null,'review','invalid');
 add.run('outside','outside','x','2026-12','review','{}');
 return db;
}
const query=(db,[sql,...args])=>db.prepare(sql).all(...args);
test('full scoped counts, missing data, separate month filters, search beyond 300, cursor ties',()=>{
 const db=fixture(),read=q=>documentIndex(new URLSearchParams(q),'w');
 assert.deepEqual(db.prepare(reviewCountsSQL).all('w').map(r=>[r.client_id,r.n]),[['a',1]]);
 assert.equal(query(db,read('q=needle&status=review').rows)[0].id,'000');
 assert.equal(query(db,read('period=unknown').rows)[0].id,'bad');
 assert.equal(query(db,read('mode=received&period=2026-12').rows).length,0);
 assert.equal(query(db,read('mode=date&period=2026-12').counts).reduce((s,r)=>s+r.n,0),301);
 const ids=[];let cursor={};
 for(;;){
  const rows=query(db,read({period:'2026-12',...cursor}).rows).slice(0,40);
  if(!rows.length)break;
  ids.push(...rows.map(x=>x.id));cursor={before:rows.at(-1).created_at,before_id:rows.at(-1).id};
 }
 assert.equal(ids.length,102);assert.equal(new Set(ids).size,102);
 assert.throws(()=>read('mode=bad'));assert.throws(()=>read('period=2026-13'));
});
test('101 approved invoices, scope, version drift, explicit selection and duplicate protection',async()=>{
 const db=fixture(),list=(ids,page)=>query(db,invoiceQuery('w','a','2026-12',ids,page));
 const first=list(null,0).slice(0,100),last=list(null,1);
 assert.equal(first.length,100);assert.equal(last.length,1);assert.equal(last[0].id,'101');
 assert.equal(list(['000','102','outside','bad'],0).length,0);
 const preview=()=>invoicePreview(list(['001'],0),{id:'a',cui:'123'},'2026-12',{sha:s=>createHash('sha256').update(s).digest('hex'),validateInvoice:()=>[],cui:String});
 const [x]=await preview();assert.equal(selectionMap([x]).get('001'),x.version);
 assert.equal(selectionMap([x,x]),null);assert.equal(selectionMap([]),null);
 db.exec("UPDATE documents SET data='{}' WHERE id='001'");
 assert.notEqual((await preview())[0].version,x.version);
 db.exec("INSERT INTO journal_drafts_source_view VALUES('w','a',NULL,'001',NULL)");
 assert.match((await preview())[0].issue,/Ciornă/);
});

test('archived search shares active filters and a stable, scoped cursor',()=>{
 const db=fixture();
 db.exec("CREATE TABLE archived_documents AS SELECT *, 'r' archive_revision,'archived' lifecycle_state,'2027-02-01' archived_at FROM documents; DELETE FROM documents");
 const read=q=>query(db,documentIndex(new URLSearchParams(q),'w').rows);
 assert.equal(read('q=needle').length,0);
 for(const q of ['needle','F0','123','scan.pdf']){
  assert.equal(read('archive=archived&client=a&status=review&q='+q)[0].id,'000');
 }
 const ids=[];let cursor={};
 for(;;){
  const page=read({archive:'archived',...cursor}).slice(0,40);
  if(!page.length)break;
  ids.push(...page.map(r=>r.id));cursor={before:page.at(-1).created_at,before_id:page.at(-1).id};
 }
 assert.equal(ids.length,302);assert.equal(new Set(ids).size,302);
 assert(!ids.includes('outside'));assert.throws(()=>read('archive=everything'));db.close();
});

test('month range has strict bounds, explicit selection, deterministic breakdown and version binding',async()=>{
 const db=fixture();
 db.exec("DELETE FROM documents WHERE id NOT IN ('001','002','102','103','104','outside')");
 const list=end=>query(db,invoiceQuery('w','a','2026-12',null,0,end));
 assert.equal(list().length,2);assert.equal(list('2027-01').length,5);
 assert.throws(()=>list('2026-11'));assert.throws(()=>list('2026-13'));
 const preview=end=>invoicePreview(list(end),{id:'a',cui:'123'},['2026-12',end],{sha:s=>createHash('sha256').update(s).digest('hex'),validateInvoice:()=>[],cui:String});
 const single=await preview('2026-12'),both=await preview('2027-01');
 assert.notEqual(single[0].version,both[0].version);
 assert.deepEqual(both.map(i=>i.period),['2026-12','2026-12','2027-01','2027-01','2027-01']);db.close();
});
