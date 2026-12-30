// Isolated drill: two firms with originals, requests, messages and revisions,
// a lost upload answer, then the store is copied, destroyed and opened again.
import test from 'node:test';import assert from 'node:assert/strict';
import {mkdtempSync,cpSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash} from 'node:crypto';
import {openCabinet,seedCabinet,PASSWORD} from './support/cabinet.js';
const sha=b=>createHash('sha256').update(Buffer.from(b)).digest('hex');
test('two complete dossiers survive loss of the running store',{timeout:120000},async()=>{
 const dir=mkdtempSync(join(tmpdir(),'harvest-drill-')),live=join(dir,'live'),copy=join(dir,'copy');let cab;
 try{
  cab=await openCabinet({persist:live});const s=await seedCabinet(cab,{firms:2});const [a,b]=s.clients;
  // The database commits the upload but its answer is lost: the original must stay.
  const real=cab.env.DB;let lose=true;
  cab.env.DB=new Proxy(real,{get(t,k){if(k==='batch')return async x=>{const r=await t.batch(x);if(lose&&x.length===2){lose=false;throw Error('network')}return r};const v=t[k];return typeof v==='function'?v.bind(t):v}});
  const lost=await s.upload(s.owner,b.id,s.png(9),'act-b.png','other',{period:''}).catch(e=>e);cab.env.DB=real;assert.equal(lose,false);assert.ok(lost.id,String(lost));
  await s.upload(s.owner,b.id,s.png(10),'recipisa-b.png','other');
  await cab.post('/tasks',{client_id:b.id,period:s.period,title:'Contract',kind:'other'},s.owner,201);
  const tables=(await real.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' ORDER BY name").all()).results.map(x=>x.name);
  const counts=async db=>{const out={};for(const t of tables)out[t]=(await db.prepare('SELECT count(*) n FROM "'+t+'"').first()).n;return out};
  const before=await counts(real),started=performance.now();
  await cab.close();cab=null;cpSync(live,copy,{recursive:true});rmSync(live,{recursive:true,force:true});
  cab=await openCabinet({persist:copy,migrate:false});
  assert.deepEqual(await counts(cab.DB),before);assert.deepEqual((await cab.DB.prepare('PRAGMA foreign_key_check').all()).results,[]);
  const owner=await cab.enter('/login',{username:'contabil',password:PASSWORD}),stranger=await cab.enter('/login',{username:'strain',password:PASSWORD},'192.0.2.40');
  const docs=(await cab.DB.prepare('SELECT id,client_id,sha256 FROM documents ORDER BY client_id').all()).results;assert.equal(docs.length,4);
  for(const c of [a,b]){assert.equal(docs.filter(d=>d.client_id===c.id).length,2);const r=await cab.post('/originals/check',{client_id:c.id,confirm:true},owner);assert.deepEqual([r.checked,r.missing],[2,0])}
  for(const d of docs){assert.equal(sha(await(await cab.call('/documents/'+d.id+'/file',{cookie:owner})).arrayBuffer()),d.sha256);await cab.call('/documents/'+d.id+'/file',{cookie:stranger,code:404})}
  console.log('Restaurare sintetică verificată în '+Math.round(performance.now()-started)+' ms');
 }finally{await cab?.close();rmSync(dir,{recursive:true,force:true})}
});
