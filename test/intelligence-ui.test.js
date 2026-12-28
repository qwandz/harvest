import assert from 'node:assert/strict';
import test from 'node:test';
import {bnrTickerHTML} from '../src/bnr-ticker.js';
import {grantCards} from '../src/intelligence-ui.js';
import {briefingHTML} from '../src/briefing-ui.js';
test('BNR ticker uses real publication date, cached status, fixed currencies and accessible pause',()=>{
 const quotes={day:'2026-12-24',status:'cached',rates:[{currency:'EUR',value:'5.0881'},{currency:'USD',value:'4.3000'},{currency:'GBP',value:'5.8000'}]};
 let html=bnrTickerHTML(quotes,true);assert.match(html,/Ultimul curs salvat · 24\.12\.2026/);assert.match(html,/aria-pressed="true"/);assert.match(html,/aria-hidden="true"/);assert.match(html,/5,0881/);assert.match(html,/EUR\/RON/);assert.doesNotMatch(html,/27\.12\.2026/);assert.match(bnrTickerHTML({...quotes,rates:quotes.rates.slice(0,2)}),/indisponibil/);
});
test('visible briefing dates and grant results escape text and do not imply eligibility',()=>{
 const items=[{id:'a',title:'<img onerror=x>',url:'javascript:alert(1)',publishedAt:'2026-12-09T22:00:00Z',sourceId:'a',sourceTitle:'ANAF',topic:'fiscal',relevant:true}];
 const html=briefingHTML({sources:[],items},new Set(),{now:new Date('2026-12-20T12:00:00Z')});assert.match(html,/10 dec\. 2026/);assert.match(html,/&lt;img/);assert.doesNotMatch(html,/href="javascript/);assert.match(html,/Necitit/);
 const grants=grantCards({status:'cached',items:[{id:'call',title:'<script>bad</script>',url:'https://ec.europa.eu/example',status:'open',deadlines:['2027-02-03T23:59:00.000Z'],deadlineUncertain:true}]});
 assert.match(grants,/Ultima listă salvată/);assert.match(grants,/ora României/);assert.match(grants,/Verifică toate termenele/);assert.match(grants,/nu confirmă eligibilitatea/);assert.doesNotMatch(grants,/<script>/);
});
