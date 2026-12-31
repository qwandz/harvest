// The firm's history answers slowly here: the current validator must still be offered.
// The D406 file is checked on the accountant's computer; ANAF's own report then leads to the wrong line.
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {openBrowser,SIZES} from './support.js';
const good=readFileSync(new URL('../fixtures/d406-lunar-fictiv.xml',import.meta.url),'utf8');
const bad=good.replace('<AccountID>707</AccountID><CustomerID>','<AccountID>7999</AccountID><CustomerID>');
const place='E: GeneralLedgerEntries (1) sectiune Journal (1) sectiune Transaction (1) sectiune TransactionLine (2) sectiune AccountID (1)\r\n';
const REPORT=place+' eroare regula: AccountID: ID-ul contului [7999] trebuie sa se gaseasca in planul de conturi.\r\n';
const file=(name,text)=>({name,mimeType:name.endsWith('.txt')?'text/plain':'text/xml',buffer:Buffer.from(text)});
for(const [name,size,port] of [['desktop',SIZES.desktop,8232],['phone',SIZES.phone,8233]])test('check a D406 file on '+name,async t=>{
 assert.notEqual(bad,good);const b=await openBrowser(t,{port,delay:path=>path.startsWith('/api/saft-runs?')?2500:0}),c=b.cabinet;
 const firm=b.seed.clients[0];await c.DB.prepare("UPDATE clients SET cui='12345674' WHERE id=?").bind(firm.id).run();
 const page=await b.page('owner',size),sent=[];page.on('request',r=>{if(r.method()==='POST')sent.push(r.postData()||'')});
 await page.goto(b.origin+'/#view=saft-source');const box=page.locator('.saft-review');await box.getByLabel('Firma').selectOption(firm.id);
 await box.getByLabel(/^Fișierul D406/).setInputFiles(file('gresit.xml',bad));await box.getByRole('heading',{name:/de corectat$/}).waitFor();
 await box.getByLabel('Raportul validatorului').setInputFiles(file('raport.txt',REPORT));await box.getByText('1 eroare găsită de programul ANAF').waitFor();
 await box.getByText(/^Rândul \d+ · nota N1$/).waitFor();await b.noOverflow(page);await b.shot(page,'d406-'+name);
 await box.getByLabel('Versiunea validatorului D406').and(page.locator('select')).selectOption({index:1});await box.getByRole('button',{name:'Salvează verificarea'}).click();await box.getByText('Istoric · 1').waitFor();
 // A report made for another file is refused.
 await box.getByLabel('Raportul validatorului').setInputFiles(file('altul.txt',REPORT.replace('Transaction (1)','Transaction (9)')));await box.getByText(/Raportul nu se potrivește/).waitFor();
 // The corrected file: the old error is counted as solved.
 await box.getByLabel(/^Fișierul D406/).setInputFiles(file('corectat.xml',good));await box.getByRole('heading',{name:/de confirmat$/}).waitFor();
 await box.getByLabel('Raportul validatorului').setInputFiles(file('raport.txt','ok'));await box.getByText('Programul ANAF: fără erori').waitFor();
 await box.getByText('Compară cu balanța din SAGA').click();await box.getByLabel(/^Copiază balanța/).fill('Cont\tSold final D\tSold final C\n4111\t1,00\t0,00');await box.getByRole('heading',{name:/conturi diferă|cont diferă/}).waitFor();await b.noOverflow(page);
 await box.getByLabel('Versiunea validatorului D406').and(page.locator('select')).selectOption({index:1});await box.getByRole('button',{name:'Salvează verificarea'}).click();await box.getByText('Istoric · 2').waitFor();
 assert(!sent.some(x=>x.includes('<AuditFile')||x.includes('GeneralLedgerEntries>')),'the XML never leaves the browser');assert.deepEqual(b.errors,[]);
});
