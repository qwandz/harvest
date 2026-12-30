import test from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';import {extractText} from '../src/documents.js';import {detectFiscalKind,encodeOCRPasses} from '../src/ocr-fiscal.js';import {ocrRecoveryAdvice} from '../src/ocr-recovery-ui.js';
const invoice='FACTURA SERIA AB NR. 1234\nDATA EMITERII FACTURII: 15.12.2026 DATA SCADENTA: 15.01.2027\nFurnizor: Firma test SRL\nCUI RO87654321\nClient: Client test SRL\nCUI 12345678\nFACTURA CURENTA: 121,00 LEI\nTOTAL FARA TVA: 100,00\nTOTAL TVA: 21,00\nSOLD ANTERIOR: 50,00\nTOTAL DE ACHITAT: 171,00 LEI';
const receipt='BON FISCAL NR. 123\n15.12.2026\nTOTAL LEI 21,50';
test('explicit invoice layout and issue/date labels isolate a current invoice from the payable balance',()=>{
 assert.deepEqual(detectFiscalKind(invoice),{kind:'invoice',mixed:false});
 assert.deepEqual(detectFiscalKind(receipt),{kind:'receipt',mixed:false});
 assert.deepEqual(detectFiscalKind(encodeOCRPasses({text:invoice,confidence:90},{text:receipt,confidence:85})),{kind:null,mixed:true});
 assert.deepEqual(detectFiscalKind(encodeOCRPasses({text:invoice,confidence:10},null)),{kind:null,mixed:false});
 const wrong=extractText(invoice,'receipt',null),right=extractText(invoice,'invoice',null);
 assert.equal(wrong.total,null);assert.equal(right.number,'AB 1234');assert.equal(right.date,'2026-12-15');assert.equal(right.due,'2027-01-15');assert.equal(right.net,100);assert.equal(right.vat,21);assert.equal(right.total,121);assert.equal(right.payable,171);assert.equal(right.buyer.cui,'12345678');
 const guidance=ocrRecoveryAdvice(invoice,'receipt',{flags:wrong.flags});assert.equal(guidance.suggested,'invoice');assert(guidance.show);assert.equal(ocrRecoveryAdvice(invoice+'\n'+receipt,'receipt').mixed,true);
});
function adapter(db){return{prepare(s){return{bind(...args){return{first:async()=>db.prepare(s).get(...args)??null,run:async()=>db.prepare(s).run(...args),all:async()=>({results:db.prepare(s).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{const result=[];for(const s of statements)result.push(await s.run());db.exec('COMMIT');return result}catch(e){db.exec('ROLLBACK');throw e}}}}
test('owner explicitly reclassifies untouched scan, fills correct invoice form, preserves original and blocks linked/edited/approved/foreign documents',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const storage=new Map(),env={DB:adapter(db),FILES:{put:async(k,b)=>storage.set(k,new Uint8Array(b)),get:async k=>storage.has(k)?{arrayBuffer:async()=>storage.get(k).slice().buffer}:null,delete:async k=>storage.delete(k)},BOOTSTRAP_SECRET:'synthetic-kind-review-bootstrap-1234',TOKEN_ENCRYPTION_KEY:'synthetic-kind-review-test-key-123456789'},origin='https://example.invalid',password='synthetic-kind-review-password-42';let ip=0;
 const call=async(path,method='GET',data,cookie='',code=200)=>{const headers={Origin:origin,Cookie:cookie,'CF-Connecting-IP':'192.0.2.'+(++ip%200+1)};if(data&&!(data instanceof FormData))headers['Content-Type']='application/json';const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body:data instanceof FormData?data:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return {...await r.json(),cookie:r.headers.get('set-cookie')?.split(';')[0]}};
 const p='/document-kind-review/';
 try{
  const a=await call('/setup','POST',{workspace:'Synthetic owner',name:'Owner',username:'kind-owner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password});
  const f=await call('/register','POST',{workspace:'Foreign',name:'Foreign',username:'foreign-kind-owner',password,password_confirmation:password,pilot_ack:true});
  const c=(await call('/clients','POST',{name:'Synthetic firm',cui:'12345678'},a.cookie,201)).client,fc=(await call('/clients','POST',{name:'Foreign firm',cui:'87654321'},f.cookie,201)).client;
  const invite=await call('/invite','POST',{client_id:c.id,email:'portal@example.invalid'},a.cookie),portal=await call('/invite/redeem','POST',{code:new URL(invite.link).hash.split('=')[1],username:'kind-client',name:'Portal',password});
  const upload=async(user,firm,k)=>{const data=new FormData();data.append('file',new File([new Uint8Array([255,216,255,k,217])],crypto.randomUUID()+'.jpeg',{type:'image/jpeg'}));data.append('kind','receipt');data.append('period','2026-12');if(firm)data.append('client_id',firm.id);return (await call('/documents','POST',data,user.cookie,201)).id};
  const foreign=await upload(f,fc,1),id=await upload(portal,null,2),saved=await upload(a,c,3),linked=await upload(a,c,4),approved=await upload(a,c,5);
  const row=db.prepare('SELECT * FROM documents WHERE id=?').get(id),preview=await call(p+id,'GET',null,a.cookie);assert(preview.eligible);
  const reclass={kind:'invoice',revision:preview.revision,raw_text:invoice,confirm:true};
  await call(p+foreign,'GET',null,a.cookie,404);await call(p+id,'GET',null,portal.cookie,403);await call(p+id,'POST',reclass,f.cookie,404);await call(p+id,'POST',{...reclass,confirm:false},a.cookie,400);
  await call(p+id,'POST',reclass,a.cookie);const after=db.prepare('SELECT * FROM documents WHERE id=?').get(id);assert.equal(after.kind,'invoice');assert.equal(after.status,'review');assert.equal(after.sha256,row.sha256);assert.equal(after.object_key,row.object_key);assert.equal(after.intake_period,row.intake_period);assert.equal(after.uploader,row.uploader);assert.deepEqual(storage.get(after.object_key),new Uint8Array([255,216,255,2,217]));
  const data=JSON.parse(after.data);assert.equal(data.total,121);assert.equal(data.payable,171);assert.equal(data.date,'2026-12-15');assert.equal(data.due,'2027-01-15');assert.equal(data.reverse,null);assert.equal(data.cashVAT,null);
  assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action='document.reclassified' AND target=?").get(id).n,1);
  await call(p+id,'POST',{...reclass,kind:'z'},a.cookie,409);
  const docSaved=(await call('/documents/'+saved,'GET',null,a.cookie)).document;await call('/documents/'+saved,'PATCH',{data:{...docSaved.data,total:44},note:'manual confirmation'},a.cookie);const prior=await call(p+saved,'GET',null,a.cookie);assert(!prior.eligible);await call(p+saved,'POST',{...reclass,revision:prior.revision},a.cookie,409);assert.equal(JSON.parse(db.prepare('SELECT data FROM documents WHERE id=?').get(saved).data).total,44);
  const linkedRow=db.prepare('SELECT workspace_id FROM documents WHERE id=?').get(linked);const task=await call('/tasks','POST',{client_id:c.id,period:'2026-12',kind:'receipt',title:'Synthetic request'},a.cookie,201);
  db.prepare('INSERT INTO workflow_task_documents(task_id,document_id) VALUES(?,?)').run(task.id,linked);
  const linkedPreview=await call(p+linked,'GET',null,a.cookie);await call(p+linked,'POST',{...reclass,revision:linkedPreview.revision},a.cookie,409);assert.equal(db.prepare('SELECT kind FROM documents WHERE id=?').get(linked).kind,'receipt');
  const docApproved=(await call('/documents/'+approved,'GET',null,a.cookie)).document;await call('/documents/'+approved+'/approve','POST',{data:{...docApproved.data,date:'2026-12-15',total:21.5,currency:'RON'},confirm:true},a.cookie);const ap=await call(p+approved,'GET',null,a.cookie);assert(!ap.eligible);await call(p+approved,'POST',{...reclass,revision:ap.revision},a.cookie,409);
  assert.equal(db.prepare("SELECT count(*) n FROM audit WHERE action='document.reclassified'").get().n,1);
 }finally{db.close()}
});
