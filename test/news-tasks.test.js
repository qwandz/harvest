import test from 'node:test';import assert from 'node:assert/strict';
import {openCabinet,seedCabinet} from './support/cabinet.js';import {accountingDay} from '../src/workflow.js';
import {currentBriefingItems,briefingHTML} from '../src/briefing-ui.js';
test('a fiscal headline becomes one task for each firm the accountant confirms, and the task outlives the headline',{timeout:90000},async()=>{
 const cab=await openCabinet();try{
  const s=await seedCabinet(cab),{json,post,DB}=cab,[a,b,c]=s.clients,today=accountingDay(),in60=new Date(Date.parse(today)+60*86400000).toISOString().slice(0,10);
  const fact=(client,value)=>post('/tax-vector',{client:client.id,cui:client.cui,attribute:'vat',value,seq:0,starts:'2026-01-01',ends:null,evidence:'Certificat 1',confirm:true},s.owner,201);
  await fact(a,'Înregistrare normală');await fact(b,'Neînregistrat');
  const firms=(await json('/news-tasks?topic=tva',{cookie:s.owner})).firms;assert.deepEqual([a,b,c].map(x=>firms.find(f=>f.id===x.id).match),['yes','no','unknown']);
  const item={id:'n1',url:'https://www.anaf.ro/stire-tva',title:'Modificări privind TVA pentru contribuabili',topic:'fiscal',relevant:true,publishedAt:new Date().toISOString()};
  assert.match(briefingHTML({items:[item],sources:[]}),/Verifică firmele afectate/);
  const body={title:item.title,url:item.url,clients:[a.id,c.id],due_date:in60,confirm:true};
  await post('/news-tasks',{...body,confirm:false},s.owner,400);await post('/news-tasks',{...body,url:'javascript:alert(1)'},s.owner,400);await post('/news-tasks',{...body,clients:[a.id,s.foreignClient.id]},s.owner,404);await post('/news-tasks',body,s.client,403);
  assert.deepEqual(await post('/news-tasks',body,s.owner,201),{created:2,existing:0});
  // A repeated confirmation adds only the firm that was missing.
  assert.deepEqual(await post('/news-tasks',{...body,clients:[a.id,b.id,c.id]},s.owner,201),{created:1,existing:2});
  assert.deepEqual(currentBriefingItems({items:[item]},new Date(Date.now()+15*86400000)),[],'the headline leaves after 14 days');
  const rows=(await DB.prepare("SELECT status,due_date,note FROM workflow_tasks WHERE template_key LIKE 'news:%'").all()).results;assert.equal(rows.length,3);assert.ok(rows.every(r=>r.status==='open'&&r.due_date===in60&&r.note.includes(item.url)));
 }finally{await cab.close()}
});
