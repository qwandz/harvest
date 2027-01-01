import test from 'node:test';import assert from 'node:assert/strict';
import {openCabinet,seedCabinet} from './support/cabinet.js';import {readCall,plainText,refreshEuCalls,openEuCalls} from '../src/eu-calls.js';
const rec=(id,name,body,closes='2099-03-01',more={})=>({metadata:{callccm2Id:[String(id)],language:['en'],caName:[name],projectAcronym:['P'+id],description:['<p>'+body+'</p>'],deadlineDate:[closes+'T17:00:00.000+0000'],...more}});
const SME='SMEs and start-ups can apply for up to €20,000.';
test('portal text becomes plain text',()=>{assert.equal(plainText('<p>A&nbsp;&amp; B</p><script>x</script> &euro;5 &#39;ok&#39;'),"A & B €5 'ok'")});
test('only open calls that speak of firms are kept',()=>{
 const t='2027-01-01';assert.deepEqual(readCall(rec(1,'Good',SME),t),{id:'1',title:'Good',project:'P1',body:SME,closes:'2099-03-01'});
 for(const r of [rec(2,'Old',SME,'2026-12-31'),rec(3,'Scholarship for SMEs',SME),rec(4,'Research',"Universities only."),rec(5,'Grants',SME+' Applicants must be registered in Estonia.'),rec('x','Bad id',SME),rec(6,'FR',SME,'2099-01-01',{language:['fr']}),{},null])assert.equal(readCall(r,t),null);
 assert.equal(readCall(rec(8,'People',SME+' Contact person: Ana Exemplu (Universitatea X), ana@exemplu.invalid, +40 700 000 000. Write to Dr. Ion Exemplu or help@exemplu.invalid'),t).body,SME+' Write to or');
 assert(readCall(rec(7,'Many',SME+' SMEs established in Slovenia, Croatia, Romania.'),t));
});
test('the daily pull adds, updates and removes; a broken portal removes nothing',{timeout:60000},async()=>{
 let answer='Ce finanțează: proiecte\nCât: 20,000 euro',asked=0;const c=await openCabinet({env:{AI:{run:async()=>{asked++;return {choices:[{message:{content:answer}}],usage:{prompt_tokens:9,completion_tokens:9}}}}}});try{
  const h={now:()=>Math.floor(Date.now()/1000)+tick,sql:(e,q,...a)=>e.DB.prepare(q).bind(...a),all:async(e,q,...a)=>(await e.DB.prepare(q).bind(...a).all()).results};let tick=0,list=[rec(1,'One',SME),rec(2,'Two',SME)],total=null,sent=[];
  const fetcher=async(u,o)=>{sent.push([u,o.method,await o.body.get('query').text()]);const n=+new URL(u).searchParams.get('pageNumber');return Response.json({totalResults:total??list.length,results:n===1?list:[]})};
  assert.deepEqual(await refreshEuCalls(c.env,h,fetcher),{total:1,failed:0});assert.equal(sent[0][1],'POST');assert.match(sent[0][2],/31094502/);assert.doesNotMatch(JSON.stringify(sent),/client|cui/i);
  assert.deepEqual((await openEuCalls(c.env,h,['2'])).map(x=>x.id),['1']);
  const s=await seedCabinet(c),{post,json}=c;let d=await json('/funding',{cookie:s.owner});const eu=d.catalogue.filter(x=>x.id.startsWith('eu:'));assert.deepEqual(eu.map(x=>x.name),['One','Two']);assert.match(eu[0].url,/^https:\/\/ec\.europa\.eu\//);
  assert.match((await post('/funding/explain',{call:'1'},s.owner)).text,/^Ce finanțează/);await post('/funding/explain',{call:'1'},s.owner);assert.equal(asked,1,'the explanation is kept');
  answer='Cât: 90.000 euro';await post('/funding/explain',{call:'2'},s.owner,503);await post('/funding/explain',{call:'77'},s.owner,404);await post('/funding/explain',{call:'1'},s.client,403);
  // A firm that cannot take part sees no European leads.
  const firm=s.clients[0].id;d=await json('/funding?client='+firm,{cookie:s.owner});assert.equal(d.calls.length,2);d=await post('/funding/facts',{client:firm,facts:{project:'no'},revision:d.revision},s.owner);assert.equal(d.calls.length,0);
  tick=10;assert.equal((await refreshEuCalls(c.env,h,async()=>new Response('',{status:503}))).failed,1);assert.equal((await openEuCalls(c.env,h)).length,2);
  total=120;list=[rec(1,'One changed',SME)];tick=20;assert.deepEqual(await refreshEuCalls(c.env,h,async(u,o)=>{if(u.endsWith('=2'))throw Error('cut');return fetcher(u,o)}),{total:3,failed:1});assert.equal((await openEuCalls(c.env,h)).length,2,'a missing page removes nothing');assert.equal((await openEuCalls(c.env,h))[0].explained,null,'changed text is explained again');
  total=null;tick=30;await refreshEuCalls(c.env,h,fetcher);assert.deepEqual((await openEuCalls(c.env,h)).map(x=>x.title),['One changed']);
 }finally{await c.close()}
});
