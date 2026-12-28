import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync,readdirSync} from 'node:fs';
import worker from '../src/worker.js';
import {commercialMinor,commercialTotal,simulatePlanPrice,projectCommercialPlan} from '../src/commercial-plans-work.js';
import {commercialPlansHTML} from '../src/commercial-plans-work-ui.js';
const price={id:'price',mode:'prices',unit:'buc',unit_price_minor:101,currency:'RON',valid_from:'2020-01-01',valid_until:'2099-12-31',discount_kind:'bps',discount_value:5000};
test('exact half-up total and discounts, bounds and dates',()=>{
 assert.equal(commercialMinor('8,99'),899);
 assert.equal(commercialTotal(1500,101),152);
 assert.throws(()=>commercialTotal(999999999,9999999999));
 let r=simulatePlanPrice(price,'1,500','2020-01-01');assert.equal(r.gross_minor,152);assert.equal(r.discount_minor,76);assert.equal(r.net_minor,76);
 r=simulatePlanPrice({...price,unit_price_minor:1},'1','2099-12-31');assert.equal(r.discount_minor,1);
 r=simulatePlanPrice({...price,discount_kind:'fixed',discount_value:100},'2','2020-01-01');assert.equal(r.net_minor,102);
 assert.throws(()=>simulatePlanPrice({...price,discount_kind:'fixed',discount_value:200},'1','2020-01-01'));
 assert.throws(()=>simulatePlanPrice(price,'1','2019-12-31'));
 assert.throws(()=>simulatePlanPrice({...price,archived:true},'1','2020-01-01'));
});
test('remaining quantity and reversal are exact',()=>{
 const p={id:'p',mode:'orders',quantity_milli:10000,unit_price_minor:235};
 const events=[{id:'a',kind:'fulfill',quantity_milli:1500},{id:'b',kind:'fulfill',quantity_milli:2500},{id:'r',kind:'reverse',reversal_of:'a'}];
 const result=projectCommercialPlan(p,events);
 assert.equal(result.remaining_milli,7500);assert.equal(result.fulfilled_milli,2500);assert.equal(result.total_minor,2350);assert.equal(result.revision,'r');
});
test('Romanian price screen escapes client values and labels fixed discount',()=>{
 const data={today:'2026-01-01',products:[{id:'p',name:'<script>',sku:'X',unit:'buc'}],estimates:[],limits:{plans:100,events:100},plans:[{...price,product_name:'<script>',sku:'X',partner:'Fictiv',reference:'P1',discount_kind:'fixed',discount_value:100}]};
 const html=commercialPlansHTML([{id:'c',name:'<x>'}],{mode:'prices',client:'c',data,editor:{type:'create'}});
 assert.match(html,/Prețuri speciale și simulări/);assert.match(html,/1,00 RON reducere fixă din total/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);assert.match(html,/name="confirm" required/);
});
function adapter(db){return {prepare(sql){return {bind(...args){return {first:async()=>db.prepare(sql).get(...args)??null,all:async()=>({results:db.prepare(sql).all(...args)}),run:async()=>db.prepare(sql).run(...args)}}}},async batch(stmts){db.exec('BEGIN');try{for(const s of stmts)await s.run();db.exec('COMMIT')}catch(e){db.exec('ROLLBACK');throw e}}};}
test('native commercial work route, customer partial correction, price overlap and scope',async()=>{
 const db=new DatabaseSync(':memory:');for(const n of readdirSync(new URL('../migrations/',import.meta.url)).sort())db.exec(readFileSync(new URL('../migrations/'+n,import.meta.url),'utf8'));
 const origin='https://example.invalid',env={DB:adapter(db)};
 try{
 for(const w of ['w','other'])db.prepare('INSERT INTO workspaces(id,name) VALUES(?,?)').run(w,w);
 for(const [id,w] of [['c','w'],['foreign','other']])db.prepare('INSERT INTO clients(id,workspace_id,name,cui) VALUES(?,?,?,?)').run(id,w,'Synthetic','12345678');
 for(const [id,w,client,role,char] of [['owner','w',null,'accountant','a'],['client','w','c','client','b'],['foreign','other',null,'accountant','d']]){
  db.prepare('INSERT INTO users(id,workspace_id,client_id,email,name,username,role,password_hash) VALUES(?,?,?,?,?,?,?,?)').run(id,w,client,id+'@example.invalid',id,id+'-test',role,'unused');
  const hash=Buffer.from(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(char.repeat(64)))).toString('hex');db.prepare('INSERT INTO sessions(hash,user_id,expires) VALUES(?,?,?)').run(hash,id,Math.floor(Date.now()/1000)+3600);
 }
 const call=async(path,method='GET',data=null,status=200,who='a')=>{const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers:{Origin:origin,Cookie:'harvest_session='+who.repeat(64),'Content-Type':'application/json'},body:data?JSON.stringify(data):undefined}),env);assert.equal(r.status,status,path+' '+(r.status===status?'':await r.clone().text()));return r.json()};
 const product_id=(await call('/stock-work/product','POST',{client:'c',name:'Synthetic article',sku:'X1',unit:'buc',minimum:'0',confirm:true},201)).id;
 const path='/commercial-plans-work',common={client:'c',product_id,partner:'Synthetic buyer',reference:'ORDER-1',currency:'RON',unit_price:'2,35',confirm:true,action:'create'};
 const o=await call(path,'POST',{...common,mode:'orders',quantity:'10',due_on:'2020-01-01'},201);
 const orderAction={client:'c',mode:'orders',plan:o.id,revision:o.id,action:'fulfill',quantity:'4.500',reference:'Observed',observed_on:'2020-01-01',confirm:true};
 const f=await call(path,'POST',orderAction,201);
 await call(path,'POST',orderAction,409);
 await call(path,'POST',{...orderAction,revision:f.id,quantity:'6'},400);
 const st=await call(path+'?client=c&mode=orders&plan='+o.id);assert.equal(st.detail.plan.remaining_milli,5500);
 await call(path,'POST',{client:'c',mode:'orders',plan:o.id,revision:f.id,action:'reverse',entry_id:f.id,reason:'Demo correction',confirm:true},201);
 assert.equal((await call(path+'?client=c&mode=orders&plan='+o.id)).detail.plan.remaining_milli,10000);
 const p=await call(path,'POST',{...common,mode:'prices',valid_from:'2020-01-01',valid_until:'2099-12-31',discount_kind:'bps',discount_value:'1000'},201);
 await call(path,'POST',{...common,mode:'prices',valid_from:'2021-01-01',valid_until:'2022-01-01',discount_kind:'none',discount_value:''},409);
 const sim=await call(path,'POST',{client:'c',mode:'prices',plan:p.id,revision:p.id,action:'simulate',quantity:'2',date:'2020-01-01',confirm:true});assert.equal(sim.result.net_minor,423);
 await call(path+'?client=c&mode=prices','GET',null,403,'b');
 await call(path+'?client=c&mode=prices','GET',null,404,'d');
 assert.equal(db.prepare('SELECT count(*) AS n FROM stock_moves').get().n,0);
 assert.throws(()=>db.prepare('UPDATE commercial_work_plans SET reference=? WHERE id=?').run('tamper',o.id),/commercial_work_immutable/);
 }finally{db.close()}
});
