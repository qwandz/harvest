import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({load:(url,ctx,next)=>url.endsWith('.css')?{format:'module',source:'',shortCircuit:true}:next(url,ctx)});
const {menuCounts}=await import('../src/notifications-ui.js');
const {trailOf}=await import('../src/notifications.js');
const {boardHTML,boardTitle}=await import('../src/today-board-ui.js');
test('each waiting item leads from the menu to one firm and one button',()=>{
 const trail=trailOf({due:[{kind:'filing',client_id:'a',name:'A',n:2,urgent:1,month:'2026-11'},{kind:'task',client_id:'b',name:'B',n:1,urgent:0}],clients:[{id:'a',name:'A',messages:0,documents:3},{id:'c',name:'C',messages:1,documents:0}],failed:[{}],auto:{state:'reauthorize'}});
 assert.deepEqual(trail.map(t=>[t.route,t.act,t.client,t.n,t.urgent].join('|')),['declaration-queue|client-declarations|a|2|true','home||b|1|false','documents|client-docs|a|3|false','hub|client-hub|c|1|false','connections|||2|true']);
 assert.equal(trail[0].month,'2026-11');
 const m=menuCounts(trail,{'fiscal-news':4,'grant-finder':0});
 assert.deepEqual([...m].map(([r,o])=>r+' '+o.n+(o.urgent?'!':'')).sort(),['clients 2!','connections 2!','declaration-queue 2!','documents 3','fiscal-news 4','home 1','hub 1']);
 assert.equal(menuCounts([]).size,0);
});
test('the work list names only groups with work and stays silent when there is none',()=>{
 const counts={all:2,correction:0,late:1,today:0,waiting:0,review:0,undated:1},r={today:'2026-12-31',filter:'all',page:0,size:20,counts,rows:[]};
 assert.equal(boardTitle(r),'Lucrări · 31.12.2026 · 1 restantă');const html=boardHTML(r);
 assert.deepEqual([...html.matchAll(/data-group="(\w+)"/g)].map(m=>m[1]),['all','late','undated']);assert.doesNotMatch(html,/Pagina/);
 const none=boardHTML({...r,counts:Object.fromEntries(Object.keys(counts).map(k=>[k,0]))});assert.match(none,/la zi/);assert.doesNotMatch(none,/<button/);
});
