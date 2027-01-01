import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import {COMPATIBILITY,TOUR,tourHTML,compatibilityHTML} from '../src/landing-tour.js';
import {SERVICE_CATALOG} from '../src/connection-service-catalog.js';
import {landingHTML,signupHTML,PUBLIC_ROUTES} from '../src/landing.js';
test('public compatibility says exactly what the connection catalogue of the app says',()=>{
 for(const [id,name,mode] of COMPATIBILITY){const s=SERVICE_CATALOG.find(x=>x.id===id);assert(s,id);assert.equal(mode,s.mode,name)}
 for(const [id,,mode,,stage] of COMPATIBILITY)assert.equal(mode==='Fișiere / portal',stage==='Fără conexiune directă',id);
 assert.match(compatibilityHTML(),/nu depune declarații, nu emite facturi, nu face plăți/);
});
test('the month is shown with screens of the app, before the modules',()=>{
 const home=landingHTML(()=>'',false);assert.equal((tourHTML().match(/<img /g)||[]).length,TOUR.length);
 for(const [id] of TOUR)assert(existsSync(new URL('../public/ecrane/'+id+'.webp',import.meta.url)),id);
 assert(home.indexOf('data-tour')<home.indexOf('id="compatibilitate"')&&home.indexOf('id="compatibilitate"')<home.indexOf('market-module-grid'));
 assert(!home.includes('Fără generare, semnare'));
});
test('public pages never speak of demos, tests, pilots or invented data',()=>{
 const pages=PUBLIC_ROUTES.map(r=>[r,landingHTML(()=>'',false,r)]).concat([['#inscriere',signupHTML(()=>'')]]);
 for(const [route,html] of pages){const text=html.replace(/<[^>]+>/g,' ');assert.doesNotMatch(text,/\b(demo\w*|test(e|ul|are|ează)?|pilot\w*|fictiv\w*|simulare\w*)(?![\wăâîșț])/i,route)}
 // What a visitor must still know before putting real papers in.
 assert.match(signupHTML(()=>''),/anonimizate/);
});
test('a client reads what was asked before opening the request',async()=>{
 const {clientRequestNames}=await import('../src/client-portal-flow.js'),r=(title,state)=>({title,state});
 assert.equal(clientRequestNames([r('Bonuri','waiting'),r('Extras','verified'),r('Z','correction')]),'Bonuri, Z');
 assert.equal(clientRequestNames([1,2,3,4].map(n=>r('A'+n,'waiting'))),'A1, A2 și încă 2');assert.equal(clientRequestNames(null),'');
});
