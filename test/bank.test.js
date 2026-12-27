import {parseBankMT940} from '../src/bank-mt940.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {inspectBankCSV,parseBankCSV,parseBankCamt,bankCents,bankDate,bankTotals,bankReviewCSV,matchBankInvoice} from '../src/bank.js';
import worker from '../src/worker.js';
const csv='Data;Descriere;Debit;Credit;Referinta;Moneda\n01.12.2026;"Plată; factură INV-123";1.234,56;;TX1;RON\n02.12.2026;=HYPERLINK("x");;150,00;TX2;RON'.replace('=HYPERLINK("x")','"=HYPERLINK(""x"")"');
const map={...inspectBankCSV(csv,';').map,delimiter:';',mode:'split',decimal:','};
const camt='<?xml version="1.0"?><Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08"><BkToCstmrStmt><Stmt><Acct><Id><IBAN>RO00TEST0000000000000000</IBAN></Id><Ccy>RON</Ccy></Acct><Ntry><Amt Ccy="RON">1234.56</Amt><CdtDbtInd>DBIT</CdtDbtInd><Sts><Cd>BOOK</Cd></Sts><BookgDt><Dt>2026-12-01</Dt></BookgDt><AcctSvcrRef>TX1</AcctSvcrRef><NtryDtls><TxDtls><RmtInf><Ustrd>Plată INV-123</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry></Stmt></BkToCstmrStmt></Document>';
test('Papa Parse handles Romanian amounts, quoted delimiters, direction, dates and dangerous CSV cells',()=>{
 const rows=parseBankCSV(csv,map);assert.equal(rows[0].cents,-123456);assert.equal(rows[1].cents,15000);assert.equal(rows[0].description,'Plată; factură INV-123');
 assert.deepEqual(bankTotals(rows),{credit:15000,debit:123456});assert.equal(bankCents('1,234.56','.'),123456);assert.equal(bankDate('29/02/2028'),'2028-02-29');
 assert.throws(()=>bankDate('29/02/2027'));assert.throws(()=>bankCents('1.23,4',','));assert.throws(()=>parseBankCSV(csv.replace('TX2;RON','TX2;EUR'),map));
 assert.throws(()=>parseBankCSV(csv.replace('1.234,56;;','1.234,56;1,00;'),map));assert.match(bankReviewCSV(rows),/'=HYPERLINK/);
 assert.throws(()=>parseBankCSV('Data;Suma\n2026-12-01;12',map));
});
test('CAMT.053 private local XML parser accepts booked individual RON entries only',()=>{
 const r=parseBankCamt(camt);assert.equal(r.rows[0].cents,-123456);assert.equal(r.rows[0].reference,'TX1');assert.equal(r.account,'RO00TEST0000000000000000');
 for(const x of [camt.replace('RON','EUR'),camt.replace('BOOK','PDNG'),camt.replace('</NtryDtls>','<TxDtls/></NtryDtls>'),camt.replace('<Ntry>','<Ntry><RvslInd>true</RvslInd>'),'<!DOCTYPE x>'+camt])assert.throws(()=>parseBankCamt(x));
});
const mt940=[':20:DEMO-DEC',':25:RO35TEST0000000000000000',':28C:00001/00001',':60F:C261130RON1000,00',':61:2612011201DN150,00NTRFOWNER1//BANK1',':86:Plata exemplu',':61:261202C25,50NTRFOWNER2//BANK2',':86:Incasare exemplu',':62F:C261202RON875,50'].join('\n');
test('strict MT940 final RON text subset: exact signs, dates, IBAN, reconciled balances and stable fingerprint',()=>{
 const p=parseBankMT940(mt940);assert.equal(p.account,'RO35TEST0000000000000000');assert.equal(p.opening.cents,100000);assert.equal(p.closing.cents,87550);assert.equal(p.rows.length,2);assert.equal(p.rows[0].cents,-15000);assert.equal(p.rows[1].cents,2550);assert.equal(p.rows[0].date,'2026-12-01');assert.equal(p.rows[1].date,'2026-12-02');
 assert.equal(p.statement_key,'2026-12-02:1');assert.equal(p.fingerprint,parseBankMT940(mt940.replaceAll('\n','\r\n').replace('Plata exemplu','Plata  exemplu')).fingerprint);
 const cross=mt940.replace('261130','261231').replace('2612011201','2612310101').replaceAll('261202','270102');assert.equal(parseBankMT940(cross).rows[0].date,'2027-01-01');
 for(const input of [
 mt940.replace('RON1000','EUR1000'),mt940.replace('RO35TEST','RO00TEST'),mt940.replace(':62F:',':62M:'),mt940.replace('/00001','/00002'),
 mt940.replace('875,50','875,51'),mt940.replace('DN150','RDN150'),mt940.replace('DN150','DE150'),mt940.replace('150,00','150,001'),
 mt940.replace('2612011201','2612311209'),mt940.replace('261202C','261232C'),mt940.replace('OWNER1//BANK1','OWNER1//BANK1//EXTRA'),
 mt940+'\n'+mt940,mt940.replace(':86:Plata exemplu',':90:unexpected'),'{1:F01}'+mt940,mt940.replace('OWNER1','A'.repeat(17)),
 mt940.replace('Plata exemplu','x'.repeat(500001))
 ])assert.throws(()=>parseBankMT940(input),undefined,input.slice(0,160));
 const many=[':20:BIG',':25:RO35TEST0000000000000000',':28C:2',':60F:C261130RON0,00',...Array.from({length:501},(_,i)=>':61:261201C1,00NTRFX'+i),':62F:C261202RON501,00'].join('\n');assert.throws(()=>parseBankMT940(many),/500/);
});
function adapter(db){return{prepare(sql){return{bind(...args){return{first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}}}
test('bank workflow: parsed on server, private tenant scope, duplicate and overlap prevention, explicit invoice association',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const files=new Map(),env={DB:adapter(db),FILES:{put:async(k,v)=>files.set(k,v),delete:async k=>files.delete(k),get:async k=>({body:files.get(k)})}};
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w,cui] of [['c1','w','12345678'],['c2','w','99999999'],['c3','other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,id,cui);
 for(const [id,w,c,role,char] of [['owner','w',null,'accountant','a'],['cl','w','c1','client','b'],['other','other',null,'accountant','c']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash) VALUES(?,?,?,?,?,?,?)').run(id,w,c,id+'@example.invalid',id,role,'unused');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');
  db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 const inv={number:'INV-123',date:'2026-11-25',currency:'RON',total:1234.56,payable:1234.56,seller:{cui:'87654321',name:'Test Supplier'},buyer:{cui:'12345678',name:'Demo'}};
 for(const [id,client,status,data] of [['a11','c1','approved',inv],['a12','c1','review',inv],['a13','c1','approved',{...inv,number:'OUT',buyer:inv.seller,seller:inv.buyer}],['a14','c2','approved',inv]]){
  db.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,kind,name,mime,object_key,sha256,status,data) VALUES(?,?,?,'owner','upload','invoice',?,'application/xml',?,?,?,?)").run(id,'w',client,id,id,id,status,JSON.stringify(data));
 }
 const origin='https://example.invalid';
 const call=async(path,method='GET',body,who='a',status=200)=>{const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,Cookie:'harvest_session='+who.repeat(64),...(body instanceof FormData?{}:{'Content-Type':'application/json'})},body:body instanceof FormData?body:body?JSON.stringify(body):undefined}),env);assert.equal(r.status,status,path+' '+await r.clone().text());return r.headers.get('content-type').includes('json')?r.json():r.text()};
 const upload=new FormData();upload.append('kind','bank');upload.append('file',new File([csv],'extras.csv',{type:'text/csv'}));const original=await call('/documents','POST',upload,'b',201);assert.equal((await call('/documents/'+original.id,'GET',undefined,'a')).document.kind,'bank');
 const body={client_id:'c1',account:'CONT TEST',name:'Decembrie.csv',format:'csv',raw:csv,map,confirm:true};
 await call('/bank/statements','POST',body,'b',403);await call('/bank/statements','POST',{...body,client_id:'c3'},'a',404);await call('/bank/statements','POST',{...body,confirm:false},'a',400);
 const {id}=await call('/bank/statements','POST',body,'a',201);
 assert.equal((await call('/bank/statements','POST',body)).duplicate,true);
 await call('/bank/statements','POST',{...body,raw:csv.replace('TX1','TX3')},'a',409);
 assert.equal((await call('/bank/statements?client=c1')).statements.length,1);
 await call('/bank/statements/'+id,'GET',undefined,'b',403);await call('/bank/statements/'+id,'GET',undefined,'c',404);
 const st=(await call('/bank/statements/'+id)).statement;assert.equal(st.rows[0].cents,-123456);
 const candidates=(await call('/bank/statements/'+id+'/match?index=0')).candidates;assert.deepEqual(candidates.map(x=>x.id),['a11']);assert.equal(candidates[0].reference,true);
 await call('/bank/statements/'+id+'/match','POST',{index:0,document_id:'a12',confirm:true},'a',400);
 await call('/bank/statements/'+id+'/match','POST',{index:0,document_id:'a11',confirm:true});
 assert.equal((await call('/bank/statements/'+id)).statement.links[0].id,'a11');
 assert.match(await call('/bank/statements/'+id+'/csv'),/a11/);await call('/bank/statements/'+id,'DELETE',{confirm:true},'a',409);await call('/documents/a11','PATCH',{data:inv},'a',409);
 assert.equal(db.prepare('SELECT status FROM documents WHERE id=?').get('a11').status,'approved');
 assert.equal(await call('/bank/statements/'+id+'/original'),csv);
 await call('/bank/statements/'+id+'/match','POST',{index:0,document_id:null});assert.deepEqual((await call('/bank/statements/'+id)).statement.links,{});
 await call('/bank/statements/'+id,'DELETE',{confirm:true},'a');await call('/bank/statements/'+id,'GET',undefined,'a',404);
 const mtBody={client_id:'c1',account:'RO35TEST0000000000000000',name:'Demo.mt940',format:'mt940',raw:mt940,confirm:true};
 await call('/bank/statements','POST',mtBody,'b',403);await call('/bank/statements','POST',{...mtBody,client_id:'c3'},'a',404);await call('/bank/statements','POST',{...mtBody,account:'WRONG'},'a',400);
 await call('/bank/statements','POST',{...mtBody,confirm:false},'a',400);await call('/bank/statements','POST',{...mtBody,raw:mt940.replace('875,50','875,51')},'a',400);
 const saved=await call('/bank/statements','POST',mtBody,'a',201);
 assert.equal((await call('/bank/statements/'+saved.id)).statement.format,'mt940');assert.equal((await call('/bank/statements?client=c1')).statements[0].format,'mt940');
 assert.equal(await call('/bank/statements/'+saved.id+'/original'),mt940);
 assert.equal((await call('/bank/statements','POST',{...mtBody,raw:mt940.replace('Plata exemplu','Descriere schimbata').replaceAll('\n','\r\n')})).duplicate,true);
 await call('/bank/statements','POST',{...mtBody,raw:mt940.replace('DN150,00','DN151,00').replace('875,50','874,50'),overlap:true},'a',409);
 await call('/bank/statements','POST',{...mtBody,raw:mt940.replace('00001/00001','00002/00001').replace('OWNER1','OWNER3')},'a',409);
 assert.equal(db.prepare("SELECT count(*) AS n FROM bank_statements WHERE source_format='mt940'").get().n,1);
 assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE action='bank.imported' AND detail='mt940'").get().n,1);
 await call('/bank/statements/'+saved.id,'GET',undefined,'c',404);
 assert.equal(db.prepare("SELECT count(*) n FROM invoice_tracking_payments").get().n,0);
 db.close();
});
