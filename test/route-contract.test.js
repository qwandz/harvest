// Fixes the replies of the dossier, export and sync routes for every kind of user, so moving their code cannot change them (K09).
// To accept an intended change: ROUTE_CONTRACT=write node --test test/route-contract.test.js, then review the diff.
import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync,writeFileSync} from 'node:fs';
import {openCabinet,seedCabinet,PASSWORD} from './support/cabinet.js';
const FILE=new URL('./fixtures/route-contract.json',import.meta.url),NIL='00000000-0000-4000-8000-000000000000';
test('dossier, export and sync routes answer exactly as recorded',{timeout:110000},async()=>{
 const c=await openCabinet(),real=globalThis.fetch;globalThis.fetch=async()=>{throw TypeError('offline')};
 try{
  const s=await seedCabinet(c),names=new Map(),a=s.clients[0].id;
  const link=(await c.post('/team/invite',{email:'coleg@example.invalid',client_ids:[a],confirm:true},s.owner,201)).link;
  const staff=await c.enter('/team/redeem',{code:new URL(link).hash.split('=')[1],username:'coleg',name:'Coleg',password:PASSWORD,password_confirmation:PASSWORD},'192.0.2.23');
  await c.DB.prepare("UPDATE documents SET created_at=datetime('now','-1 hour') WHERE id=?").bind(s.invoice).run();
  const say=(id,n)=>names.set(id,n);say(a,'<firma1>');s.clients.slice(1).forEach((x,i)=>say(x.id,'<firma'+(i+2)+'>'));say(s.foreignClient.id,'<firma-straina>');say(s.invoice,'<factura>');say(s.z,'<raport-z>');say(s.task,'<cerere>');
  const plain=t=>{for(const [id,n]of names)t=t.replaceAll(id,n);return t.replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,'<id>').replace(/\b[0-9a-f]{64}\b/g,'<hash>').replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(\.\d+)?Z?/g,'<ora>').replace(/HV-[A-F0-9]+/g,'<cod>')};
  const month='2026-12',routes=[
   ...['/paperwork?period='+month,'/paperwork?period=x','/paperwork/documents?period='+month+'&client='+a,'/document-index?client='+a,'/document-index?limit=x','/archive?q=demo','/archive?period=13','/documents','/documents?client='+a,'/documents/'+s.invoice,'/documents/'+NIL,'/documents/'+s.z+'/file','/z-summary?client='+a,'/z-summary?client='+a+'&period=x','/exports','/exports/preview?client='+a+'&period='+month,'/exports/preview?client='+a+'&period=x','/exports/'+NIL+'/file','/integrations/status','/registry/history?client='+a,'/saga/status','/anaf/status','/anaf/callback','/anaf/callback?state=x&error=access_denied','/anaf/sync-report?client_id='+a+'&days=30','/anaf/sync-report?client_id='+a+'&days=999'].map(p=>['GET',p]),
   ...[['/paperwork/submit',{period:month}],['/paperwork/submit',{period:month,confirm:true}],['/documents/'+s.invoice+'/reject',{note:''}],['/documents/'+s.invoice+'/approve',{data:[]}],['/exports',{client_id:a,period:month}],['/exports',{client_id:a,period:month,confirm:true,items:[]}],['/exports/'+NIL+'/saga',{}],['/exports/'+NIL+'/saga',{confirm:true}],['/registry/check',{client_id:a,date:'x'}],['/saga/check',{client_id:a}],['/saga/check',{client_id:a,account:'4111'}],['/saga/interrupt',{}],['/saga/interrupt',{confirm:true,started:'x'}],['/saga/connect',{key:'x'}],['/saga/connect',{key:'synthetic-key-0123'}],['/saga/disconnect',{}],['/anaf/config',{client_id:'x'}],['/anaf/check',{client_id:a}],['/anaf/connect',{}],['/anaf/sync',{client_id:a,days:30}],['/anaf/sync',{client_id:a,days:0}],['/anaf/config',{client_id:'synthetic-client-id-0001',client_secret:'synthetic-client-secret-0001'}],['/anaf/status-after',null],['/anaf/connect',{}],['/anaf/check',{client_id:a}],['/anaf/sync',{client_id:a,days:30}],['/anaf/sync',{client_id:a,days:30,retry:['x']}],['/anaf/disconnect',{}],['/anaf/config/remove',{}]].map(([p,b])=>b?['POST',p,b]:['GET','/anaf/status']),
   ['PUT','/exports'],['DELETE','/saga/connect'],['GET','/anaf/config'],['GET','/nu-exista'],
  ],out={};let n=0;
  const users={anonim:undefined,titular:s.owner,client:s.client,colaborator:staff,strain:s.foreign};
  for(const [who,cookie]of Object.entries(users))for(const [method,path,body]of routes){
   n++;const r=await c.request(path,{method,body,cookie,ip:'198.51.'+(n>>8)+'.'+(n&255)}),type=(r.headers.get('content-type')||'').split(';')[0],loc=r.headers.get('location');
   const text=type==='application/json'||type==='text/csv'?await r.text():(await r.arrayBuffer()).byteLength+' octeți';
   out[String(n).padStart(3,'0')+' '+who+' '+method+' '+plain(path)]=[r.status,type,plain(text).replace(/state=<hash>/g,'state=<s>').slice(0,1500),...(loc?[loc]:[])];
  }
  const got=JSON.stringify(out,null,1)+'\n';if(process.env.ROUTE_CONTRACT==='write')writeFileSync(FILE,got);
  const want=JSON.parse(readFileSync(FILE,'utf8'));for(const k of new Set([...Object.keys(want),...Object.keys(out)]))assert.deepEqual(out[k],want[k],k);
 }finally{globalThis.fetch=real;await c.close()}
});
