import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {createHash,randomUUID} from 'node:crypto';
import {handleSagaReceipts} from '../src/saga-receipts-api.js';
import {receiptSourceIssues,receiptClassificationIssues,sagaReceiptXML,receiptIdentity,receiptCollisionSQL} from '../src/saga-receipt.js';
const firm={id:'firm-a',name:'Synthetic Buyer & Co',cui:'23456789'};
const classification={type:'B',description:'Synthetic & Office',account:'628',deduction:'normal',vat_rate:21,confirm_single_rate:true,confirm_normal:true,confirm_purchase:true};
const data=(n)=>({kind:'receipt',number:String(n),date:'2026-12-15',currency:'RON',seller:{name:'Synthetic <Seller>',cui:'RO12345678'},receiptBuyerCui:'',net:100,vat:21,total:121,receiptVatRate:21,receiptItems:[{description:'Sample',quantity:1,unitPrice:121,gross:121}],flags:[]});
test('documented B/C receipt XML and exact accounting treatment only',()=>{
 const d=data('0001'),xml=sagaReceiptXML([{id:'d1',data:d,classification}],firm,'2026-12');
 assert.match(xml,/<FacturaTip>B<\/FacturaTip>/);assert.match(xml,/<ClientCIF>23456789<\/ClientCIF>/);assert.match(xml,/<FacturaNumar>0001<\/FacturaNumar>/);assert.match(xml,/<FacturaData>15.12.2026<\/FacturaData>/);assert.match(xml,/<Valoare>100.00<\/Valoare><ProcTVA>21<\/ProcTVA><TVA>21.00<\/TVA>/);assert.match(xml,/<Cont>628<\/Cont>/);assert.match(xml,/Synthetic &lt;Seller&gt;/);assert.doesNotMatch(xml,/Plati|Incasari|TipDeducere/);
 assert.deepEqual(d.receiptBuyerCui,'');const withCif={...d,receiptBuyerCui:'RO23456789'};
 assert.match(sagaReceiptXML([{id:'d1',data:withCif,classification:{...classification,type:'C',deduction:'N50'}}],firm,'2026-12'),/<FacturaTip>C<\/FacturaTip>/);
 assert.match(sagaReceiptXML([{id:'d1',data:withCif,classification:{...classification,type:'C',deduction:'N50'}}],firm,'2026-12'),/<TipDeducere>N50<\/TipDeducere>/);
 for(const [src,cls] of [[{...d,total:121.01},classification],[{...d,vat:20.99,total:120.99},classification],[{...d,number:''},classification],[{...d,date:'2026-02-30'},classification],[{...d,receiptBuyerCui:'12345678'},classification],[{...d,flags:['Mai multe cote TVA tipărite']},classification],[d,{...classification,type:'C'}],[withCif,classification],[d,{...classification,confirm_normal:false}],[d,{...classification,account:''}],[d,{...classification,deduction:''}]])assert.ok(receiptClassificationIssues(src,firm,'2026-12',cls).length);
 assert.throws(()=>sagaReceiptXML([{id:'1',data:d,classification},{id:'2',data:d,classification}],firm,'2026-12'),/duplicate/);
 assert.ok(receiptSourceIssues({...d,total:null},firm,'2026-12').length);
});
function fixture(){
 const db=new DatabaseSync(':memory:');db.exec(`CREATE TABLE sessions(hash TEXT,user_id TEXT,expires INTEGER); CREATE TABLE users(id TEXT,workspace_id TEXT,role TEXT); CREATE TABLE team_members(user_id TEXT);
 CREATE TABLE clients(id TEXT,workspace_id TEXT,cui TEXT,name TEXT);
 CREATE TABLE journal_drafts_source_view(workspace_id TEXT,client_id TEXT,source_document_id TEXT,legacy_source_document_id TEXT,archived_at TEXT);
 CREATE TABLE documents(id TEXT PRIMARY KEY,workspace_id TEXT,client_id TEXT,name TEXT,kind TEXT,status TEXT,data TEXT,duplicate_key TEXT,sha256 TEXT,object_key TEXT,created_at TEXT DEFAULT CURRENT_TIMESTAMP,updated_at TEXT DEFAULT CURRENT_TIMESTAMP,intake_period TEXT);
 CREATE TABLE exports(id TEXT PRIMARY KEY,workspace_id TEXT,client_id TEXT,user_id TEXT,document_ids TEXT,object_key TEXT,saga_state TEXT DEFAULT 'not_sent');
 CREATE TABLE audit(id TEXT PRIMARY KEY,workspace_id TEXT,user_id TEXT,action TEXT,target TEXT,detail TEXT);
 INSERT INTO users VALUES('owner','wa','accountant'),('other','wb','accountant'); INSERT INTO sessions VALUES('owner-cookie','owner',1000),('other-cookie','other',1000);
 INSERT INTO clients VALUES('firm-a','wa','23456789','Synthetic Buyer & Co'),('firm-b','wb','45678912','Other Synthetic');`);
 const add=(id,d=data(id),status='approved',kind='receipt',space='wa',client='firm-a',identity=receiptIdentity(d))=>db.prepare('INSERT INTO documents(id,workspace_id,client_id,name,kind,status,data,duplicate_key,sha256,object_key,intake_period) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(id,space,client,id+'.jpg',kind,status,JSON.stringify(d),identity,'a'.repeat(64),space+'/'+client+'/'+id,'2026-12');
 const files=new Map(),hooks={},hash=x=>createHash('sha256').update(String(x)).digest('hex'),err=(status,msg)=>Object.assign(Error(msg),{status});
 const h={sha:x=>x.endsWith('-cookie')?x:hash(x),uuid:randomUUID,now:()=>100,tokenFrom:req=>req.headers.get('Cookie'),accountant:u=>{if(u.role!=='accountant')throw err(403,'role')},err,ok:(v,m)=>{if(!v)throw err(400,m)},limit:async()=>{},reservePilot:async()=>{},first:(env,s,...a)=>db.prepare(s).get(...a),all:(env,s,...a)=>db.prepare(s).all(...a),sql:(env,s,...a)=>({s,a}),json:(v,status=200)=>Response.json(v,{status}),checkClient:(env,u,id)=>{const c=db.prepare('SELECT * FROM clients WHERE id=? AND workspace_id=?').get(id,u.workspace_id);if(!c)throw err(404,'firm');return c}};
 const env={DB:{batch:async(stmts)=>{hooks.beforeBatch?.();db.exec('BEGIN');try{const r=stmts.map(x=>/RETURNING id$/i.test(x.s)?{results:db.prepare(x.s).all(...x.a),meta:{changes:999}}:{meta:{changes:Number(db.prepare(x.s).run(...x.a).changes)}});db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}}},FILES:{put:async(key,xml)=>{files.set(key,xml);hooks.afterPut?.()},delete:async key=>files.delete(key)}};
 const owner={id:'owner',workspace_id:'wa',role:'accountant'},other={id:'other',workspace_id:'wb',role:'accountant'},guest={id:'guest',workspace_id:'wa',role:'client'};
 const call=async(path,b=null,wanted=200,u=owner)=>{const req=new Request('https://synthetic.invalid/api/saga-receipts'+path,{method:b?'POST':'GET',headers:{Cookie:u.id+'-cookie','Content-Type':'application/json'},body:b?JSON.stringify(b):undefined});let res;try{res=await handleSagaReceipts(req,env,u,h)}catch(e){assert.equal(e.status,wanted,e.stack);return null}assert.equal(res.status,wanted);return res.json()};
 const list=()=>call('?client=firm-a&period=2026-12'),classify=async(rows,cls=classification)=>call('/classify',{client_id:firm.id,period:'2026-12',items:rows.map(r=>({id:r.id,revision:r.revision,classification:cls}))});
 const preview=ids=>call('/preview',{client_id:firm.id,period:'2026-12',ids});const confirm=(p,code=201)=>call('/confirm',{client_id:firm.id,period:'2026-12',ids:p.ids,preview_sha256:p.preview_sha256,confirm:true},code);
 return {db,add,files,hooks,call,list,classify,preview,confirm,other,guest};
}
test('40 verified receipts classify, preview and atomically create one SAGA file; never transmit',async()=>{
 const f=fixture();try{
  const ids=Array.from({length:40},(_,i)=>'r'+String(i).padStart(2,'0'));for(const id of ids)f.add(id);
  f.add('foreign',data('1'),'approved','receipt','wb','firm-b');f.add('review',data('review'),'review');f.add('z',data('z'),'approved','z');
  await f.call('?client=firm-a&period=2026-12',null,404,f.other);await f.call('?client=firm-a&period=2026-12',null,403,f.guest);
  let list=await f.list();assert.equal(list.documents.length,41);assert.equal(list.documents.filter(r=>r.ready).length,0);assert.equal(list.documents.find(r=>r.id==='review').issues.length>0,true);
  const chosen=list.documents.filter(r=>ids.includes(r.id));assert.equal((await f.classify(chosen)).saved,40);
  assert.equal(f.db.prepare("SELECT count(*) n FROM documents WHERE status='approved' AND json_extract(data,'$.sagaReceiptDraft.version')=1").get().n,40);
  list=await f.list();assert.equal(list.documents.filter(r=>r.ready).length,40);
  const p=await f.preview(ids);assert.equal(p.totals.total,'4840.00');assert.equal(p.totals.net,'4000.00');assert.equal(p.totals.vat,'840.00');assert.equal(f.files.size,0);
  const r=await f.confirm(p);assert.equal(r.count,40);assert.equal(r.state,'file_created');assert.equal(f.files.size,1);const xml=[...f.files.values()][0];assert.equal((xml.match(/<Factura>/g)||[]).length,40);
  assert.equal(f.db.prepare("SELECT count(*) n FROM exports WHERE saga_state='not_sent'").get().n,1);
  assert.equal(f.db.prepare("SELECT count(*) n FROM documents WHERE status='exported' AND json_extract(data,'$.sagaReceipt.classification.type')='B'").get().n,40);
  assert.equal(f.db.prepare("SELECT count(*) n FROM documents WHERE status='exported' AND json_extract(data,'$.receiptBuyerCui')=''").get().n,40);
  await f.confirm(p,409);assert.equal(f.files.size,1);
 }finally{f.db.close()}
});
test('stale source, duplicate receipt/invoice (legacy JSON), mixed scope and racing writes are blocked',async()=>{
 const f=fixture();try{
  f.add('a',data('001'));f.add('b',data('002'));f.add('duplicate',data('002'),'review','invoice','wa','firm-a',null);
  let rows=(await f.list()).documents;assert.ok(rows.find(x=>x.id==='b').issues.some(x=>x.includes('același')));
  await f.classify([rows.find(x=>x.id==='a')]);let p=await f.preview(['a']);
  f.add('late-duplicate',data('001'),'review');await f.confirm(p,409);f.db.exec("DELETE FROM documents WHERE id='late-duplicate'");
  const old=(await f.list()).documents.find(x=>x.id==='a');f.db.prepare("UPDATE documents SET data=? WHERE id='a'").run(JSON.stringify({...data('001'),total:121.01}));
  await f.call('/classify',{client_id:firm.id,period:'2026-12',items:[{id:'a',revision:old.revision,classification}]},409);await f.confirm(p,409);
  f.db.prepare("UPDATE documents SET data=? WHERE id='a'").run(JSON.stringify(data('001')));
  rows=(await f.list()).documents;await f.classify([rows.find(x=>x.id==='a')]);p=await f.preview(['a']);
  f.hooks.afterPut=()=>{f.add('racing-duplicate',data('001'),'approved','invoice','wa','firm-a',null)};await f.confirm(p,409);assert.equal(f.files.size,0);assert.equal(f.db.prepare('SELECT count(*) n FROM exports').get().n,0);assert.equal(f.db.prepare("SELECT status FROM documents WHERE id='a'").get().status,'approved');
  assert.equal(f.db.prepare("SELECT "+receiptCollisionSQL('d',{exportedReceiptsOnly:true})+" n FROM documents d WHERE d.id='racing-duplicate'").get().n,0);
 }finally{f.db.close()}
});

test('receipt classification and export blocked by an active linked or legacy draft',async()=>{const f=fixture();try{f.add('r',data('123'));let rows=(await f.list()).documents;await f.classify(rows);const p=await f.preview(['r']);f.db.prepare('INSERT INTO journal_drafts_source_view(workspace_id,client_id,source_document_id) VALUES(?,?,?)').run('wa','firm-a','r');rows=(await f.list()).documents;assert(rows[0].issues.some(x=>x.includes('ciornă')));await f.call('/classify',{client_id:firm.id,period:'2026-12',items:rows.map(r=>({id:r.id,revision:r.revision,classification}))},409);await f.confirm(p,409);assert.equal(f.files.size,0);f.db.exec("UPDATE journal_drafts_source_view SET archived_at='2026-12-15'");const fresh=await f.preview(['r']);f.hooks.afterPut=()=>f.db.prepare('INSERT INTO journal_drafts_source_view(workspace_id,client_id,legacy_source_document_id) VALUES(?,?,?)').run('wa','firm-a','r');await f.confirm(fresh,409);assert.equal(f.files.size,0);assert.equal(f.db.prepare('SELECT count(*) n FROM exports').get().n,0);assert.equal(f.db.prepare("SELECT status FROM documents WHERE id='r'").get().status,'approved')}finally{f.db.close()}});
