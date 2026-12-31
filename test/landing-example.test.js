import test from 'node:test';
import assert from 'node:assert/strict';
import {COMPATIBILITY,exampleHTML,compatibilityHTML} from '../src/landing-example.js';
import {SERVICE_CATALOG} from '../src/connection-service-catalog.js';
import {landingHTML} from '../src/landing.js';
test('public compatibility says exactly what the connection catalogue of the app says',()=>{
 for(const [id,name,mode] of COMPATIBILITY){const s=SERVICE_CATALOG.find(x=>x.id===id);assert(s,id);assert.equal(mode,s.mode,name)}
 for(const [id,,mode,,stage] of COMPATIBILITY)assert.equal(mode==='Fișiere / portal',stage==='Fără conexiune directă',id);
 assert.match(compatibilityHTML(),/nu depune declarații, nu emite facturi, nu face plăți/);
});
test('the example month is marked as invented and the home page shows it before the modules',()=>{
 assert.match(exampleHTML(()=>''),/DATE FICTIVE/);const home=landingHTML(()=>'',false);
 assert(home.indexOf('id="exemplu"')<home.indexOf('id="compatibilitate"')&&home.indexOf('id="compatibilitate"')<home.indexOf('market-module-grid'));
 assert(!home.includes('Fără generare, semnare'));
});
test('a client reads what was asked before opening the request',async()=>{
 const {clientRequestNames}=await import('../src/client-portal-flow.js'),r=(title,state)=>({title,state});
 assert.equal(clientRequestNames([r('Bonuri','waiting'),r('Extras','verified'),r('Z','correction')]),'Bonuri, Z');
 assert.equal(clientRequestNames([1,2,3,4].map(n=>r('A'+n,'waiting'))),'A1, A2 și încă 2');assert.equal(clientRequestNames(null),'');
});
