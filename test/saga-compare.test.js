import test from 'node:test';
import assert from 'node:assert/strict';
import {parseTable,guessColumns,cellCents,compareBatch,batchInvoice,validColumns} from '../src/saga-compare.js';
import {openCabinet,seedCabinet} from './support/cabinet.js';
const ME='12345678',inv=(id,number,cui,net,vat,lines=[{account:'371',net}])=>batchInvoice({id,data:{number,seller:{cui,name:'F '+cui},buyer:{cui:ME},net,vat,total:net+vat,lines}},ME);
const HEAD='Nr. document\tCod fiscal\tBaza\tTVA\tTotal\tCont\n',run=(list,text)=>{const rows=parseTable(HEAD+text);return compareBatch(list,rows,guessColumns(rows[0]))};
test('amounts and tables read the way SAGA and Excel write them',()=>{
 assert.deepEqual(['1.234,50','1234.5','1,234.50','1.234','-3,00','12 000,00 lei','x',''].map(cellCents),[123450,123450,123450,123400,-300,1200000,null,null]);
 assert.deepEqual(parseTable('\ufeffNr;Total\r\n"A;1";"2,00"\r\n;\r\n'),[['Nr','Total'],['A;1','2,00']]);assert.throws(()=>parseTable('Nr;Total'),/titluri/);
 assert.deepEqual(guessColumns(['Data','Numar','CIF','Baza','Valoare TVA','Total','Cont']),{number:1,cui:2,net:3,vat:4,total:5,account:6});
 assert(!validColumns({number:0,total:0,cui:-1,net:-1,vat:-1,account:-1},3));assert(!validColumns({number:0,total:9,cui:-1,net:-1,vat:-1,account:-1},3));
});
test('an invoice over several rows is one invoice; every difference is named',()=>{
 const list=[inv('a','0012','RO111',300,63,[{account:'371',net:200},{account:'628',net:100}]),inv('b','B 7','222',100,21),inv('c','C1','333',50,10.5),inv('d','D1','444',10,2.1)];
 const r=run(list,'12\t111\t200,00\t42,00\t242,00\t371\n12\t111\t100,00\t21,00\t121,00\t628\nB7\t222\t100,00\t19,00\t119,00\t607\nC1\t999\t50,00\t10,50\t60,50\t371\nALTA\t5\t1,00\t0\t1,00\t371');
 assert.deepEqual(r.rows.map(x=>[x.id,x.issues.map(i=>i.field)]),[['a',[]],['b',['vat','total','account']],['c',['cui']],['d',['missing']]]);assert.deepEqual([r.matched,r.other_rows,r.partners,r.totals.net],[1,1,4,46000]);
});
test('one number from two partners needs the partner column; an unread amount is a difference',()=>{
 const list=[inv('a','1','111',100,0),inv('b','1','222',200,0)],text='1\t111\t100\t0\t100\t371\n1\t222\t200\t0\t200\t371';assert.equal(run(list,text).matched,2);
 const rows=parseTable(HEAD+text),r=compareBatch(list,rows,{...guessColumns(rows[0]),cui:-1});assert.equal(r.matched,0);assert.equal(r.rows[0].issues[0].field,'ambiguous');
 assert.equal(run([list[0]],'1\t111\t#####\t0\t100\t371').rows[0].issues[0].saga,null);
});
test('the server compares the stored batch itself and keeps the report',{timeout:90000},async()=>{
 const c=await openCabinet();try{
  const s=await seedCabinet(c),a=s.clients[0],{ws,me}=await c.DB.prepare("SELECT c.workspace_id ws,u.id me FROM clients c JOIN users u ON u.workspace_id=c.workspace_id AND u.role='accountant' WHERE c.id=?").bind(a.id).first();
  await c.DB.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,name,kind,status,data,object_key,mime,sha256) VALUES('x1',?,?,?,'upload','x','invoice','exported',?,'k','application/xml','s')").bind(ws,a.id,me,JSON.stringify({number:'F 1',net:100,vat:21,total:121,seller:{cui:'9',name:'F'},buyer:{cui:a.cui},lines:[{account:'371',net:100}]})).run();
  await c.DB.prepare("INSERT INTO exports(id,workspace_id,client_id,user_id,document_ids,object_key) VALUES('e1',?,?,?,'[\"x1\"]','k')").bind(ws,a.id,me).run();
  const b={export_id:'e1',edition:'C',place:'test',table:'Nr;Total\nF1;120,00',columns:{number:0,total:1,cui:-1,net:-1,vat:-1,account:-1},confirm:true};
  await c.post('/saga-compare',{...b,confirm:false},s.owner,400);await c.post('/saga-compare',{...b,edition:'X'},s.owner,400);await c.post('/saga-compare',{...b,export_id:'nu'},s.owner,404);await c.post('/saga-compare',b,s.client,403);
  assert.equal((await c.post('/saga-compare',b,s.owner,201)).differences,1);assert.equal((await c.post('/saga-compare',{...b,table:'Nr;Total\nF1;121,00'},s.owner,201)).differences,0);
  assert.deepEqual((await c.json('/saga-compare?export=e1',{cookie:s.owner})).reports.map(r=>r.differences),[0,1]);await assert.rejects(c.DB.prepare('UPDATE saga_comparisons SET differences=0').run(),/saga_comparison_fixed/);
 }finally{await c.close()}
});
