// Every API address found in the source, asked by every kind of account.
// A new route is covered automatically; opening one to a client needs a deliberate edit here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {openCabinet,seedCabinet,PASSWORD} from './support/cabinet.js';
const src=new URL('../src/',import.meta.url);
const PATHS=[...new Set(readdirSync(src).filter(f=>f.endsWith('.js')).flatMap(f=>[...readFileSync(new URL(f,src),'utf8').matchAll(/['"`]\/api(\/[a-z0-9/-]*[a-z0-9])['"`]/g)].map(m=>m[1])))].sort();
const PUBLIC=new Set(['/health','/setup','/login','/logout','/register','/invite/redeem','/team/redeem','/anaf/callback','/mail-graph/callback','/anaf/link/open','/anaf/link/start','/integration-relay-key' /* public half of an encryption key */]);
test('rights matrix: anonymous, client, collaborator and a foreign cabinet',async t=>{
 const cab=await openCabinet();t.after(cab.close);const seed=await seedCabinet(cab),{owner,client,foreign,clients}=seed;
 assert.ok(PATHS.length>150,'route discovery still works: '+PATHS.length);
 const invited=await cab.post('/team/invite',{email:'colaborator@example.invalid',client_ids:[clients[1].id],confirm:true},owner,201);
 const staff=await cab.enter('/team/redeem',{code:new URL(invited.link).hash.split('=')[1],name:'Colaborator Exemplu',username:'colaborator',password:PASSWORD,password_confirmation:PASSWORD},'192.0.2.31');
 const secret=['DEMO CLIENT SRL','DEMO FIRMA 02','DEMO FIRMA 03','NOTA INTERNA','factura-demo','Cabinet Sintetic','contabil@example.invalid'];
 const scope='?client='+clients[0].id+'&client_id='+clients[0].id+'&firm='+clients[0].id+'&period='+seed.period+'&month='+seed.period+'&year=2026&document='+seed.invoice+'&id='+seed.invoice;
 // The limiter is not under test and would hide the authorization answer behind a 429.
 const clear=()=>cab.DB.prepare('DELETE FROM login_attempts').run();
 const ask=async(path,cookie,method)=>{const r=await cab.request(path+(method==='GET'?scope:''),{method,cookie,...(method==='POST'?{body:{client_id:clients[0].id,client:clients[0].id,id:seed.invoice,document_id:seed.invoice,period:seed.period,confirm:true}}:{})});return {status:r.status,body:await r.text()}};
 const problems=[],clientReads=[],clientWrites=[];
 for(const [i,path] of PATHS.entries()){
  if(PUBLIC.has(path))continue;if(i%8===0)await clear();
  for(const method of ['GET','POST']){
   const say=(who,x)=>problems.push(who+' '+method+' '+path+' → '+x);
   const anonymous=await ask(path,undefined,method);if(anonymous.status!==401)say('anonim',anonymous.status);
   const staffAnswer=await ask(path,staff,method);
   if(staffAnswer.status<300&&!/^\/(me|account\/sessions|mfa\/status|staff\/clients)$/.test(path))say('colaborator',staffAnswer.status);
   const own=await ask(path,client,method);
   if(own.status<300)(method==='GET'?clientReads:clientWrites).push(path);
   for(const word of ['DEMO FIRMA 02','DEMO FIRMA 03','NOTA INTERNA'])if(own.body.includes(word))say('client','conține '+word);
   const other=await ask(path,foreign,method);
   for(const word of secret)if(other.body.includes(word))say('alt cabinet','conține '+word);
   for(const x of [anonymous,staffAnswer,own,other])if(x.status>=500&&x.body.includes('HV-'))say('eroare internă',x.body.slice(0,80));
  }
 }
 t.diagnostic(PATHS.length+' adrese; client GET: '+clientReads.join(' ')+' | POST: '+clientWrites.join(' '));
 assert.deepEqual(problems,[]);
 assert.deepEqual({clientReads,clientWrites},{clientReads:['/account/sessions','/client/preference','/clients','/documents','/hub/deliverables','/hub/messages','/hub/unread','/integration-requests','/me','/mfa/status','/paperwork','/paperwork/documents','/tasks'],clientWrites:['/me','/paperwork/submit']});
 // Employee leaves: access ends at once, on every open device, and login stays closed.
 await clear();const member=(await cab.json('/team',{cookie:owner})).members.find(x=>x.username==='colaborator');
 const second=await cab.enter('/login',{username:'colaborator',password:PASSWORD},'192.0.2.32');
 await cab.post('/team/disable',{user_id:member.id,revision:member.revision,confirm:true},owner);
 for(const cookie of [staff,second])assert.equal((await cab.request('/staff/clients',{cookie})).status,401);
 assert.notEqual((await cab.request('/login',{method:'POST',body:{username:'colaborator',password:PASSWORD},ip:'192.0.2.33'})).status,200);
});
