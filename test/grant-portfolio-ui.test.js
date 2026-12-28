import test from 'node:test';import assert from 'node:assert/strict';
import {grantPortfolioGroups,grantPortfolioHTML} from '../src/grant-portfolio-ui.js';
const row=(id,status,deadline)=>({review_id:id,client_id:'firm',client_name:'Firmă <x>',title:'<script>Call</script>',assessment:{status,reasons:['Manual evidence']},deadline_utc:deadline});
test('portfolio recommendation grouping has exact counts, nearest deadlines, private drill and bounded pages',()=>{
 const rows=[row('b','recommend_prepare','2027-03-02T00:00:00Z'),row('a','recommend_prepare','2027-02-01T00:00:00Z'),row('c','review',null),row('d','not_met',null),row('e','not_active','2026-01-01T00:00:00Z')];
 const g=grantPortfolioGroups(rows);assert.deepEqual(g.ready.map(x=>x.review_id),['a','b']);assert.equal(g.review.length,1);assert.equal(g.inactive.length,2);
 const html=grantPortfolioHTML({today:'2026-12-28',rows});assert.match(html,/Pregătire recomandată/);assert.match(html,/nu confirmă eligibilitatea oficială/);assert.doesNotMatch(html,/<script>/);assert.match(html,/data-review="a"/);assert(!html.includes('data-review="d"'));
 assert.match(grantPortfolioHTML({today:'2026-12-28',rows},'inactive'),/data-review="d"/);
 const many=Array.from({length:25},(_,i)=>row(String(i),'review',null));assert.equal((grantPortfolioHTML({today:'2026-12-28',rows:many},'review',1).match(/data-grant-digest="open"/g)||[]).length,10);
 assert.match(grantPortfolioHTML({rows:[row('x','unrecognized',null)]}),/nu afișăm totaluri parțiale/);
});
