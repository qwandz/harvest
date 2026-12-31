import {API_AREAS} from '../src/support-routes.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import {readdirSync,readFileSync} from 'node:fs';
import {openCabinet,seedCabinet} from './support/cabinet.js';
import {EXPECTED_MIGRATION,usageState,recordFailure} from '../src/platform-admin.js';

test('release constant follows the last migration; usage thresholds are explicit',()=>{
 assert.equal(EXPECTED_MIGRATION,readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort().at(-1));
 assert.deepEqual([usageState(5,null),usageState(79,100),usageState(80,100),usageState(100,100)],['unset','ok','near','over']);
});
test('operator approves real access; other cabinets never see the platform panel',{timeout:90000},async()=>{
 const revision='a'.repeat(40),cab=await openCabinet({env:{HARVEST_REVISION:revision}});
 try{
  const s=await seedCabinet(cab),{post,json,request,DB}=cab;
  await DB.batch([DB.prepare('CREATE TABLE d1_migrations(id INTEGER PRIMARY KEY,name TEXT,applied_at TEXT DEFAULT CURRENT_TIMESTAMP)'),DB.prepare('INSERT INTO d1_migrations(name) VALUES(?)').bind('0131_fee_work.sql')]);
  for(const cookie of [s.foreign,s.client])assert.equal((await request('/platform',{cookie})).status,403);
  await post('/platform/access',{workspace_id:'harvest-owner',mode:'pilot',confirm:true},s.foreign,403);
  assert.equal((await post('/anaf/config',{client_id:'synthetic-app',client_secret:'synthetic-secret'},s.foreign,403)).error.includes('pilot'),true);
  assert.equal((await post('/access-request',{confirm:true},s.foreign,201)).request.state,'pending');
  await post('/access-request',{confirm:true},s.owner,409);
  let panel=await json('/platform',{cookie:s.owner});
  assert.equal(panel.release.revision,revision);assert.equal(panel.migration.current,false);assert.equal(panel.migration.applied,'0131_fee_work.sql');
  const target=panel.cabinets[0];assert.equal(target.request,'pending');
  assert.doesNotMatch(JSON.stringify(panel),/FIRMA STRAINA|DEMO CLIENT|example\.invalid/);
  assert(panel.usage.find(x=>x.metric==='uploads').amount>=2);
  await post('/platform/access',{workspace_id:target.id,mode:'private'},s.owner,400);
  await post('/platform/access',{workspace_id:target.id,mode:'private',confirm:true},s.owner);
  await post('/platform/access',{workspace_id:target.id,mode:'private',confirm:true},s.owner,409);
  await post('/anaf/config',{client_id:'synthetic-app',client_secret:'synthetic-secret'},s.foreign);
  // Withdrawal removes usable authorization together with the access.
  await DB.prepare("INSERT INTO anaf_connections(workspace_id,encrypted) VALUES(?,'x')").bind(target.id).run();
  await post('/platform/access',{workspace_id:target.id,mode:'pilot',confirm:true},s.owner);
  assert.equal(await DB.prepare('SELECT 1 FROM anaf_connections WHERE workspace_id=?').bind(target.id).first(),null);
  await post('/anaf/link',{confirm:true},s.foreign,403);
  await post('/platform/limit',{metric:'uploads',limit:2,confirm:true},s.owner);
  assert.equal((await json('/platform',{cookie:s.owner})).usage.find(x=>x.metric==='uploads').state,'over');
  // Failures expose a support code; the log holds neither identifiers nor text.
  const code=await recordFailure(cab.env,new Request('https://x.invalid/api/documents/'+s.invoice+'/file?secret=PRIVATE'),new TypeError('PRIVATE TEXT'));
  panel=await json('/platform',{cookie:s.owner});const row=panel.errors.find(x=>x.code===code);
  assert.equal(row.route,'/api/documents/:id/file');assert.equal(row.kind,'TypeError');assert.doesNotMatch(JSON.stringify(row),/PRIVATE/);
  const broken={...cab.env,DB:{prepare(){throw Error('PRIVATE DATABASE DETAIL')}}};
  const {default:worker}=await import('../src/worker.js');
  const r=await worker.fetch(new Request(cab.origin+'/api/clients',{headers:{Cookie:s.owner}}),broken),body=await r.json();
  assert.equal(r.status,500);assert.match(body.support_code,/^HV-[0-9A-F]{10}$/);assert.doesNotMatch(body.error,/PRIVATE/);
 }finally{await cab.close()}
});

test('support logs retain route templates only, even for alphabetic identifiers',async()=>{
 const rows=[];
 const env={DB:{prepare:()=>({bind:(...values)=>values}),batch:async batch=>rows.push(batch[0])}};
 for(const [path,expected] of [
  ['/api/documents/RO49AAAA1B31007593840000/file','/api/documents/:id/file'],
  ['/api/clients/Popescu','/api/clients/:id'],
  ['/api/payroll/1234567890123/7500','/api/payroll/:id'],
  ['/api/Popescu?token=private','/api/:id'],
  ['/Popescu','/:id'],
  ['/api/anaf/auto','/api/anaf/auto']
 ]){
  await recordFailure(env,new Request('https://example.invalid'+path,{method:'PRIVATE'}),{name:'Popescu'});
  assert.deepEqual(rows.at(-1).slice(1),['OTHER',expected,'Error']);
 }
});

test('an error in any part of Harvest keeps the name of that part',()=>{
 const src=new URL('../src/',import.meta.url),found=new Set();
 for(const n of readdirSync(src).filter(n=>n.endsWith('.js')))for(const [,area] of readFileSync(new URL(n,src),'utf8').matchAll(/['"`]\/api\/([a-z][a-z0-9-]*)/g))found.add(area);
 assert.ok(found.size>150);assert.deepEqual([...found].filter(a=>!API_AREAS.has(a)),[],'Add these to src/support-routes.js');
});
