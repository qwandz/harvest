// From the firm row to a finished file: questions, only what fits, the client's papers, the document, the filing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8276],['phone',SIZES.phone,8277]])test('funding for one firm on '+name,async t=>{
 const AI={run:async(_,i)=>({choices:[{message:{content:/„Bugetul/.test(i.messages[0].content)?'Firma cere 150.000 lei.\n- utilaj: 180.000 lei\n- contribuția firmei: [de completat: suma]':'Firma F1 vrea un utilaj nou, ca să preia comenzile refuzate acum.'}}],usage:{prompt_tokens:10,completion_tokens:10}})};
 const b=await openBrowser(t,{port,env:{AI}}),page=await b.page('owner',size),firm=b.seed.clients[0];page.on('dialog',d=>d.accept());page.on('response',r=>{if(r.status()>=500)console.log(r.status(),new URL(r.url()).pathname)});
 await page.goto(b.origin+'/#cabinet');await page.getByRole('button',{name:'Finanțări · '+firm.name}).click();
 await page.getByRole('heading',{name:'Finanțări · '+firm.name}).waitFor();await b.noOverflow(page);await b.shot(page,'funding-start-'+name);
 const say=async(q,a)=>{const box=page.locator('.fu>.fu-ask');await box.getByRole('heading',{name:q}).waitFor();const s=box.locator('select');if(await s.count())await s.selectOption(a);else await box.getByRole('button',{name:a,exact:true}).click();await box.getByRole('heading',{name:q}).waitFor({state:'detached'})};
 for(let i=0;i<12&&await page.locator('.fu>.fu-ask').count();i++){const q=await page.locator('.fu>.fu-ask h2').innerText();await say(q,/județ/.test(q)?'Sibiu':/mărime/.test(q)?'Micro: sub 10 angajați':/insolvență|transport/.test(q)?'Nu':'Da')}
 await page.getByRole('heading',{name:/^Se potrivesc/}).waitFor();assert.equal(await page.getByText('parcurile de specializare').count(),0);await b.noOverflow(page);await b.shot(page,'funding-firm-'+name);
 await page.getByRole('button',{name:/pentru credite$/}).click();await page.getByRole('button',{name:'Pregătește dosarul · Garanția Instant IMM'}).click();
 await page.getByRole('heading',{name:'Garanția Instant IMM'}).waitFor();await page.getByLabel(/Certificatul de înregistrare/).check();await page.getByText('1 din').waitFor();
 await page.getByRole('button',{name:'Cere clientului ce lipsește'}).click();await page.getByText(/Cerut clientului, termen/).first().waitFor();assert.equal(await page.getByText(/Cerut clientului, termen/).count(),3);
 await page.getByLabel(/Ce vrea să facă firma/).fill('Un utilaj nou, ca să preia comenzile refuzate acum.');await page.getByLabel(/Ce sumă cere/).fill('150.000');await page.getByLabel(/Pe ce se cheltuiesc/).fill('utilaj 180.000 lei');
 await b.noOverflow(page);await b.shot(page,'funding-case-'+name);await page.getByRole('button',{name:'Scrie documentul cu Harvest AI'}).click();
 await page.getByText(/Mai (este|sunt) .*de completat/).waitFor();assert.match(await page.getByLabel('Pe scurt').inputValue(),/DEMO CLIENT SRL vrea un utilaj/);await b.noOverflow(page);await b.shot(page,'funding-plan-'+name);
 await page.getByLabel('Riscurile').fill('Furnizorul întârzie.');await page.getByRole('button',{name:'Salvează modificările'}).click();
 const [file]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Descarcă în Word'}).click()]);assert.match(file.suggestedFilename(),/^Plan-de-afaceri-DEMO-CLIENT-SRL\.docx$/);if(process.env.BROWSER_SHOTS)await file.saveAs(process.env.BROWSER_SHOTS+'/plan-'+name+'.docx');
 await page.getByLabel('Data depunerii').fill('2026-12-31');await page.getByLabel('Numărul de înregistrare primit').fill('12/2027');await page.getByRole('button',{name:'Consemnează depunerea'}).click();await page.getByText('Depus la 31.12.2026 · nr. 12/2027').waitFor();
 await page.getByRole('button',{name:'← Finanțări · '+firm.name}).click();await page.getByRole('heading',{name:'Dosare începute'}).waitFor();await page.getByRole('button',{name:'← Toate firmele'}).click();await page.getByLabel('Caută firma').waitFor();
 await page.getByText('Cine finanțează firmele în România').click();await page.getByRole('link',{name:'ANOFM și agențiile județene'}).waitFor();await b.noOverflow(page);await b.shot(page,'funding-list-'+name);assert.deepEqual(b.errors,[]);
});
