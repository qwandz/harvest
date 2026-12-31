import test from 'node:test';
import assert from 'node:assert/strict';
import {pathStages} from '../src/month-path-stages.js';
import {openCabinet,PASSWORD,SECRET} from './support/cabinet.js';
const zero={id:'c',docs:0,review:0,approved:0,exported:0,asked:0,bank_rows:0,bank_open:0,decl:0,decl_open:0,decl_late:0};
test('a firm nothing is known about is never shown as done',()=>assert(pathStages(zero).every(s=>s.state==='unknown'&&s.act)));
test('each stage opens its own exception',()=>{
 const r={...zero,docs:9,review:2,first_review:'d1',approved:3,asked:1,bank_rows:4,bank_open:1,first_bank:'s1',decl:2,decl_open:1,decl_late:1},by=x=>Object.fromEntries(pathStages(r,x).map(s=>[s.id,s]));
 const a=by([]);assert.deepEqual([a.acte.act,a.verificare.act,a.banca.statement,a.declaratii.urgent,a.predare.act],['client-hub:c','review:d1','s1',true,'client-docs:c']);
 const b=by([{client_id:'c',state:'check',id:'x'},{client_id:'c',state:'ready',id:'y'}]);assert.equal(b.verificare.act,'review:x');assert.equal(b.predare.step,'ready');
 assert.equal(by([{client_id:'altul',state:'check',id:'x'}]).verificare.act,'review:d1');assert.equal(by([{client_id:'c',state:'clean',id:'x'}]).verificare.step,'clean');
});
test('the path counts one month of one cabinet, bank rows by their own date',{timeout:60000},async()=>{
 const c=await openCabinet();try{
  const owner=await c.enter('/setup',{workspace:'Synthetic',name:'Owner',username:'path',email:'path@example.invalid',secret:SECRET,password:PASSWORD}),a=(await c.post('/clients',{name:'A',cui:'12345678'},owner,201)).client.id,b=(await c.post('/clients',{name:'B',cui:'23456789'},owner,201)).client.id;
  const {ws,me}=await c.DB.prepare('SELECT workspace_id ws,id me FROM users LIMIT 1').first();
  const doc=(id,status,date)=>c.DB.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,name,kind,status,data,object_key,mime,sha256) VALUES(?,?,?,?,'upload',?,'invoice',?,?,?,'application/xml',?)").bind(id,ws,a,me,id,status,JSON.stringify({date,number:id,net:1,vat:0,total:1}),'k'+id,'s'+id).run();
  await doc('d1','review','2026-12-02');await doc('d2','approved','2026-12-03');await doc('d3','review','2026-11-03');
  const rows=JSON.stringify([{date:'2026-12-31',cents:-500},{date:'2026-12-30',cents:700},{date:'2027-01-02',cents:900}]);
  await c.DB.prepare("INSERT INTO bank_statements(id,workspace_id,client_id,user_id,account,name,format,signature,source,rows,row_count,date_from,date_to,credit,debit) VALUES('st',?,?,?,'x','x','csv','x','x',?,3,'2026-12-30','2027-01-02',1600,500)").bind(ws,a,me,rows).run();
  await c.DB.prepare("INSERT INTO bank_links(statement_id,row_index,document_id,user_id) VALUES('st',1,'d2',?)").bind(me).run();
  const get=(q,o)=>c.json('/month-path?'+q,o),r=Object.fromEntries((await get('period=2026-12',{cookie:owner})).rows.map(x=>[x.id,x]));
  assert.deepEqual([r[a].docs,r[a].review,r[a].first_review,r[a].approved,r[a].bank_rows,r[a].bank_open,r[a].first_bank],[2,1,'d1',1,2,1,'st']);assert.equal(r[b].docs+r[b].bank_rows+r[b].decl,0);
  const jan=(await get('period=2027-01',{cookie:owner})).rows.find(x=>x.id===a);assert.deepEqual([jan.docs,jan.bank_open],[0,1]);
  assert.deepEqual((await get('period=2026-12&client='+a,{cookie:owner})).rows,[r[a]],'one firm gets the same row');assert.deepEqual((await get('period=2026-12&client=unknown',{cookie:owner})).rows,[]);
  await get('period=2026-13',{cookie:owner,code:400});await get('period=2026-12',{code:401});
 }finally{await c.close()}
});
