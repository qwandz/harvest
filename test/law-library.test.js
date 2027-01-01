import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {openCabinet} from './support/cabinet.js';import {loadLaws,searchLaw,stems} from '../src/law-library.js';import {passages} from '../scripts/law-index.mjs';
const dir=new URL('../public/legislatie/',import.meta.url),ASSETS={fetch:async r=>{try{return new Response(readFileSync(new URL(new URL(r.url).pathname.split('/').pop(),dir)))}catch{return new Response('',{status:404})}}};
test('the parser separates the code from its norms and splits long articles',()=>{
 const p=s=>'<p>'+s+'</p>',out=passages(['ART. 1 - Cuprins','TITLUL I - Test','ART. 1 - Cuprins','(1) Text '+'x '.repeat(900),'ART. 2<sup>1</sup> - Nou','a) *** A B R O G A T ***','b) rămâne','NORME METODOLOGICE','TITLUL I - Test','SECȚIUNEA 1 - Aplicare','1. (1) În aplicarea art. 1','3. enumerare','2. Punctul doi'].map(p).join(''));
 assert.deepEqual(out.map(x=>[x.article,x.ord]),[['1',0],['1',1],['2^1',0],['pct. 1',0],['pct. 2',0]]);assert.equal(out[2].body,'b) rămâne');assert.match(out[3].body,/3\. enumerare/);assert.equal(out[3].title,'Aplicare');
});
test('editions load in bounded parts and everyday questions reach the right article',async t=>{
 const cab=await openCabinet({env:{ASSETS}});t.after(()=>cab.close());const env=cab.env;
 const h={all:async(e,q,...a)=>(await e.DB.prepare(q).bind(...a).all()).results,sql:(e,q,...a)=>e.DB.prepare(q).bind(...a)};
 assert.equal(await loadLaws(env,h,{max:3}),3);assert.deepEqual(await searchLaw(env,h,'cota tva'),[]);
 while(await loadLaws(env,h,{max:12}));
 const n=JSON.parse(readFileSync(new URL('index.json',dir))).docs;
 assert.deepEqual((await h.all(env,'SELECT doc,active_version FROM law_editions ORDER BY doc')).map(x=>x.active_version),n.map(d=>d.version));
 assert.equal((await h.all(env,'SELECT count(*) n FROM law_passages'))[0].n,n.reduce((s,d)=>s+d.passages,0));
 const bad=[];
 for(const [q,article,text] of [
  ['Care este cota de TVA?','291',/21%/],['Ce plafon e pentru scutirea de TVA?','310',/395\.000/],['cat impozit platesc pe dividende','97',/16%/],['Ce impozit plătește o microîntreprindere?','51',/1%/],['plafon micro','47',/100\.000 euro/],
  ['Pot deduce TVA la mașina firmei?','298',/50%/],['când trebuie emisă factura','319',/15/],['Cum se calculează dobânda de întârziere la ANAF?','174',/0,02%/],['ce penalități de întârziere sunt','176',/0,01%/],['art. 331 taxare inversă','331',/taxare inversă/i],
  ['Cine depune declarația recapitulativă D390?','325',/recapitulativ/i],['TVA la încasare','282',/încas/i],['Cât este impozitul pe profit?','17',/16%/],['Până când depun decontul de TVA?','323',/25/],['Ce se întâmplă dacă firma e declarată inactivă?','92',/inactiv/i],['Cotele TVA','291',/^\(1\) Cota standard/],['protocol deductibil','25',/protocol/i]
 ]){const r=await searchLaw(env,h,q);if(!r.some(p=>p.article===article&&text.test(p.body)))bad.push([q,article,r.map(p=>p.doc.slice(4,7)+' '+p.article+'/'+p.ord)])}
 assert.deepEqual(bad,[]);
 for(const q of ['Care este cota standard de TVA?','Care este cota normală de TVA?'])assert.match((await searchLaw(env,h,q))[0].body,/21%/,q);
 assert.deepEqual(await searchLaw(env,h,'salut, ce mai faci?'),[]);
});
test('stems join the forms of a word',()=>{assert.deepEqual(stems('facturile factura facturilor'),['factur'])});
