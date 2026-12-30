// Ask every firm at once; a failed firm is retried alone and nobody is asked twice.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8162],['phone',SIZES.phone,8163]])test('missing papers for all firms on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size);let calls=0,broken=true;
 await page.route('**/api/paper-requests*',async r=>{
  if(r.request().method()==='GET'){const x=await r.fetch(),j=await x.json();j.clients.forEach(c=>c.account=true);return r.fulfill({response:x,json:j})}
  calls++;const body=r.request().postDataJSON();if(body.client_id!==b.seed.clients[0].id){if(broken)return r.abort();return r.fulfill({status:201,json:{requested:body.kinds}})}return r.continue();
 });
 await page.goto(b.origin+'/#cabinet');await page.getByRole('button',{name:'Cere actele lipsă'}).click();
 const [a,c]=b.seed.clients;const box=(k,f)=>page.getByLabel(k+' · '+f.name,{exact:true});await box('Rapoarte Z',a).waitFor();
 for(const f of [a,c])for(const k of ['Extras bancar','Facturi','Bonuri','Rapoarte Z'])if(await box(k,f).count())await box(k,f).setChecked(k==='Bonuri');
 await page.getByText(/mai avem nevoie de: bonuri/).waitFor();await b.noOverflow(page);await b.shot(page,'papers-'+name);
 await page.getByLabel('Confirm firmele și mesajul').check();await page.getByRole('button',{name:/^Trimite la 2/}).click();
 await page.getByText('Trimis la 1 firmă. Netrimis la 1 firmă: au rămas bifate.').waitFor();await b.noOverflow(page);await b.shot(page,'papers-retry-'+name);
 broken=false;await page.getByLabel('Confirm firmele și mesajul').check();await page.getByRole('button',{name:'Reîncearcă la 1 firmă'}).click();
 await page.getByText('Trimis la 2 firme.').waitFor();assert.equal(calls,3);
 const post=x=>page.evaluate(async x=>{const r=await fetch('/api/paper-requests',{method:'POST',headers:{'Content-Type':'application/json','X-Harvest':'1'},body:JSON.stringify(x)});return [r.status,await r.json()]},x);
 const data=await (await page.request.get(b.origin+'/api/paper-requests?period=2026-12')).json(),mine=data.clients.find(x=>x.id===a.id);assert(mine.asked.includes('receipt'));
 const again=await post({client_id:a.id,period:'2026-12',kinds:['receipt'],due_date:'2099-01-05',message:'x',confirm:true});assert.deepEqual(again,[200,{requested:[]}]);
 const talk=await (await page.request.get(b.origin+'/api/hub/messages?client='+a.id)).json();assert.equal(talk.messages.filter(m=>/mai avem nevoie de: bonuri/.test(m.body)).length,1);
});
