import {test} from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {zipSync,strToU8,Zip,ZipDeflate} from 'fflate';
import {inspectInvoiceZip} from '../src/safe-invoice-zip.js';import {parseUBL,decodeInvoiceZip,extractText,validateInvoice,validateZ,sagaXML,duplicateKey} from '../src/documents.js';
const xml=readFileSync(new URL('./sample-invoice.xml',import.meta.url),'utf8'), client={name:'DEMO CLIENT SRL',cui:'87654321'};
const checked=()=>{const d=parseUBL(xml);d.reverse='no';d.cashVAT='no';d.lines[0].account='628';return d};
test('read signed package XML without guessing classifications',async()=>{const d=(await decodeInvoiceZip(zipSync({'invoice.xml':strToU8(xml),'signature.xml':strToU8('<Signature/>')}))).data;assert.equal(d.total,121);assert.equal(d.vat,21);assert.equal(d.lines[0].quantity,2);assert.equal(d.lines[0].account,'');assert.equal(d.buyer.cui,'RO87654321');assert.equal(duplicateKey(d),'12345678|DEMO-001|2026-12-26')});
test('reject invalid XML and entity declarations',()=>{assert.throws(()=>parseUBL('<bad'));assert.throws(()=>parseUBL('<!DOCTYPE Invoice [<!ENTITY x SYSTEM "file:///etc/passwd">]><Invoice/>'))});
test('accountant confirms tax treatment and validates arithmetic',()=>{const d=checked();assert.deepEqual(validateInvoice(d,client),[]);d.total=122;assert.match(validateInvoice(d,client).join(' '),/reconciliază/);d.currency='EUR';assert.match(validateInvoice(d,client).join(' '),/RON/)});
test('SAGA XML respects documented shape and decimal totals',()=>{const out=sagaXML([{id:'demo',data:checked()}],client);assert.match(out,/<Facturi><Factura><Antet>/);assert.match(out,/<ClientCIF>RO87654321<\/ClientCIF>/);assert.match(out,/<FacturaData>26.12.2026<\/FacturaData>/);assert.match(out,/<Cont>628<\/Cont>/);assert.match(out,/<TVA>21.00<\/TVA>/);assert.match(out,/<Descriere>Produse demo &amp; servicii<\/Descriere>/)});
test('Z receipt extraction and reconcile payments',()=>{const d=extractText('RAPORT Z NR. 42\n26.12.2026\nTOTAL GENERAL: 121,00\nTOTAL FARA TVA: 100,00\nTOTAL TVA: 21,00\nNUMERAR: 20,00\nCARD: 101,00','z',client);assert.equal(d.total,121);assert.equal(d.cash,20);assert.equal(d.card,101);d.other=0;assert.deepEqual(validateZ(d),[]);d.card=90;assert.ok(validateZ(d).length)});

test('bounded UBL structure rejects oversized line sets and metadata without partial extraction',()=>{const line=xml.match(/<cac:InvoiceLine>[\s\S]*?<\/cac:InvoiceLine>/)[0];assert.throws(()=>parseUBL(xml.replace(line,line.repeat(201))),/200 linii/);assert.equal(parseUBL(xml.replace(line,line.repeat(200))).lines.length,200);assert.throws(()=>parseUBL(xml.replace('Produse demo &amp; servicii','x'.repeat(180001))),/prea mari/)});

test('XML preflight rejects excessive structure, ambiguous namespaces/scalars, and non-standard entities',()=>{
 const variants=[
 xml.replace('<Invoice xmlns=','<Invoice xmlns="urn:wrong" xmlns:unused='), // wrong root URI
 xml.replace('<cbc:ID>DEMO-001</cbc:ID>','<cbc:ID>DEMO-001</cbc:ID><cbc:ID>SECOND</cbc:ID>'),
 xml.replace('<cbc:ID>DEMO-001</cbc:ID>','<cbc:ID><cbc:Name>bad</cbc:Name></cbc:ID>'),
 xml.replace('<cbc:ID>DEMO-001</cbc:ID>','<cbc:ID xmlns:cbc="urn:wrong">DEMO-001</cbc:ID>'),
 xml.replace('Produse demo &amp; servicii','Unknown &evil;'),
 xml.replace('Produse demo &amp; servicii','Bad &#0;'),
 xml.replace('Produse demo &amp; servicii','a'.repeat(1_000_001)),
 xml.replace('</Invoice>','<extra>'+('<x>'.repeat(49))+('</x>'.repeat(49))+'</extra></Invoice>'),
 xml.replace('</Invoice>','<extra>'+('<x/>'.repeat(20001))+'</extra></Invoice>'),
 xml+'<Invoice/>',xml.replace('encoding="UTF-8"','encoding="ISO-8859-1"'),
 xml.replace('</Invoice>','<__proto__>bad</__proto__></Invoice>'),
 xml.replace('<cbc:DocumentCurrencyCode>RON</cbc:DocumentCurrencyCode>','')
 ];
 for(const bad of variants)assert.throws(()=>parseUBL(bad));
 assert.equal(parseUBL(xml).lines[0].description,'Produse demo & servicii');
});
const validZip=()=>zipSync({'invoice.xml':strToU8(xml),'signature.xml':strToU8('<Signature/>')});
function directory(bytes){const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),e=bytes.length-22,cd=v.getUint32(e+16,true);return {v,e,cd,local:v.getUint32(cd+42,true)}}
test('ZIP preflight rejects malformed/ambiguous central and local records, unsafe names, and unexpected XML',async()=>{
 const valid=validZip();assert.equal(inspectInvoiceZip(valid).length,2);assert.equal((await decodeInvoiceZip(valid)).data.number,'DEMO-001');
 const stored=zipSync({'invoice.xml':strToU8(xml)},{level:0});assert.equal((await decodeInvoiceZip(stored)).data.total,121);
 const parts=[];const archive=new Zip((err,data)=>{if(err)throw err;parts.push(data)});const member=new ZipDeflate('invoice.xml');archive.add(member);member.push(strToU8(xml),true);archive.end();
 const streaming=new Uint8Array(parts.reduce((n,x)=>n+x.length,0));let pos=0;for(const part of parts){streaming.set(part,pos);pos+=part.length}const st=directory(streaming);st.v.setUint16(st.cd+8,8,true);assert.equal((await decodeInvoiceZip(streaming)).data.total,121);
 const malformed=[];
 let b=validZip(),d=directory(b);d.v.setUint16(d.e+10,65535,true);malformed.push(b);
 b=validZip();d=directory(b);d.v.setUint32(d.cd+24,0xffffffff,true);malformed.push(b);
 b=validZip();d=directory(b);d.v.setUint32(d.cd+20,0xffffffff,true);malformed.push(b);
 b=validZip();d=directory(b);d.v.setUint16(d.cd+8,1,true);malformed.push(b);
 b=validZip();d=directory(b);d.v.setUint16(d.local+8,99,true);malformed.push(b);
 b=validZip();d=directory(b);b[d.local+30]=0x78;malformed.push(b);
 b=validZip();d=directory(b);d.v.setUint32(d.cd+42,d.local+2,true);malformed.push(b);
 b=validZip();d=directory(b);d.v.setUint32(d.cd+16,0,true);d.v.setUint32(d.local+14,0,true);malformed.push(b);
 b=validZip();d=directory(b);const second=d.cd+46+d.v.getUint16(d.cd+28,true)+d.v.getUint16(d.cd+30,true)+d.v.getUint16(d.cd+32,true);d.v.setUint32(second+42,d.local,true);malformed.push(b);
 const truncated=valid.slice(0,-1);malformed.push(truncated);
 const appended=new Uint8Array(valid.length+1);appended.set(valid);malformed.push(appended);
 malformed.push(zipSync({'../invoice.xml':strToU8(xml)}),zipSync({'invoice.xml':strToU8(xml),'INVOICE.XML':strToU8(xml)}),zipSync({'invoice.xml':strToU8(xml),'other.xml':strToU8(xml)}),zipSync({'invoice.xml':strToU8(xml),'signature.xml':strToU8('<bad')}),zipSync({'invoice.xml':strToU8(xml),'errors.xml':strToU8('<Error/>')}),zipSync({'invoice.xml':strToU8(xml),'file.pdf':strToU8('%PDF-1.4')}),zipSync({'invoice.xml':new Uint8Array([255,254,1,2])}));
 for(const bad of malformed)await assert.rejects(()=>decodeInvoiceZip(bad));
});
test('ZIP deflate output cannot exceed dishonest declared size; truncated and trailing deflate data fail',async()=>{
 const bomb=zipSync({'invoice.xml':strToU8('A'.repeat(300_000))});const bd=directory(bomb);
 // Claim a small size consistently in both headers; central preflight alone
 // would accept this, but inflated bytes must exceed the declared cap.
 bd.v.setUint32(bd.cd+24,100,true);bd.v.setUint32(bd.local+22,100,true);assert.equal(inspectInvoiceZip(bomb)[0].size,100);await assert.rejects(()=>decodeInvoiceZip(bomb));
 const base=zipSync({'invoice.xml':strToU8(xml)}),original=directory(base),size=original.v.getUint32(original.cd+20,true);
 // Add one byte to the compressed stream, leaving all lengths/offsets otherwise coherent.
 const extra=new Uint8Array(base.length+1);extra.set(base.subarray(0,original.cd));extra[original.cd]=0x41;extra.set(base.subarray(original.cd),original.cd+1);
 const ev=new DataView(extra.buffer),eo=extra.length-22,cd=original.cd+1;ev.setUint32(eo+16,cd,true);ev.setUint32(cd+20,size+1,true);ev.setUint32(original.local+18,size+1,true);
 assert.equal(inspectInvoiceZip(extra).length,1);await assert.rejects(()=>decodeInvoiceZip(extra));
});
