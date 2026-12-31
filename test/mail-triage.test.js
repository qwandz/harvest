import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {firmFor,kindFor,monthFor,fromEml} from '../src/mail-triage-ui.js';
import {openCabinet,seedCabinet} from './support/cabinet.js';
const sha=b=>createHash('sha256').update(b).digest('hex');
test('a firm is proposed only when a single firm uses the address',()=>{
 const clients=[{id:'a',email:'Acte@Firma.invalid'},{id:'b',email:'comun@example.invalid'},{id:'c',email:'comun@example.invalid'},{id:'d',email:null}];
 assert.equal(firmFor('Ana <acte@firma.invalid>',clients).client,'a');
 const shared=firmFor('comun@example.invalid',clients);assert.equal(shared.client,'');assert.match(shared.note,/^2 firme/);
 for(const x of ['',undefined,'altcineva@example.invalid','acte@firma.invalid.evil'])assert.equal(firmFor(x,clients).client,'');
});
test('type and month come from the file and the message, or stay for the accountant',()=>{
 assert.deepEqual(['Factura 12.pdf','bon_combustibil.jpg','Extras ING.pdf','raport z 42.png','IMG_1.jpg'].map(n=>kindFor(n,'')),['invoice','receipt','bank','z','']);assert.equal(kindFor('x.xml',''),'invoice');
 const now=new Date('2026-12-31T10:00:00Z');assert.equal(monthFor('2026-11-30T23:30:00Z',now),'2026-12');assert.equal(monthFor('2026-11-04T09:00:00Z',now),'2026-11');for(const x of ['nu','2031-01-01','1999-01-01'])assert.equal(monthFor(x,now),'2026-12');
});
test('refused attachments are held apart and carry no bytes',()=>{
 const r=fromEml({source_sha256:'a'.repeat(64),sender:'x@example.invalid',subject:'s',date:'',attachments:[],rejected:[{part_index:1,name:'factura.exe',reason:'unsupported'}]},'Redirecționat',[],'m');
 assert.equal(r.rows.length,0);assert.equal(r.held[0].origin,'m');assert.match(r.held[0].why,/PDF/);assert(!('part'in r.held[0]));
});
test('a repeated attachment keeps one document and records each arrival; other cabinets see nothing',{timeout:90000},async t=>{
 const c=await openCabinet();t.after(()=>c.close());const s=await seedCabinet(c),pdf=new TextEncoder().encode('%PDF-1.4 repeat'),firm=s.clients[0].id;
 const form=(source,client=firm)=>{const f=new FormData();for(const [k,v] of Object.entries({client_id:client,kind:'receipt',period:'2026-12',confirm:'on',source_sha256:source,attachment_sha256:sha(pdf),part_index:'1',part_mime:'application/pdf',part_encoding:'decoded_local'}))f.append(k,v);f.append('attachment',new File([pdf],'bon.pdf',{type:'application/pdf'}));return f};
 const file=(source,code)=>c.json('/mail-inbox/file-eml',{method:'POST',body:form(source),cookie:s.owner,code});
 const one=await file('1'.repeat(64),201);await file('1'.repeat(64),200);assert.equal((await c.json('/mail-inbox?client='+firm,{cookie:s.owner})).repeats.length,0);
 for(let i=0;i<2;i++)assert.deepEqual(await file('2'.repeat(64),200),{id:one.id,duplicate:true});
 const list=await c.json('/mail-inbox?client='+firm,{cookie:s.owner});assert.equal(list.rows.length,1);assert.deepEqual(list.repeats.map(r=>[r.document_id,r.source_sha256,r.name]),[[one.id,'2'.repeat(64),'bon.pdf']]);
 const known=await c.post('/mail-inbox/known',{hashes:[sha(pdf),'0'.repeat(64)],graph:[{message_id:'m',attachment_id:'a'}]},s.owner);assert.deepEqual(known,{hashes:[{key:sha(pdf),id:one.id,client_id:firm,period:'2026-12',client:s.clients[0].name}],graph:[]});
 assert.deepEqual((await c.post('/mail-inbox/known',{hashes:[sha(pdf)]},s.foreign)).hashes,[]);
 await c.json('/mail-inbox/known',{method:'POST',body:{hashes:['x']},cookie:s.owner,code:400});await c.json('/mail-inbox/known',{method:'POST',body:{hashes:[]},cookie:s.client,code:403});
 await assert.rejects(c.DB.prepare("UPDATE mail_intake_repeats SET created_at='x'").run(),/mail_repeat_fixed/);
 await assert.rejects(c.DB.prepare('INSERT INTO mail_intake_repeats(id,workspace_id,client_id,document_id,source_type,verification,source_sha256,attachment_sha256,filed_by) SELECT ?,workspace_id,?,document_id,source_type,verification,?,attachment_sha256,filed_by FROM mail_intake_repeats').bind('z',s.clients[1].id,'3'.repeat(64)).run(),/mail_repeat_scope/);
});
