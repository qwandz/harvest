// Real local reading of drawn receipts: faded and tilted, and a long one. Doubtful fields are marked beside the photo.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
const draw=(page,{ink,tilt,items,total})=>page.evaluate(async({ink,tilt,items,total})=>{
 const c=document.createElement('canvas'),w=900,h=620+items*44;c.width=w;c.height=h;const x=c.getContext('2d');x.fillStyle='#d8d5cc';x.fillRect(0,0,w,h);x.translate(w/2,h/2);x.rotate(tilt*Math.PI/180);x.translate(-w/2,-h/2);x.fillStyle='#fbfaf6';x.fillRect(90,40,720,h-80);x.fillStyle=ink;x.font='30px monospace';
 let y=100;const line=(a,b='')=>{x.fillText(a,130,y);x.textAlign='right';x.fillText(b,770,y);x.textAlign='left';y+=44};
 line('MAGAZIN DEMO SRL');line('CUI RO12345674');line('BON FISCAL NR. 1508');for(let i=0;i<items;i++)line('PRODUS '+(i+1),'1,00');line('TOTAL',total);line('TOTAL TVA','21,00');line('NUMERAR',total);line('DATA 05.12.2026');
 const b=await new Promise(r=>c.toBlob(r,'image/png'));return [...new Uint8Array(await b.arrayBuffer())];
},{ink,tilt,items,total});
for(const [name,size,port,photo] of [['a faded tilted receipt on desktop',SIZES.desktop,8215,{ink:'#8d8a84',tilt:3,items:3,total:'121,00'}],['a long receipt on phone',SIZES.phone,8216,{ink:'#222',tilt:0,items:40,total:'1.121,00'}]])test('reading '+name,{timeout:110000},async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size);await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 const bytes=await draw(page,photo),id=await page.evaluate(async({bytes,client})=>{const f=new FormData();f.append('file',new File([new Uint8Array(bytes)],'bon.png',{type:'image/png'}));f.append('kind','receipt');f.append('client_id',client);f.append('period','2026-12');f.append('raw_text','');const r=await fetch('/api/documents',{method:'POST',body:f});return (await r.json()).id},{bytes,client:b.seed.clients[0].id});assert(id);
 await page.evaluate(id=>{const x=document.createElement('button');x.dataset.act='review:'+id;document.querySelector('#workflow-main').append(x);x.click()},id);
 const f=page.locator('#review-form');await f.waitFor();await page.locator('#ocr-retry-status').getByText(/câmpuri|câmp|Alege următorul/).waitFor({timeout:90000});
 const got=await f.evaluate(f=>Object.fromEntries(['number','date','total','vat','cash'].map(k=>[k,f.elements[k].value])));console.log('READ',JSON.stringify(got),await page.locator('.ocr-uncertain').innerText().catch(()=>''));
 // A field is either read correctly or marked; a silent wrong value is the failure that matters.
 const right={number:'1508',date:'2026-12-05',total:photo.total==='121,00'?'121':'1121',vat:'21',cash:photo.total==='121,00'?'121':'1121'};
 for(const [k,v] of Object.entries(right))if(got[k]!==v&&(got[k]||['number','date','total'].includes(k)))assert.equal(await f.locator('[name='+k+']').getAttribute('data-uncertain'),'1',k+' is '+got[k]+' and not marked');
 assert.equal(got.total,right.total);await f.locator('[name=cash]').fill('5');await f.getByText('Plățile nu dau totalul.').waitFor();await b.noOverflow(page);await b.shot(page,'ocr-'+(port===8215?'desktop':'phone'));assert.deepEqual(b.errors.filter(e=>!/onnxruntime.*Unknown CPU vendor/.test(e)),[]);
});
