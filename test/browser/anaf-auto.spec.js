import test from 'node:test';import assert from 'node:assert/strict';
import {openBrowser,SIZES} from './support.js';
test('coverage lists firms needing attention and the nightly import can be started and stopped',async t=>{
 const b=await openBrowser(t,{port:8152}),{post,DB}=b.cabinet;
 await post('/anaf/config',{client_id:'synthetic-app-id',client_secret:'synthetic-app-secret'},b.seed.owner);
 const rev=(await DB.prepare('SELECT revision FROM anaf_apps').first()).revision;
 await DB.prepare("INSERT INTO anaf_connections(workspace_id,encrypted,app_revision) VALUES('harvest-owner','synthetic',?)").bind(rev).run();
 await DB.prepare("INSERT INTO integration_checks(workspace_id,client_id,provider,state,http_status,message) VALUES('harvest-owner',?,'anaf','verified',200,'ok'),('harvest-owner',?,'anaf','failed',403,'nu')").bind(b.seed.clients[0].id,b.seed.clients[1].id).run();
 for(const [name,size] of Object.entries(SIZES)){
  const page=await b.page('owner',size);await page.goto(b.origin+'/#view=anaf');
  await page.getByText('3 din 3 firme cer atenție.').waitFor();
  const summary=page.locator('.anaf-auto summary');
  if(name==='phone'){await summary.click();await page.locator('.anaf-auto [name=confirm]').check();await page.getByRole('button',{name:'Pornește importul automat'}).click();await page.getByText('noaptea · pornit').waitFor()}
  await b.noOverflow(page);await b.shot(page,'auto-'+name);
  if(name==='desktop'){await page.locator('.anaf-auto [data-off]').click();await page.getByText('noaptea · oprit').waitFor()}
 }
 assert.deepEqual(b.errors,[]);
});
