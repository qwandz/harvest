import {zipSync,strToU8} from 'fflate';
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import {extractText,validateZ,zSummaryCSV,duplicateKey} from '../src/documents.js';
import {zSequenceWarnings} from '../src/paperwork.js';
import worker from '../src/worker.js';
const z='TAXI DEMO\nSERIA FISCALA: DEMO12345\nRAPORT FISCAL Z NR. 0042\n26.12.2026\nNR CURSE: 12\nPARCURS TOTAL: 108,50 KM\nPARCURS TOTAL CU CALATORI: 60,25 KM\nVALOARE TOTALA ZILNICA INCASATA: 450,00\nTOTAL TVA: 0,00';
test('taxi Z extracts explicitly labelled values, unknown payment split stays blank and no amounts are invented',()=>{
 const d=extractText(z,'z',{cui:'12345678'});assert.equal(d.zMode,'taxi');assert.equal(d.number,'0042');assert.equal(d.device,'DEMO12345');assert.equal(d.date,'2026-12-26');assert.equal(d.km,108.5);assert.equal(d.passengerKm,60.25);assert.equal(d.trips,12);assert.equal(d.total,450);assert.equal(d.cash,null);assert.equal(d.card,null);assert.equal(d.net,null);assert.equal(d.vat,0);assert.deepEqual(validateZ(d),[]);assert.equal(duplicateKey(d),'Z|DEMO12345|42');
 assert.ok(validateZ({...d,passengerKm:109}).length);assert.ok(validateZ({...d,date:'2026-02-30'}).length);
 const multiple=extractText(z+'\nRAPORT Z NR. 43\nTOTAL GENERAL 500,00','z',{});assert.equal(multiple.zWarning,'multiple');assert.equal(multiple.total,null);assert.ok(validateZ({...multiple,total:500,number:'43'}).length);
 const x=extractText('RAPORT NEFISCAL X\nTAXI\n26.12.2026\nTOTAL GENERAL 400,00','z',{});assert.equal(x.zWarning,'x');assert.equal(x.total,null);
 assert.deepEqual(zSequenceWarnings([{status:'approved',data:d},{status:'approved',data:{...d,number:'44'}},{status:'review',data:{...d,number:'46'}}]),[{serial:'DEMO12345',from:43,to:43}]);
 assert.match(zSummaryCSV([{client_name:'Demo',client_cui:'12345678',data:d,note:''}]),/DEMO12345/);
});
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,run:async()=>db.prepare(sql).run(...args),all:async()=>({results:db.prepare(sql).all(...args)})}}}},async batch(statements){db.exec('BEGIN');try{const results=[];for(const statement of statements)results.push(await statement.run());db.exec('COMMIT');return results}catch(e){db.exec('ROLLBACK');throw e}}};}
test('monthly packets: client photos, explicit month, confirmation, additions, private folders, duplicate daily Z and CSV',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const origin='https://example.invalid',files=new Map(),env={DB:adapter(db),FILES:{put:async(k,v)=>files.set(k,v),delete:async k=>files.delete(k),get:async k=>({body:files.get(k)})}};
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w,cui] of [['c1','w','12345678'],['c2','w','87654321'],['c3','other','12345678']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,id,cui);
 for(const [id,w,clientId,role,char] of [['owner','w',null,'accountant','a'],['client-a','w','c1','client','b'],['client-b','w','c2','client','c'],['owner-other','other',null,'accountant','d']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,role,password_hash) VALUES(?,?,?,?,?,?,?)').run(id,w,clientId,id+'@example.invalid',id,role,'not-used');const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 const call=async(path,who='a',method='GET',body,expected=200)=>{const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,Cookie:'harvest_session='+who.repeat(64),...(body instanceof FormData?{}:{'Content-Type':'application/json'})},body:body instanceof FormData?body:body?JSON.stringify(body):undefined}),env);assert.equal(r.status,expected,path+': '+await r.clone().text());return r.headers.get('content-type').includes('json')?r.json():r.text()};
 const upload=(kind,text,marker,period='2026-12')=>{const fd=new FormData();fd.append('kind',kind);fd.append('period',period);fd.append('raw_text',text);fd.append('file',new File([new Uint8Array([255,216,255,marker])],'act.jpg',{type:'image/jpeg'}));return fd};
 const first=(await call('/documents','b','POST',upload('z',z,1),201)).id;
 const duplicate=await call('/documents','b','POST',upload('z',z,1),201);assert.equal(duplicate.duplicate,true);
 await call('/documents','b','POST',upload('z',z,1,'2026-11'),409);
 assert.equal((await call('/paperwork?period=2026-12','b')).packets[0].z,1);
 assert.equal((await call('/paperwork?period=2026-12','c')).packets[0].total,0);
 await call('/paperwork/submit','a','POST',{period:'2026-12',confirm:true},403);await call('/paperwork/submit','c','POST',{period:'2026-12',confirm:true},400);
 await call('/paperwork/submit','b','POST',{period:'2026-12',confirm:true});assert.equal((await call('/paperwork?period=2026-12')).packets[0].status,'submitted');
 const invoice=(await call('/documents','b','POST',upload('invoice','FACTURA NR 01\n26.12.2026',2),201)).id;
 assert.equal((await call('/paperwork?period=2026-12','b')).packets[0].status,'draft');
 assert.equal((await call('/paperwork/documents?period=2026-12','b')).documents.length,2);
 await call('/paperwork/documents?period=2026-12&client=c1','d','GET',undefined,404);
 const detail=(await call('/documents/'+first)).document;assert.equal(detail.intake_period,'2026-12');assert.equal(detail.data.total,450);
 await call('/documents/'+first+'/approve','a','POST',{data:detail.data,confirm:true});
 const double=(await call('/documents','b','POST',upload('z',z,3),201)).id;const d2=(await call('/documents/'+double)).document;
 await call('/documents/'+double+'/approve','a','POST',{data:d2.data,confirm:true},409);
 assert.match(await call('/z-summary?client=c1&period=2026-12'),/450/);await call('/z-summary?client=c1&period=2026-11','a','GET',undefined,404);
 assert.equal((await call('/documents/'+invoice,'b')).document.intake_period,'2026-12');
 // Native report archives are kept, without generating or pretending to validate A4202.
 const native=new FormData();native.append('kind','other');native.append('period','2026-12');native.append('file',new File(['<native>test</native>'],'A4202.xml',{type:'application/xml'}));const original=await call('/documents','b','POST',native,201);assert.equal((await call('/documents/'+original.id)).document.kind,'other');
 // Valid synthetic UBL ZIP is extracted, but an ambiguous/corrupted ZIP or
 // XML never becomes partially trusted. Exact original upload remains stored.
 const xml=readFileSync(new URL('./sample-invoice.xml',import.meta.url),'utf8');
 const goodZip=zipSync({'invoice.xml':strToU8(xml),'signature.xml':strToU8('<Signature/>')});
 const attach=(bytes,name,mime)=>{const form=new FormData();form.append('kind','invoice');form.append('file',new File([bytes],name,{type:mime}));form.append('period','2026-12');return form};
 const valid=(await call('/documents','b','POST',attach(goodZip,'valid.zip','application/zip'),201)).id;
 assert.equal((await call('/documents/'+valid)).document.data.total,121);
 const badZip=zipSync({'invoice.xml':strToU8(xml),'other.xml':strToU8(xml)});
 const bad=(await call('/documents','b','POST',attach(badZip,'ambiguous.zip','application/zip'),201)).id;
 const result=(await call('/documents/'+bad)).document;assert.equal(result.status,'review');assert.equal(result.data.total,null);assert.equal(result.data.extraction,'manual');assert.match(result.data.flags[0],/neinterpretat/);
 const key=db.prepare('SELECT object_key FROM documents WHERE id=?').get(bad).object_key;assert.deepEqual(files.get(key),badZip);
 await call('/documents/'+bad+'/approve','a','POST',{data:result.data,confirm:true},400);
 const wrongXML=xml.replace('<cbc:ID>DEMO-001</cbc:ID>','<cbc:ID>FAKE</cbc:ID><cbc:ID>SECOND</cbc:ID>');
 const bytes=new TextEncoder().encode(wrongXML),badXml=(await call('/documents','b','POST',attach(bytes,'ambiguous.xml','application/xml'),201)).id;
 const manual=(await call('/documents/'+badXml)).document;assert.equal(manual.data.total,null);assert.equal(manual.status,'review');assert.deepEqual(files.get(db.prepare('SELECT object_key FROM documents WHERE id=?').get(badXml).object_key),bytes);
 await call('/documents/'+bad,'d','GET',undefined,404);
 db.close();
});
