// The whole path an accountant takes: intake desk, upload, Verifică, local reading. First with the reading code
// gone from the server, as in a tab opened before a release, then with it back. BROWSER_ENGINE=webkit runs it on WebKit.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
const LOAD=/Citirea automată nu s-a putut încărca/,RAW=/module script|dynamically imported|Load failed|Failed to fetch/i;
const receipt=(page,turn=0)=>page.evaluate(async turn=>{
 const c=document.createElement('canvas'),w=900,h=800;c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#fbfaf6';x.fillRect(0,0,w,h);x.fillStyle='#222';x.font='30px monospace';
 let y=100;const line=(a,b='')=>{x.fillText(a,130,y);x.textAlign='right';x.fillText(b,770,y);x.textAlign='left';y+=44};
 line('MAGAZIN DEMO SRL');line('CUI RO12345674');line('BON FISCAL NR. 1508');for(let i=0;i<3;i++)line('PRODUS '+(i+1),'1,00');line('TOTAL','121,00');line('TOTAL TVA','21,00');line('NUMERAR','121,00');line('DATA 05.01.2027');
 let out=c;if(turn){out=document.createElement('canvas');out.width=h;out.height=w;const o=out.getContext('2d');o.translate(0,w);o.rotate(-Math.PI/2);o.drawImage(c,0,0)}
 const b=await new Promise(r=>out.toBlob(r,'image/png'));return [...new Uint8Array(await b.arrayBuffer())];
},turn);
const values=f=>f.evaluate(f=>Object.fromEntries(['number','date','total'].map(k=>[k,f.elements[k].value])));
const RIGHT={number:'1508',date:'2027-01-05',total:'121'};
async function desk(b,page){
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 return async(buffer,{period='2027-01',name='bon.png'}={})=>{
  await page.evaluate(()=>{const x=document.createElement('button');x.dataset.act='nav:document-intake';document.querySelector('#workflow-main').append(x);x.click()});
  const f=page.locator('#upload-form');await f.waitFor();const again=page.locator('[data-act="intake-next"]');if(await again.count())await again.click();
  await f.locator('[name=client_id]').selectOption(b.seed.clients[0].id);await f.locator('[name=period]').fill(period);await f.locator('[name=kind]').selectOption('receipt');
  await f.locator('[name=files]').setInputFiles({name,mimeType:'image/png',buffer:Buffer.from(buffer)});await f.locator('#capture-send').click();return f;
 };
}
for(const [name,size,port] of [['desktop',SIZES.desktop,8217],['phone',SIZES.phone,8218]])test('a tab older than the release explains itself, then reads on '+name,{timeout:170000},async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size);let gone=true,asked=0;
 // The server itself answers 404, as the live one does for a file of an earlier release.
 const served=b.cabinet.env.ASSETS;b.cabinet.env.ASSETS={fetch:r=>/\/assets\/ocr-(?!crop|image|neural)[^/]+\.js/.test(r.url)&&(asked++,gone)?new Response(null,{status:404}):served.fetch(r)};
 const upload=await desk(b,page),form=await upload(await receipt(page));
 const result=form.locator('[data-intake-result]');await result.getByText(/1 încărcate.*1 necesită citire manuală/).waitFor();
 await result.getByRole('button',{name:'Verifică',exact:true}).click();
 const f=page.locator('#review-form'),status=page.locator('#ocr-retry-status');await f.waitFor();await status.getByText(LOAD).waitFor();
 assert(asked>0);assert.doesNotMatch(await status.innerText(),RAW);assert.deepEqual(await values(f),{number:'',date:'',total:''});
 assert.equal(await page.getByText('Verifică tipul și zona fotografiată.').count(),0,'the photo is not to blame');
 const box=page.locator('.ocr-load-action');await box.getByRole('button',{name:'Reîncarcă aplicația'}).waitFor();await b.noOverflow(page);await b.shot(page,'ocr-load-'+name);
 // The detailed reading fails the same way, and what the accountant typed stays.
 await f.locator('[name=number]').fill('MANUAL-7');await page.getByRole('button',{name:'Citește din nou (OCR detaliat)'}).click();await status.getByText(LOAD).waitFor();assert.equal(await f.locator('[name=number]').inputValue(),'MANUAL-7');
 // The background reader must not have recorded an unread photo as unreadable.
 assert.equal((await b.cabinet.DB.prepare("SELECT count(*) n FROM document_ocr_previews WHERE state='unreadable'").first()).n,0);
 gone=false;
 await box.getByRole('button',{name:'Încearcă din nou'}).click();
 await status.getByText(/completate automat/).waitFor({timeout:90000});assert.equal(await f.locator('[name=number]').inputValue(),'MANUAL-7');assert.equal(await f.locator('[name=total]').inputValue(),RIGHT.total);await page.getByText('OCR: 1508').waitFor();assert.equal(await box.count(),0);
 const id=await f.getAttribute('data-id');await page.reload();
 await page.locator('#workflow-main').waitFor();await page.evaluate(id=>{const x=document.createElement('button');x.dataset.act='review:'+id;document.querySelector('#workflow-main').append(x);x.click()},id);
 await f.waitFor();await status.getByText(/completate automat/).waitFor({timeout:90000});assert.deepEqual(await values(f),RIGHT);assert.equal(await page.locator('.ocr-load-action').count(),0);await b.noOverflow(page);await b.shot(page,'ocr-read-'+name);
 assert.equal((await b.cabinet.DB.prepare('SELECT status FROM documents WHERE id=?').bind(id).first()).status,'review');
 assert.deepEqual(b.errors.filter(e=>!/onnxruntime.*Unknown CPU vendor/.test(e)),[]);
});
for(const [name,size,port] of [['desktop',SIZES.desktop,8219],['phone',SIZES.phone,8220]])test('fresh load, rotate and crop, and the same file in two months on '+name,{timeout:170000},async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size),upload=await desk(b,page),upright=await receipt(page);
 let form=await upload(upright),result=form.locator('[data-intake-result]');await result.getByText(/1 încărcate · 0 deja existente/).waitFor({timeout:90000});
 await result.getByRole('button',{name:'Verifică',exact:true}).click();const f=page.locator('#review-form'),status=page.locator('#ocr-retry-status');await f.waitFor();
 assert.deepEqual(await values(f),RIGHT);await page.getByRole('button',{name:'Citește din nou (OCR detaliat)'}).click();await status.getByText(/câmpuri deja completate, concordante/).waitFor({timeout:90000});assert.deepEqual(await values(f),RIGHT);
 await page.locator('.modal .close').first().click();
 // The same file again: refused for another month, and never announced as newly received in its own month.
 form=await upload(upright,{period:'2026-12'});await form.getByText(/deja în dosarul 2027-01/).first().waitFor({timeout:90000});await form.locator('[data-capture-remove]').click();
 form=await upload(upright);result=form.locator('[data-intake-result]');await result.getByText(/0 încărcate · 1 deja existente/).waitFor({timeout:90000});await result.getByText(/Există deja în dosarul 2027-01/).waitFor();await page.locator('#toast').getByText('Niciun act nou.').waitFor();await b.shot(page,'ocr-same-file-'+name);
 assert.equal((await b.cabinet.DB.prepare("SELECT count(*) n FROM documents WHERE name='bon.png'").first()).n,1);
 // A photo taken sideways: turn it, keep the written area, read it.
 form=await upload(await receipt(page,1),{name:'culcat.png'});result=form.locator('[data-intake-result]');await result.getByText(/1 încărcate/).waitFor({timeout:120000});await result.getByRole('button',{name:'Verifică',exact:true}).click();await f.waitFor();await page.waitForFunction(()=>!document.querySelector('#review-form')?.dataset.ocrBusy);
 await page.waitForFunction(()=>!/Se verifică|Citire detaliată/.test(document.querySelector('#ocr-retry-status').textContent),null,{timeout:120000});
 await page.getByRole('button',{name:'Decupează / rotește'}).click();await page.getByRole('button',{name:'Rotește 90°'}).click();await page.getByText('Ajustează numeric zona (%)').click();await page.locator('[data-crop-edge=bottom]').fill('90');await page.locator('[data-crop-edge=bottom]').blur();
 for(const k of ['number','date','total'])await f.locator('[name='+k+']').evaluate(e=>{e.value=''});
 await page.getByRole('button',{name:'Citește zona selectată'}).click();await status.getByText(/completate automat/).waitFor({timeout:90000});assert.deepEqual(await values(f),RIGHT);await b.shot(page,'ocr-rotated-'+name);
 assert.deepEqual(b.errors.filter(e=>!/onnxruntime.*Unknown CPU vendor/.test(e)),[]);
});
// The engines are separate downloads from the reading code: the second one takes over, and without both nothing is invented.
test('a missing engine falls back to the other, and without any the photo stays unread on phone',{timeout:170000},async t=>{
 const b=await openBrowser(t,{port:8221}),page=await b.page('owner',SIZES.phone),served=b.cabinet.env.ASSETS;let missing=/\/ocr(-neural)?\//;
 b.cabinet.env.ASSETS={fetch:r=>missing.test(new URL(r.url).pathname)?new Response(null,{status:404}):served.fetch(r)};
 const upload=await desk(b,page),form=await upload(await receipt(page)),result=form.locator('[data-intake-result]');await result.getByText(/1 încărcate.*1 necesită citire manuală/).waitFor({timeout:60000});
 await result.getByRole('button',{name:'Verifică',exact:true}).click();const f=page.locator('#review-form'),status=page.locator('#ocr-retry-status');await f.waitFor();await status.getByText(LOAD).waitFor({timeout:60000});assert.deepEqual(await values(f),{number:'',date:'',total:''});
 missing=/\/ocr-neural\//;await page.locator('.ocr-load-action').getByRole('button',{name:'Încearcă din nou'}).click();await status.getByText(/completate automat/).waitFor({timeout:90000});
 const got=await values(f);console.log('TESSERACT',JSON.stringify(got));for(const k in RIGHT)if(got[k]!==RIGHT[k])assert(!got[k]||await f.locator('[name='+k+']').getAttribute('data-uncertain')==='1',k+' is '+got[k]+' and not marked');assert.equal(got.total,RIGHT.total);
});
// Most papers come from clients on their phones. Their phone only sends the photo; the cabinet reads it afterwards.
test('a client sends receipts from the phone and the cabinet reads them',{timeout:170000},async t=>{
 const b=await openBrowser(t,{port:8222}),page=await b.page('client',SIZES.phone),served=b.cabinet.env.ASSETS;let gone=true,asked=0;
 b.cabinet.env.ASSETS={fetch:r=>/\/assets\/ocr-(?!crop|image|neural)/.test(r.url)&&(asked++,gone)?new Response(null,{status:404}):served.fetch(r)};
 // The second photo asks for reading on the phone while the reading code is gone: it must arrive all the same.
 for(const [name,turn,read] of [['de-la-client.png',0,false],['cu-citire.png',1,true]]){
  await page.waitForLoadState('networkidle');await page.goto(b.origin+'/?'+name+'#cabinet');await page.getByRole('heading',{name:'Trimite documente'}).waitFor();
  const chooser=page.waitForEvent('filechooser');await page.getByRole('button',{name:'Din telefon'}).click();await (await chooser).setFiles({name,mimeType:'image/png',buffer:Buffer.from(await receipt(page,turn))});
  await page.getByLabel('Tipul actelor').selectOption('receipt');if(read){await page.getByText('Opțiuni de citire').click();await page.locator('[name=ocr]').check()}await b.noOverflow(page);
  const sent=page.waitForResponse(r=>r.url().endsWith('/api/documents')&&r.request().method()==='POST',{timeout:30000});await page.locator('#capture-send').click();assert.equal((await sent).status(),201);
  await page.locator('#capture-send').waitFor({state:'detached'});await page.getByText(name).first().waitFor({state:'attached'});assert.doesNotMatch(await page.locator('body').innerText(),RAW);await b.noOverflow(page);await b.shot(page,'client-'+name.slice(0,-4));
  assert.equal(asked>0,read,'the phone loads the reading code only when asked');
 }
 gone=false;const owner=await b.page('owner',SIZES.phone),id=(await b.cabinet.DB.prepare("SELECT id FROM documents WHERE name='de-la-client.png'").first()).id;
 await owner.goto(b.origin+'/#cabinet');await owner.getByRole('heading',{name:/Clienții mei/}).waitFor();await owner.evaluate(id=>{const x=document.createElement('button');x.dataset.act='review:'+id;document.querySelector('#workflow-main').append(x);x.click()},id);
 const f=owner.locator('#review-form');await f.waitFor();await owner.locator('#ocr-retry-status').getByText(/completate automat/).waitFor({timeout:90000});assert.deepEqual(await values(f),RIGHT);
 assert.deepEqual(b.errors.filter(e=>!/onnxruntime.*Unknown CPU vendor/.test(e)),[]);
});
