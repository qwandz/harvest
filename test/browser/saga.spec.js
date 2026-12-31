// Paste the SAGA journal, see what differs, keep the report.
import test from 'node:test';
import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
for(const [name,size,port] of [['desktop',SIZES.desktop,8207],['phone',SIZES.phone,8208]])test('SAGA comparison on '+name,async t=>{
 const b=await openBrowser(t,{port,async prepare(cab,seed){const a=seed.clients[0],x=await cab.DB.prepare("SELECT workspace_id ws,id me FROM users WHERE role='accountant' LIMIT 1").first();
  for(const [i,n] of [['1','F 1'],['2','F 2']])await cab.DB.prepare("INSERT INTO documents(id,workspace_id,client_id,uploader,source,name,kind,status,data,object_key,mime,sha256) VALUES(?,?,?,?,'upload',?,'invoice','exported',?,?,'application/xml',?)").bind('x'+i,x.ws,a.id,x.me,n,JSON.stringify({number:n,date:'2026-12-02',net:1000,vat:210,total:1210,seller:{cui:'9',name:'Depozit SRL'},buyer:{cui:a.cui},lines:[{account:'371',net:1000}]}),'k'+i,'s'+i).run();
  await cab.DB.prepare("INSERT INTO exports(id,workspace_id,client_id,user_id,document_ids,object_key) VALUES('00000000-0000-4000-8000-0000000000e1',?,?,?,'[\"x1\",\"x2\"]','k')").bind(x.ws,a.id,x.me).run()}}),page=await b.page('owner',size);
 await page.goto(b.origin+'/#cabinet');await page.getByRole('heading',{name:/Clienții mei/}).waitFor();
 await page.evaluate(()=>{const x=document.createElement('button');x.dataset.act='nav:exports';document.querySelector('#workflow-main').append(x);x.click()});
 await page.locator('[data-saga-tab=history]').click();const all=page.locator('#saga-history-all');if(!await all.isChecked())await all.check();await page.getByRole('button',{name:'Compară cu SAGA'}).click();
 const m=page.locator('.saga-compare');await m.getByLabel(/^Jurnalul din SAGA/).fill('Nr. document\tCod fiscal\tBaza\tTVA\tTotal\tCont\nF1\t9\t1.000,00\t210,00\t1.210,00\t371\nF2\t9\t1.000,00\t190,00\t1.190,00\t371');
 await m.getByText('1 factură diferă din 2').waitFor();await m.getByText('TVA: Harvest 210,00 · SAGA 190,00').waitFor();await b.noOverflow(page);await b.shot(page,'saga-'+name);
 await m.getByLabel('Am verificat diferențele').check();await m.getByRole('button',{name:'Salvează raportul'}).click();await m.getByText(/SAGA C · firma de test · 1 diferență/).waitFor();assert.deepEqual(b.errors,[]);
});
