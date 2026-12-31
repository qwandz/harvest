// One queue for every message source: proposed firm, shared address, a repeat and a refused file.
import test from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {openBrowser,SIZES} from './support.js';
import {receiveMailForward} from '../../src/mail-forward.js';
const pdf=n=>Buffer.from('%PDF-1.4\nsynthetic '+n);
const eml=(from,parts)=>Buffer.from('From: <'+from+'>\r\nSubject: Acte\r\nDate: Fri, 04 Dec 2026 09:00:00 +0000\r\nMIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="b1"\r\n\r\n'+parts.map(([n,b])=>'--b1\r\nContent-Type: application/pdf\r\nContent-Disposition: attachment; filename="'+n+'"\r\nContent-Transfer-Encoding: base64\r\n\r\n'+b.toString('base64')+'\r\n').join('')+'--b1--\r\n');
for(const [name,size,port] of [['desktop',SIZES.desktop,8221],['phone',SIZES.phone,8222]])test('mail queue on '+name,async t=>{
 const env={HARVEST_FORWARD_BASE:'acte@example.invalid',HARVEST_FORWARD_KEY:randomBytes(32).toString('hex')},b=await openBrowser(t,{port,env,prepare:async(c,s)=>{
  await c.DB.prepare('UPDATE clients SET email=? WHERE id IN (?,?)').bind('comun@example.invalid',s.clients[1].id,s.clients[2].id).run();
  const a=await c.post('/mail-forward/address',{action:'rotate',revision:null,confirm:true},s.owner),raw=eml('firma0@example.invalid',[['bon 1.pdf',pdf(1)],['fals.pdf',Buffer.from('MZ program')]]);
  await receiveMailForward({to:a.address,rawSize:raw.length,raw:new Response(raw).body,setReject(m){throw Error(m)}},c.env);
 }}),page=await b.page('owner',size);
 await page.goto(b.origin+'/#mail-inbox');const box=page.locator('.mt');await box.getByRole('button',{name:'Adu mesajele noi'}).click();
 const row=n=>box.locator('.mt-row',{hasText:n});await row('bon 1.pdf').waitFor();assert.equal(await row('bon 1.pdf').getByLabel('Firma').inputValue(),b.seed.clients[0].id);
 await box.locator('input[type=file]').setInputFiles([{name:'a.eml',mimeType:'message/rfc822',buffer:eml('comun@example.invalid',[['Factura 7.pdf',pdf(7)],['bon 1 iar.pdf',pdf(1)]])},{name:'stricat.eml',mimeType:'message/rfc822',buffer:Buffer.from('nimic')}]);
 await row('Factura 7.pdf').getByText('2 firme folosesc adresa aceasta').waitFor();assert.equal(await row('Factura 7.pdf').getByLabel('Firma').inputValue(),'');
 await box.getByText('Izolate · 2').click();await box.getByText('nu este PDF, poză sau factură XML').waitFor();await b.noOverflow(page);await b.shot(page,'mail-'+name);
 await row('Factura 7.pdf').getByRole('button',{name:'Pune în dosar'}).click();assert.equal(await row('Factura 7.pdf').count(),1,'a firm must be chosen');
 await row('Factura 7.pdf').getByLabel('Firma').selectOption(b.seed.clients[1].id);await row('Factura 7.pdf').getByRole('button',{name:'Pune în dosar'}).click();await row('Factura 7.pdf').waitFor({state:'detached'});
 await row('bon 1.pdf').getByRole('button',{name:'Pune în dosar'}).click();await box.locator('.mt-row').first().waitFor({state:'detached'});await box.getByText('În dosar · 3').click();
 await box.getByText('Era deja în dosar: '+b.seed.clients[0].name).waitFor();
 const n=async()=>(await b.cabinet.DB.prepare('SELECT count(*) n FROM mail_forward_items').first()).n;assert.equal(await n(),1);
 const del=box.getByRole('button',{name:/Elimină mesajul|Apasă din nou/}).first();await del.click();assert.equal(await n(),1);await del.click();await box.getByText('Izolate · 1').waitFor();assert.equal(await n(),0);
 await b.noOverflow(page);assert.deepEqual(b.errors,[]);
});
