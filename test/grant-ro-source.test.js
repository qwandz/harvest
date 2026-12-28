import test from 'node:test';
import assert from 'node:assert/strict';
import {RO_GRANT_SOURCES,RO_GRANT_LIMITS,parseRegioNordVestHtml,parseAfirNationalHtml,fetchRomanianGrantSource} from '../src/grant-ro-source.js';
const checkedAt='2026-12-28T16:00:00.000Z';
const opts={checkedAt};
const card=(title,slug,code,date='31 mai 2027, ora 10:00')=>'<article><h3><a href="/'+slug+'/">'+title+'</a></h3><p>Prioritatea 1 / '+code+'</p><p>Cine poate aplica: IMM-uri cu condiții speciale Buget: 327.859.581,15 lei</p><span>Deschis</span><span>Depunere până la '+date+'</span></article>';
const page=(cards,tail='',count=cards.length)=>'<html><h2>Apeluri deschise ('+count+')</h2><p>Niciun apel nu este deschis acum.</p>'+cards.join('')+'<h2>Apeluri închise (55)</h2>'+tail+'</html>';
const a=card('Synthetic open SME call','apel-synthetic','PRNV/2024/132.A.2/1');
test('extracts only bounded open cards and honestly marks stale legacy cutoff',()=>{
 const p=parseRegioNordVestHtml(page([a],'<h4>PRNV/2024/132.A.2/1</h4><p>Deschis până în 31.12.2026, ora 10:00</p>'),opts);
 assert.equal(p.state,'ok');assert.equal(p.official_submission_verified,false);assert.equal(p.items.length,1);
 const r=p.items[0];assert.equal(r.id,'PRNV/2024/132.A.2/1');assert.equal(r.deadlines[0],'2027-05-31T07:00:00.000Z');assert.equal(r.deadlineUncertain,true);assert.equal(r.status,'unknown');
 assert.equal(r.amount,'Buget apel: 327.859.581,15 lei');assert.equal(r.url,'https://regionordvest.ro/apel-synthetic/');
 assert.equal(r.applicants,'IMM-uri cu condiții speciale');
 const winter=parseRegioNordVestHtml(page([card('Another call','apel-another','PRNV/2026/114/1','18 ianuarie 2027, ora 10:00')]),opts);
 assert.equal(winter.items[0].deadlines[0],'2027-01-18T08:00:00.000Z');assert.equal(winter.items[0].deadlineUncertain,false);
 assert.equal(parseRegioNordVestHtml(page([a]),{checkedAt:'2027-06-01T00:00:00Z'}).items[0].status,'unknown');
 assert.equal(parseRegioNordVestHtml(page([]),opts).items.length,0);
});
test('schema drift, duplicate calls, invalid dates, arbitrary URL or footer-only data fail closed',()=>{
 for(const html of [page([a],'',2),page([a,a]),page([a.replace('31 mai','31 februarie')]),page([a.replace('/apel-synthetic/','https://evil.example.invalid/apel-x/')]),page([a.replace('Deschis</span>','Închis</span>')]),'<p>CAPTCHA</p>',page([]).replace('Niciun apel nu este deschis acum.','')]){
  assert.throws(()=>parseRegioNordVestHtml(html,opts),/indisponibilă/);
 }
 const blank=page([],'<h3><a href="/apel-closed/">Closed old</a></h3>');
 assert.equal(parseRegioNordVestHtml(blank,opts).items.length,0);
});
test('national AFIR empty status requires exact explicit source marker, not an empty page or arbitrary HTML',()=>{
 const empty='<h2>Fonduri alocate sesiunilor active</h2><p>Momentan nu există nici o sesiune de depunere deschisă.</p>';
 const r=parseAfirNationalHtml(empty,opts);assert.equal(r.items.length,0);assert.equal(r.state,'ok');assert.ok(r.note.includes('GAL'));
 for(const html of ['<p>Empty</p>','<h2>Fonduri alocate sesiunilor active</h2><script>Momentan nu există nici o sesiune de depunere deschisă.</script>','<h2>Fonduri alocate sesiunilor active</h2><table><tr><td>Unknown session</td></tr></table>'])assert.throws(()=>parseAfirNationalHtml(html,opts),/indisponibilă/);
});
test('fetch restricted to exact official source descriptor; failures are unavailable, not successful empty data',async()=>{
 const now=()=>new Date(checkedAt);let calls=0;
 const fetchImpl=async(url,init)=>{calls++;assert.equal(url,RO_GRANT_SOURCES[0].url);assert.equal(init.method,'GET');assert.equal(init.redirect,'error');assert.equal(init.credentials,'omit');assert.deepEqual(init.headers,{Accept:'text/html'});return new Response(page([a]),{headers:{'Content-Type':'text/html; charset=utf-8'}})};
 assert.equal((await fetchRomanianGrantSource(RO_GRANT_SOURCES[0].id,{fetchImpl,now})).items.length,1);
 await assert.rejects(()=>fetchRomanianGrantSource('https://evil.example.invalid/',{fetchImpl,now}));assert.equal(calls,1);
 for(const fake of [()=>new Response('blocked',{status:403}),()=>new Response('{}',{headers:{'Content-Type':'application/json'}}),()=>new Response('x',{headers:{'Content-Type':'text/html','Content-Length':String(RO_GRANT_LIMITS.bytes+1)}}),()=>new Response('<h2>Challenge</h2>',{headers:{'Content-Type':'text/html'}}),()=>{throw Error('private token')}]) {
  const r=await fetchRomanianGrantSource(RO_GRANT_SOURCES[1].id,{fetchImpl:fake,now});
  assert.equal(r.state,'unavailable');assert.equal(r.completeness,'unknown');assert.deepEqual(r.items,[]);assert.ok(!JSON.stringify(r).includes('private token'));
 }
});
