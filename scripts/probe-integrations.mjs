// Diagnostic de transport fără credențiale și fără date contabile.
// Nu trimite facturi, nu cere documente private, nu afișează corpuri de răspuns.
import {ANAF_AUTH,ANAF_TOKEN,ANAF_HELLO,ANAF_BASE,SAGA_BALANCE} from '../src/integrations.js';
import {ANAF_REGISTRY} from '../src/anaf-registry.js';
import {SAGA_IMPORT} from '../src/saga.js';
import {accountingDay} from '../src/workflow.js';
const targets=[
 ['Registru public ANAF',ANAF_REGISTRY,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json','User-Agent':'Harvest Conta integration diagnostics'},body:JSON.stringify([{cui:12,data:accountingDay()}])}],
 ['ANAF authorize',ANAF_AUTH,{}],
 ['ANAF token (GET, fără credențiale)',ANAF_TOKEN,{}],
 ['ANAF TestOauth',ANAF_HELLO+'?name=Harvest',{}],
 ['ANAF listaMesajeFactura (fără CUI)',ANAF_BASE+'listaMesajeFactura',{}],
 ['ANAF descarcare (fără ID)',ANAF_BASE+'descarcare',{}],
 ['SAGA citire sold (fără CUI)',SAGA_BALANCE,{}],
 ['SAGA Import (OPTIONS, fără încărcare)',SAGA_IMPORT,{method:'OPTIONS'}],
];
await Promise.all(targets.map(async([name,url,options])=>{
 try{const r=await fetch(url,{...options,redirect:'manual',signal:AbortSignal.timeout(12000)});let note='';
  if(url===ANAF_REGISTRY){try{const d=await r.json();note=Array.isArray(d.found)&&Array.isArray(d.notFound)?' · structură registru validă':' · structură neconfirmată';}catch{note=' · structură neconfirmată';}}
  else await r.body?.cancel().catch(()=>{});
  console.log(name+': HTTP '+r.status+note+' (transport, nu autorizare)');
 }catch(e){console.log(name+': fără răspuns confirmat ('+e.name+')');}
}));
const own=process.argv[2];
if(own){
 const origin=new URL(own).origin;
 for(const path of ['/api/health','/api/setup','/api/anaf/status','/api/saga/status','/api/integrations/status','/api/tasks?active=1','/api/clients','/api/documents']){
  try{const r=await fetch(origin+path,{redirect:'manual',signal:AbortSignal.timeout(10000)});console.log('Harvest '+path+': HTTP '+r.status);await r.body?.cancel().catch(()=>{});}catch(e){console.log('Harvest '+path+': fără răspuns confirmat ('+e.name+')');}
 }
}
