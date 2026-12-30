import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
registerHooks({load:(url,ctx,next)=>url.endsWith('.css')?{format:'module',source:'',shortCircuit:true}:next(url,ctx)});
const {mergeNotifications}=await import('../src/notifications-ui.js');
const {clientRows,teachGroups,workMonth}=await import('../src/month-flow-ui.js');
const now=new Date('2026-12-30T10:00:00Z');
test('urgent cabinet work comes first and only dated open Romanian calls are announced',()=>{
 const work=[{id:'a',group:'clients',urgent:false,title:'A'},{id:'b',group:'work',urgent:true,title:'B'}];
 const call=(id,status,deadline,sourceId='ro_x')=>({id,status,sourceId,title:id,url:'https://x.ro/',deadlines:deadline?[deadline]:[]});
 const calls=[call('later','open','2027-02-01T10:00:00Z'),call('soon','open','2027-01-02T10:00:00Z'),call('unknown','unknown','2027-01-02T10:00:00Z'),call('past','open','2026-12-01T10:00:00Z'),call('undated','open',null),call('eu','open','2027-01-02T10:00:00Z','eu')];
 const r=mergeNotifications({work,calls,now});
 assert.deepEqual(r.map(x=>x.title),['B','A','soon','later']);assert.match(r[2].text,/Mai sunt 3 zile/);
 const seen=mergeNotifications({work,calls,now,read:new Set([r[2].id,'b'])});
 assert.equal(seen.find(x=>x.title==='soon').unread,false);assert.equal(seen.find(x=>x.id==='b').unread,true,'work is not dismissed by reading');
});
test('every client stays in the list, those needing something first; supplier decisions group across firms',()=>{
 const clients=[{id:'1',name:'Zeta'},{id:'2',name:'Alfa'},{id:'3',name:'Beta'}],i=(client_id,state,o={})=>({client_id,firm:client_id,state,seller:'9',own:false,partner:'Furnizor',...o});
 const items=[i('1','teach'),i('3','teach'),i('3','clean'),i('3','teach',{own:true,seller:'3'})];
 assert.deepEqual(clientRows(clients,items,[{client:'2',text:'1 mesaj nou'}]).map(x=>x.name),['Alfa','Beta','Zeta']);
 const g=teachGroups(items);assert.equal(g.length,2);assert.equal(g[0].firms.size,2);
 assert.equal(workMonth('2026-12-30'),'2026-12');assert.equal(workMonth('2027-01-10'),'2026-12');
});
