// Harvest AI on its own page: ask, see the source, hand the question to the accountant, teach the answer.
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';import {openBrowser,SIZES} from './support.js';import {loadLaws} from '../../src/law-library.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8238],['phone',SIZES.phone,8239]])test('Harvest AI on '+name,{timeout:100000},async t=>{
 const AI={run:async(_,i)=>{const q=i.messages.at(-1).content;return {choices:[{message:{content:/cota|TVA/i.test(q.split('ÎNTREBARE')[1])?'Cota standard de TVA este **21%** [1].\n\nCota redusă de **11%** se aplică, de exemplu, pentru:\n- medicamente\n- alimente\n- restaurant și catering [1]':'Nu am găsit răspunsul în textele verificate. Întreabă contabilul.'}}],usage:{prompt_tokens:2500,completion_tokens:90}}}};
 const b=await openBrowser(t,{port,env:{AI},prepare:async(cab)=>{const h={all:async(e,q,...a)=>(await e.DB.prepare(q).bind(...a).all()).results,sql:(e,q,...a)=>e.DB.prepare(q).bind(...a)};while(await loadLaws(cab.env,h,{max:12}));}});
 const shot=async(p,n)=>{if(process.env.BROWSER_SHOTS)await p.screenshot({path:process.env.BROWSER_SHOTS+'/assistant-'+n+'-'+name+'.png'})};
 const client=await b.page('client',size);await client.goto(b.origin);const fab=p=>p.locator('nav:visible').getByRole('button',{name:'Harvest AI',exact:true});await fab(client).click();
 const panel=p=>p.locator('.ha-page');await panel(client).getByText('Cu ce te ajut?').waitFor();await shot(client,'start');
 const say=async(p,q)=>{await p.getByLabel('Întrebarea ta').fill(q);await p.getByRole('button',{name:'Trimite',exact:true}).click()};
 await say(client,'Care este cota de TVA?');await panel(client).getByText('restaurant și catering').waitFor();await client.getByRole('button',{name:'Sursa 1'}).first().click();await client.getByText('nivelul acesteia este 21%').waitFor();assert.match(await client.getByRole('link',{name:'Deschide actul'}).first().getAttribute('href'),/^https:\/\/static\.anaf\.ro\//);await b.noOverflow(client);await shot(client,'raspuns');
 await say(client,'Vineri este deschis la birou?');await panel(client).getByText('Nu am găsit răspunsul').waitFor();const send=client.getByRole('button',{name:'Întreabă contabilul'}).last();await send.click();await client.getByText('Trimis contabilului').waitFor();
 const owner=await b.page('owner',size);await owner.goto(b.origin);await fab(owner).click();await owner.getByRole('button',{name:/Ce a învățat/}).click();await owner.getByText('Vineri este deschis la birou?').waitFor();await shot(owner,'invata');
 await panel(owner).getByRole('button',{name:'Răspunde',exact:true}).click();await owner.getByLabel('Răspunsul corect').fill('Da, vineri până la ora 13.');await owner.getByLabel('Cine primește răspunsul').selectOption('clients');await shot(owner,'raspunde');await owner.getByRole('button',{name:'Trimite și învață'}).click();await owner.getByText('Răspunsuri învățate: 1').waitFor();
 await owner.getByRole('button',{name:'Întreabă',exact:true}).click();await say(owner,'Ce am de făcut azi?');await panel(owner).locator('.ha-actions button').first().waitFor();await b.noOverflow(owner);await shot(owner,'azi');
 const open=panel(owner).locator('.ha-actions [data-act]').first();if(await open.count()){await open.click();await panel(owner).waitFor({state:'detached'});await fab(owner).click();await panel(owner).getByText('Ce am de făcut azi?').waitFor()}
 
 assert.deepEqual(b.errors,[]);
});
