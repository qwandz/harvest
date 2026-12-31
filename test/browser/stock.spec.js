// Receipt in packs, sale, return tied to the sale, then an approved inventory difference.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8174],['phone',SIZES.phone,8175]])test('stock movements on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size),client=b.seed.clients[0].id;
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 await page.evaluate(async client=>{const post=(p,x)=>fetch('/api/stock-work/'+p,{method:'POST',headers:{'Content-Type':'application/json','X-Harvest':'1'},body:JSON.stringify({client,confirm:true,...x})}).then(r=>{if(!r.ok)throw Error(p+r.status)});await post('product',{name:'Apă',sku:'APA',unit:'buc',minimum:'0'});await post('location',{name:'Magazin'})},client);
 const go=p=>page.evaluate(p=>{const x=document.createElement('button');x.dataset.act='nav:'+p;document.querySelector('#workflow-main').append(x);x.click()},p);
 await go('stock-work');await page.locator('#stock-filter select[name=client]').selectOption(client);await page.getByRole('button',{name:'Deschide gestiunea'}).click();
 const f=page.locator('#stock-editor'),open=()=>page.locator('[data-act=stock-move]').first().click(),save=async()=>{await f.locator('[name=confirm]').check();await f.getByRole('button',{name:'Salvează'}).click();await f.waitFor({state:'detached'})};
 await open();assert.equal(await f.locator('[name=from_location]').isVisible(),false);await f.getByText('Introdu în altă unitate').click();await f.locator('[name=pack_unit]').fill('bax');await f.locator('[name=pack_size]').fill('12');await f.locator('[name=quantity]').fill('2');await f.locator('[name=description]').fill('NIR 1');await b.shot(page,'stock-move-'+name);await save();
 await open();await f.locator('[name=kind]').selectOption('sale');assert.equal(await f.locator('[name=to_location]').isVisible(),false);await f.locator('[name=quantity]').fill('10');await f.locator('[name=description]').fill('Bon 7');await save();
 await open();await f.locator('[name=kind]').selectOption('customer_return');await f.locator('[name=sale_id]').selectOption({index:1});await f.locator('[name=quantity]').fill('4');await f.locator('[name=description]').fill('Retur bon 7');await save();
 await page.getByText('Vândut 10 · returnat 4 · net 6 buc').waitFor();await page.getByRole('heading',{name:/Apă · 18 buc/}).waitFor();await b.noOverflow(page);await b.shot(page,'stock-'+name);
 const id=await page.evaluate(async client=>{const call=async(p,method,x)=>(await fetch('/api/'+p,{method,headers:{'Content-Type':'application/json','X-Harvest':'1'},body:x?JSON.stringify(x):undefined})).json(),s=await call('stock-work?client='+client,'GET');let c=(await call('stock-counts','POST',{client,location_id:s.locations[0].id,product_ids:[s.items[0].id],confirm:true})).session;c=(await call('stock-counts/'+c.id,'PATCH',{revision:c.revision,actual:[{product_id:s.items[0].id,quantity:'17'}],reason:'Numărat',confirm:true})).session;await call('stock-counts/'+c.id+'/review','POST',{revision:c.revision,reason:'Verificat',confirm:true});return c.id},client);
 await go('stock-counts');await page.locator('#count-filter select[name=client]').selectOption(client);await page.getByRole('button',{name:'Afișează fișele'}).click();await page.locator('[data-count="open:'+id+'"]').click();
 await page.locator('#count-approve').check();await page.getByRole('button',{name:'Înregistrează diferențele'}).click();await page.getByText('Diferențele au fost înregistrate în stoc: 1.').waitFor();await b.noOverflow(page);await b.shot(page,'stock-count-'+name);
});
