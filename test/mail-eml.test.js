import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {parseMailEml,MAIL_EML_LIMITS} from '../src/mail-eml.js';
const bytes=v=>new TextEncoder().encode(v);
const pdf=bytes('%PDF-1.4\nsynthetic document');
const png=Uint8Array.from([137,80,78,71,13,10,26,10,1,2,3]);
const sha=b=>createHash('sha256').update(b).digest('hex');
const part=(name,mime,b,disposition='attachment',extra='')=>'Content-Type: '+mime+'\r\nContent-Disposition: '+disposition+'; filename="'+name+'"\r\nContent-Transfer-Encoding: base64\r\n'+extra+'\r\n'+Buffer.from(b).toString('base64')+'\r\n';
const root=(parts,boundary='synthetic-boundary')=>'From: Synthetic <sender@example.invalid>\r\nSubject: =?UTF-8?B?VGVzdA==?=\r\nDate: Fri, 04 Dec 2026 09:00:00 +0000\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="'+boundary+'"\r\n\r\n'+parts.map(p=>'--'+boundary+'\r\n'+p).join('')+'--'+boundary+'--\r\n';
test('local EML exact source and attachment digest; return metadata not body',async()=>{
 const raw=bytes(root(['Content-Type: text/html\r\n\r\n<img src="https://example.invalid/secret">PRIVATE BODY\r\n',part('synthetic.pdf','application/pdf',pdf),part('image.png','image/png',png)]));
 const r=await parseMailEml(raw);
 assert.equal(r.source_sha256,sha(raw));assert.equal(r.source_size_bytes,raw.length);assert.equal(r.sender,'sender@example.invalid');assert.equal(r.subject,'Test');assert.equal(r.metadata_untrusted,true);
 assert.deepEqual(r.attachments.map(a=>[a.part_index,a.name,a.mime,a.part_encoding,a.sha256]),[[1,'synthetic.pdf','application/pdf','decoded_local',sha(pdf)],[2,'image.png','image/png','decoded_local',sha(png)]]);
 assert.deepEqual(r.attachments[0].bytes,pdf);assert.deepEqual(r.rejected,[]);
 assert.ok(!Object.hasOwn(r,'html')&&!Object.hasOwn(r,'text')&&!Object.hasOwn(r,'headers')&&!JSON.stringify(r).includes('PRIVATE BODY'));
});
test('reject unsupported, ambiguous inline, nested messages, duplicates, MIME and extension mismatch',async()=>{
 const nested=bytes(root([part('nested.pdf','application/pdf',pdf)]));
 const r=await parseMailEml(bytes(root([
  part('document.pdf','application/pdf',pdf),
  part('same.pdf','application/pdf',pdf),
  part('inline.png','image/png',png,'inline','Content-ID: <image@local>\r\n'),
  part('bad.exe','application/octet-stream',pdf),
  part('fake.pdf','image/png',pdf),
  part('nested.eml','message/rfc822',nested),
  part('archive.zip','application/zip',Uint8Array.from([80,75,3,4])),
  part('unsafe.xml','application/xml',bytes('<!DOCTYPE Invoice [<!ENTITY x SYSTEM "file:///test">]><Invoice/>'))
 ])));
 assert.equal(r.attachments.length,1);assert.equal(r.attachments[0].name,'document.pdf');
 assert.ok(r.rejected.some(x=>x.reason==='duplicate'));
 assert.ok(r.rejected.some(x=>x.reason==='inline_or_reference'));
 assert.ok(r.rejected.some(x=>x.reason==='nested_message'));
 assert.ok(r.rejected.filter(x=>x.reason==='unsupported').length>=3);
 assert.ok(r.attachments.every(x=>x.name!=='nested.pdf'));
});
test('allow well-formed UBL XML only; reject generic active XML',async()=>{
 const xml=bytes('<Invoice xmlns="urn:oasis:names:specification:ubl:schema:xsd:Invoice-2"><cbc:ID xmlns:cbc="urn:oasis:names:specification:ubl:schema:xsd:CommonBasicComponents-2">SYN</cbc:ID></Invoice>');
 const r=await parseMailEml(bytes(root([part('invoice.xml','text/xml',xml),part('svg.xml','application/xml',bytes('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>'))])));
 assert.equal(r.attachments.length,1);assert.equal(r.attachments[0].mime,'application/xml');assert.equal(r.rejected[0].reason,'unsupported');
});
test('reject malformed and duplicate root headers, raw and parsed attachment bounds',async()=>{
 await assert.rejects(parseMailEml(bytes('no header here\r\n\r\nbody')));
 await assert.rejects(parseMailEml(bytes(' From: invalid\r\nSubject: bad\r\n\r\nbody')));
 await assert.rejects(parseMailEml(bytes('From: a@example.invalid\r\nFrom: b@example.invalid\r\n\r\nbody')));
 await assert.rejects(parseMailEml(bytes('From: a@example.invalid\r\nX-Bad: '+('a'.repeat(70000))+'\r\n\r\nbody')));
 await assert.rejects(parseMailEml(new Uint8Array(MAIL_EML_LIMITS.source+1)));
 await assert.rejects(parseMailEml(bytes(root(Array.from({length:9},(_,i)=>part('file'+i+'.pdf','application/pdf',pdf))))));
 const tooLarge=new Uint8Array(MAIL_EML_LIMITS.attachment+1);tooLarge.set(pdf);
 const r=await parseMailEml(bytes(root([part('huge.pdf','application/pdf',tooLarge)])));
 assert.equal(r.attachments.length,0);assert.equal(r.rejected[0].reason,'size_limit');
});
test('bounded MIME part count and nesting',async()=>{
 const many=Array.from({length:34},()=> 'Content-Type: text/plain\r\n\r\nsynthetic\r\n');
 await assert.rejects(parseMailEml(bytes(root(many))));
 let nested='Content-Type: text/plain\r\n\r\nsynthetic\r\n';
 for(let i=0;i<12;i++){const b='level-'+i;nested='Content-Type: multipart/mixed; boundary="'+b+'"\r\n\r\n--'+b+'\r\n'+nested+'--'+b+'--\r\n'}
 await assert.rejects(parseMailEml(bytes(root([nested]))));
});
