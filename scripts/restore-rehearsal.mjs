// Restore rehearsal on the real Cloudflare account, in resources made for this run only and removed at the end.
// Synthetic firms and files. The production database, files and Worker are never named, read or bound.
import {createHash,randomBytes} from 'node:crypto';import {writeFileSync,rmSync} from 'node:fs';import {pathToFileURL} from 'node:url';
import {cloudflareAPI,resolveAccountId} from './cloudflare.mjs';
import {openCabinet,seedCabinet,PASSWORD} from '../test/support/cabinet.js';
import {runOriginalCopies} from '../src/original-copies.js';
const EU={'cf-r2-jurisdiction':'eu'},PREFIX='harvest-rehearsal-',NAME=/^harvest-rehearsal-[a-f0-9]{12}(-copy)?$/;
const sha=b=>createHash('sha256').update(b).digest('hex');
const must=(ok,text)=>{if(!ok)throw Error('Repetiția a eșuat: '+text)};
// Search indexes are rebuilt by triggers and keep internal tables of their own.
const tablesOf=async db=>(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND sql NOT LIKE 'CREATE VIRTUAL%' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name NOT LIKE '%\\_fts%' ESCAPE '\\' ORDER BY name").all()).results.map(x=>x.name);
/** Row count and fingerprint of the full content of every table. */
export async function fingerprint(db){
 const names=await tablesOf(db),out={};
 for(let i=0;i<names.length;i+=40){const r=await db.batch(names.slice(i,i+40).map(t=>db.prepare('SELECT * FROM "'+t+'"')));r.forEach((x,j)=>{out[names[i+j]]=x.results.length+':'+sha(x.results.map(v=>JSON.stringify(v)).sort().join('\n'))})}
 return out;
}
async function emptyBucket(b){for(;;){const keys=(await b.list({limit:500})).objects.map(o=>o.key);if(!keys.length)return;await b.delete(keys)}}
/** `point()` marks the moment to return to; `back(mark)` returns the database to it and gives the cabinet to use from then on. */
export async function rehearse(cab,{point,back,log=console.log}){
 const s=await seedCabinet(cab,{firms:2}),[a,b]=s.clients;
 await s.upload(s.owner,b.id,s.png(9),'act-b.png','other',{period:''});await s.upload(s.owner,b.id,s.png(10),'recipisa-b.png','other');
 await cab.post('/tasks',{client_id:b.id,period:s.period,title:'Contract',kind:'other'},s.owner,201);
 const sql=(e,q,...x)=>e.DB.prepare(q).bind(...x),h={all:async(...x)=>(await sql(...x).all()).results,first:(...x)=>sql(...x).first(),run:(...x)=>sql(...x).run(),now:()=>Math.floor(Date.now()/1000)};
 const copied=await runOriginalCopies(cab.env,h);must(!copied.failed&&!copied.missing,'copia originalelor');
 const docs=(await cab.DB.prepare('SELECT id,client_id,sha256 FROM documents ORDER BY id').all()).results;must(docs.length===4,'patru documente așteptate');
 const before=await fingerprint(cab.DB),mark=await point();
 // The disaster: every original is gone and the database is damaged.
 await emptyBucket(cab.FILES);await cab.DB.batch([cab.DB.prepare("UPDATE documents SET sha256='pierdut-'||id,name='stricat'"),cab.DB.prepare('DELETE FROM workflow_tasks')]);
 must(JSON.stringify(await fingerprint(cab.DB))!==JSON.stringify(before),'defectul nu s-a produs');
 const started=performance.now();cab=await back(mark);const after=await fingerprint(cab.DB),database=performance.now()-started;
 const changed=Object.keys(before).filter(t=>before[t]!==after[t]);must(!changed.length&&Object.keys(after).length===Object.keys(before).length,'tabele diferite: '+changed.join(', '));
 must(!(await cab.DB.prepare('PRAGMA foreign_key_check').all()).results.length,'legături rupte');
 const owner=await cab.enter('/login',{username:'contabil',password:PASSWORD}),stranger=await cab.enter('/login',{username:'strain',password:PASSWORD},'192.0.2.40');
 for(const f of [a,b]){const r=await cab.post('/originals/check',{client_id:f.id,confirm:true},owner);must(r.checked===2&&r.missing===2,'originalele lipsă nu au fost găsite')}
 for(const d of docs)await cab.post('/originals/from-copy',{document_id:d.id,confirm:true},owner);
 for(const f of [a,b]){const r=await cab.post('/originals/check',{client_id:f.id,confirm:true},owner);must(r.checked===2&&r.missing===0,'dosar incomplet')}
 for(const d of docs){must(sha(Buffer.from(await(await cab.call('/documents/'+d.id+'/file',{cookie:owner})).arrayBuffer()))===d.sha256,'original diferit');await cab.call('/documents/'+d.id+'/file',{cookie:stranger,code:404})}
 const r={tables:Object.keys(before).length,documents:docs.length,databaseSeconds:+(database/1000).toFixed(1),totalSeconds:+((performance.now()-started)/1000).toFixed(1)};
 log('Repetiție reușită: '+r.tables+' tabele identice, '+r.documents+' originale identice în două dosare, drepturi păstrate. Baza: '+r.databaseSeconds+' s, total: '+r.totalSeconds+' s.');return r;
}
/** Creates the run's own resources, always removes exactly those, and reports anything left. */
export async function withRemote(call,work,{id=randomBytes(6).toString('hex'),wait=()=>new Promise(r=>setTimeout(r,3000))}={}){
 const name=PREFIX+id,buckets=[name,name+'-copy'],made=[];let db,failure,result,emptyAll=async()=>{};
 try{
  db=await call('/d1/database',{method:'POST',body:{name,jurisdiction:'eu'}});must(db.name===name&&db.jurisdiction==='eu','baza temporară');
  for(const b of buckets){const r=await call('/r2/buckets',{method:'POST',headers:EU,body:{name:b,storageClass:'Standard'}});made.push(b);must(r.name===b,'spațiul temporar')}
  result=await work({name,buckets,databaseId:db.uuid,onOpen:f=>{emptyAll=f}});
 }catch(e){failure=e}
 const left=[];try{await emptyAll()}catch{}
 for(const b of made){must(NAME.test(b),'nume neașteptat');try{await call('/r2/buckets/'+b,{method:'DELETE',headers:EU})}catch{await wait();try{await call('/r2/buckets/'+b,{method:'DELETE',headers:EU})}catch{left.push(b)}}}
 if(db){must(NAME.test(db.name),'nume neașteptat');try{await call('/d1/database/'+db.uuid,{method:'DELETE'})}catch{left.push(db.name)}}
 if(left.length)throw Error('Resurse temporare rămase, de șters manual: '+left.join(', ')+(failure?'. '+failure.message:''));
 if(failure)throw failure;return result;
}
async function main(){
 const token=process.env.CLOUDFLARE_API_TOKEN,accountId=await resolveAccountId({accountId:process.env.CLOUDFLARE_ACCOUNT_ID,token});process.env.CLOUDFLARE_ACCOUNT_ID=accountId;
 const call=await cloudflareAPI({accountId,token}),{getPlatformProxy}=await import('wrangler'),config='.harvest-rehearsal.json';
 const r=await withRemote(call,async({name,buckets,databaseId,onOpen})=>{
  writeFileSync(config,JSON.stringify({name,compatibility_date:'2026-12-01',d1_databases:[{binding:'DB',database_name:name,database_id:databaseId,remote:true}],r2_buckets:['FILES','COPIES'].map((binding,i)=>({binding,bucket_name:buckets[i],jurisdiction:'eu',remote:true}))}));
  const proxy=await getPlatformProxy({configPath:config,persist:false});
  onOpen(async()=>{try{await emptyBucket(proxy.env.FILES);await emptyBucket(proxy.env.COPIES)}finally{await proxy.dispose();rmSync(config,{force:true})}});
  const cab=await openCabinet({bindings:proxy.env}),path='/d1/database/'+databaseId+'/time_travel/';
  return rehearse(cab,{point:async()=>{const {bookmark}=await call(path+'bookmark');must(typeof bookmark==='string'&&bookmark,'punctul de restaurare');return bookmark},back:async mark=>{await call(path+'restore?bookmark='+encodeURIComponent(mark),{method:'POST'});return cab}});
 });
 if(process.env.GITHUB_STEP_SUMMARY)writeFileSync(process.env.GITHUB_STEP_SUMMARY,'## Repetiție de restaurare\n\n'+r.tables+' tabele și '+r.documents+' originale identice, două dosare, drepturi păstrate. Baza: '+r.databaseSeconds+' s; total: '+r.totalSeconds+' s. Date sintetice; resursele temporare au fost șterse.\n',{flag:'a'});
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().then(()=>process.exit(0),e=>{console.error(e.message);process.exit(1)});
