import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {newsFor} from '../src/assistant.js';import {stems} from '../src/law-library.js';import {LAWS,currentLaws,lawNotices,lawState} from '../src/law-watch.js';import {briefingHTML} from '../src/briefing-ui.js';
const log=readFileSync(new URL('../docs/LEGISLATIE.md',import.meta.url),'utf8');
test('every law shown to accountants has an official source and an entry in the watch log',()=>{
 const ids=new Set();for(const l of LAWS){assert.match(l.id,/^[a-z0-9-]+$/);assert(!ids.has(l.id));ids.add(l.id);for(const k of ['act','title','who','means'])assert(l[k]);for(const k of ['from','until'])assert.match(l[k],/^20\d\d-\d\d-\d\d$/);
  const u=new URL(l.url);assert.equal(u.protocol,'https:');assert.match(u.hostname,/(^|\.)(anaf\.ro|just\.ro|monitoruloficial\.ro|gov\.ro)$/);assert(log.includes(l.url),l.id+' lipsește din docs/LEGISLATIE.md')}
});
test('a law leaves the list after its last day and says when it applies',()=>{
 const laws=[{id:'a',from:'2027-01-01',until:'2027-03-31'}];assert.equal(currentLaws('2027-03-31',laws).length,1);assert.equal(currentLaws('2027-04-01',laws).length,0);
 assert.equal(lawState(laws[0],'2026-12-31'),'Din 01.01.2027');assert.equal(lawState(laws[0],'2027-01-01'),'În vigoare din 01.01.2027');
 const n=lawNotices('2026-12-31');assert.equal(n.length,5);assert(n.every(x=>x.public&&!x.url&&x.route==='fiscal-news'&&x.id.startsWith('law:')));
});
test('the news page shows the laws above the headlines, only under fiscal news, with text escaped',()=>{
 const data={items:[],sources:[],laws:[{...LAWS[0],title:'<b>x</b>'}]},now=new Date('2026-12-31T10:00:00Z');const h=briefingHTML(data,new Set(),{now});
 assert(h.includes('Legi noi, verificate')&&h.includes('&lt;b&gt;x')&&h.includes('OUG_54_2026.pdf'));assert(!briefingHTML(data,new Set(),{now,tab:'funding'}).includes('Legi noi, verificate'));assert(!briefingHTML({...data,laws:undefined},new Set(),{now}).includes('Legi noi'));
});
test('Harvest AI offers a notice only when its title answers the question',()=>{
 const ids=q=>newsFor(LAWS,stems(q)).map(l=>l.id);
 assert.deepEqual(ids('Ce impozit plătește o microîntreprindere?'),[]);assert.deepEqual(ids('Cum primesc bonificația de 3%?'),['oug8-2026-bonificatie']);assert.deepEqual(ids('Mai este taxare inversă?'),['oug52-2026-taxare']);assert.deepEqual(ids('Salariul minim din 2027?'),['oug54-2026-salariu']);
});
