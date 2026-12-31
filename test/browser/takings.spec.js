// The month's takings: differences first, platform payouts never counted as new sales.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
import {compareTakings} from '../../src/daily-takings.js';
import {zIdentity} from '../../src/paperwork.js';
const z=(number,date)=>{const data={zMode:'standard',number,device:'AB1234567890',date,currency:'RON',net:100,vat:21,total:121,cash:21,card:100,other:0};return {id:number,kind:'z',status:'approved',name:'Z',intake_period:'2026-12',duplicate_key:zIdentity(data),identity_count:1,data}};
const sample=compareTakings({period:'2026-12',docs:[z('0001','2026-12-01'),z('0002','2026-12-02')],cash:[{entry_date:'2026-12-01',direction:'in',kind:'cash',amount:2100},{entry_date:'2026-12-02',direction:'in',kind:'cash',amount:2000},{entry_date:'2026-12-01',direction:'in',kind:'pos',amount:10000},{entry_date:'2026-12-02',direction:'in',kind:'pos',amount:10000}],statements:[{account:'RO',rows:[{date:'2026-12-03',cents:9800,description:'Decontare POS 01.12'}]}],settlements:[{id:'s',channel:'Platformă demo',reference:'12/2026',totals:{gross_cents:100000,fee_cents:15000,refund_cents:10000,adjustment_cents:0,expected_cents:75000},bank_cents:null}]});
for(const [name,size,port] of [['desktop',SIZES.desktop,8176],['phone',SIZES.phone,8177]])test('monthly takings on '+name,async t=>{
 const b=await openBrowser(t,{port}),page=await b.page('owner',size);
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 await page.evaluate(()=>{const x=document.createElement('button');x.dataset.act='nav:retail-tender-review';document.querySelector('#workflow-main').append(x);x.click()});
 const box=page.locator('#daily-takings-screen');await box.getByLabel('Luna').fill('2026-12');await box.getByLabel('Firmă').selectOption(b.seed.clients[1].id);await box.getByText(/Nu există rapoarte Z aprobate/).waitFor();
 await page.route('**/api/daily-takings?*',r=>r.fulfill({json:sample}));await box.getByLabel('Firmă').selectOption(b.seed.clients[0].id);
 await box.getByText('−1,00 lei').waitFor();await box.getByText('Nelegat de bancă').waitFor();await box.getByText(/Suma virată de platformă nu se mai adaugă/).waitFor();await box.getByText('Pe zile · 1 cu diferențe').click();
 assert.equal(await box.getByText('De verificat').count(),1);await b.noOverflow(page);await b.shot(page,'takings-'+name);
});
