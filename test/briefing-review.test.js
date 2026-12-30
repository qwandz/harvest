import test from 'node:test';
import assert from 'node:assert/strict';
import {groupHeadlines,reviewLabel,matchesFocus,freshness} from '../src/briefing-review.js';
import {briefingHTML} from '../src/briefing-ui.js';
import {bnrTickerContent} from '../src/bnr-ticker.js';
test('group matching legal headlines, retain all links and isolate amendments and proposals',()=>{
 const now=new Date('2026-12-30T12:00:00Z');
 const base={title:'Legea nr. 123/2026 privind testarea sintetică TVA',publishedAt:now.toISOString(),topic:'fiscal',relevant:true};
 const items=['a','b','c'].map(id=>({...base,id,url:'https://example.org/'+id,sourceTitle:'Sursa '+id}));
 const changed={...base,id:'d',title:base.title+' modificată'};
 const proposal={...base,id:'e',type:'proposal'};
 assert.equal(groupHeadlines([...items,changed,proposal]).length,3);
 assert.match(reviewLabel(proposal),/Proiect/);
 const html=briefingHTML({items,sources:[]},new Set(['a']),{now,focusKey:'tva'});
 assert.equal(html.match(/data-brief-id=/g).length,1);
 for(const item of items)assert.ok(html.includes(item.url));
 assert.match(html,/Marchează citită/);
 assert.doesNotMatch(briefingHTML({items,sources:[]},new Set(),{now,focusKey:'taxi'}),/data-brief-id/);
 assert.equal(freshness({successAt:'2026-12-28T11:00:00Z'},now),'RSS · ultima preluare acum 2 zile');
 for(const [key,title] of Object.entries({pfa:'Persoană fizică autorizată',taxi:'taximetrie',tva:'TVA',pay:'salarii',invoice:'RO e-Factura',saft:'D406'}))assert.ok(matchesFocus({title},key));
});
test('weekend shows both requested and last publication dates, rejects future rates and wrong units',()=>{
 const q={day:'2026-12-18',status:'ok',rates:['EUR','USD','GBP'].map(currency=>({currency,value:'4.1234'}))};
 const render=()=>bnrTickerContent(q,false,'2026-12-20');
 assert.match(render(),/Ultimul curs publicat · 18.12.2026.*Cerut · 20.12.2026.*1 EUR/);
 q.day='2026-12-21';assert.match(render(),/indisponibil/);
 q.day='2026-12-18';q.rates[0].multiplier=100;assert.match(render(),/indisponibil/);
});
