import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';

test('native D1 stock operations remain owner-private and independent of stock movements',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'synthetic-stock-operations'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db,BOOTSTRAP_SECRET:'synthetic-stock-setup-12345678'},origin='http://127.0.0.1:8152',password='Synthetic-stock-password-42';
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  let n=0;const call=async(path,{method='GET',body,cookie,code=200}={})=>{
   const k=++n,headers={Origin:origin,'CF-Connecting-IP':'192.0.'+Math.floor(k/250)+'.'+(k%250+1)};if(cookie)headers.Cookie=cookie;if(body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const res=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);if(code!==null)assert.equal(res.status,code,path+' '+(res.status===code?'':await res.clone().text()));return res;
  };
  const post=(path,body,cookie,code=200)=>call(path,{method:'POST',body,cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0],json=async res=>(await res).json();
  const owner=session(await post('/setup',{workspace:'Synthetic stock operations',name:'Test Owner',username:'stockowner',email:'stockowner@example.invalid',secret:env.BOOTSTRAP_SECRET,password}));
  const peer=session(await post('/register',{workspace:'Foreign synthetic',name:'Other Owner',username:'stockpeer',password,password_confirmation:password,pilot_ack:true}));
  const add=async(cookie,name,cui)=>(await json(post('/clients',{name,cui},cookie,201))).client;
  const a=await add(owner,'Firm A','12345678'),b=await add(owner,'Firm B','23456789'),foreign=await add(peer,'Foreign','12345678');
  const invite=await json(post('/invite',{client_id:a.id,email:'stockclient@example.invalid'},owner)),client=session(await post('/invite/redeem',{code:new URL(invite.link).hash.split('=')[1],username:'stockclient',name:'Synthetic client',password}));
  const invitation=await json(post('/team/invite',{email:'stockstaff@example.invalid',client_ids:[a.id],confirm:true},owner,201)),staff=session(await post('/team/redeem',{code:new URL(invitation.link).hash.split('=')[1],username:'stockstaff',name:'Synthetic staff',password,password_confirmation:password}));
  const stock=(action,body,cookie=owner,firm=a.id)=>json(post('/stock-work/'+action,{client:firm,confirm:true,...body},cookie,201));
  const get=(name,firm=a.id,cookie=owner,code=200)=>call('/'+name+'?client='+firm,{cookie,code});
  const prod=async(name,sku,min,firm=a.id,cookie=owner)=>(await stock('product',{name,sku,unit:'kg',minimum:min},cookie,firm)).id;
  const mat=await prod('Material','MAT','5.125'),output=await prod('Output','OUT','0'),equal=await prod('Equal','EQL','1'),foreignProd=await prod('Foreign product','FOR','9',foreign.id,peer),wrongFirmProd=await prod('Wrong firm','WRG','8',b.id);
  const loc=(await stock('location',{name:'Main'})).id,loc2=(await stock('location',{name:'Second'})).id;
  const source=await stock('move',{revision:'',product_id:mat,from_location:null,to_location:loc,quantity:'2.005',description:'Synthetic receipt'});
  const source2=await stock('move',{revision:source.id,product_id:equal,from_location:null,to_location:loc,quantity:'1',description:'Synthetic receipt'});
  const stockBefore=await json(get('stock-work')),movesBefore=stockBefore.moves.length;
  for(const name of ['stock-counts','stock-replenishment','stock-recipes']){
   await get(name,a.id,peer,404);await get(name,a.id,client,403);await get(name,a.id,staff,403);await call('/'+name+'?client='+a.id,{code:401});
  }
  const repl=await json(get('stock-replenishment'));assert.equal(repl.items.length,1);assert.equal(repl.items[0].product_id,mat);assert.equal(repl.items[0].shortfall,3120);
  const plan={client:a.id,revision:'',stock_revision:repl.stock_revision,product_count:repl.product_count,location_count:repl.location_count,state:'draft',lines:[{product_id:mat,quantity:'3,120',supplier:'Synthetic supplier'}],confirm:true};
  await post('/stock-replenishment',{...plan,lines:[{product_id:foreignProd,quantity:'1'}]},owner,400);
  await post('/stock-replenishment',{...plan,lines:[{product_id:wrongFirmProd,quantity:'1'}]},owner,400);
  await post('/stock-replenishment',{...plan,lines:[{product_id:equal,quantity:'1'}]},owner,400);
  await post('/stock-replenishment',{...plan,confirm:false},owner,400);
  const attempts=await Promise.all([post('/stock-replenishment',plan,owner,null),post('/stock-replenishment',plan,owner,null)]);
  assert.deepEqual(attempts.map(r=>r.status).sort(),[200,409]);
  const saved=await json(get('stock-replenishment'));assert.equal(saved.draft.lines[0].planned,3120);assert(!saved.draft_stale);
  const reviewed=await json(post('/stock-replenishment',{...plan,revision:saved.draft.revision,state:'reviewed'},owner));assert(reviewed.revision);
  const recipeBody={client:a.id,title:'Synthetic material plan',output_product_id:output,output_quantity:'2',inputs:[{product_id:mat,quantity:'1,250'}],confirm:true};
  const createdRecipe=(await json(post('/stock-recipes',recipeBody,owner,201))).recipe;
  await post('/stock-recipes',{...recipeBody,title:'Foreign input',inputs:[{product_id:foreignProd,quantity:'1'}]},owner,409);
  const simPath='/stock-recipes/simulate?'+new URLSearchParams({client:a.id,recipe:createdRecipe.id,revision:createdRecipe.revision,batches:'3',location:loc});
  const sim=await json(call(simPath,{cookie:owner}));assert.equal(sim.output.quantity,6000);assert.equal(sim.materials[0].required,3750);assert.equal(sim.materials[0].available_selected,2005);assert.equal(sim.materials[0].shortfall_selected,1745);
  // Physical count also captures immutable expected quantity, separate from plan/recipe.
  const count=(await json(post('/stock-counts',{client:a.id,location_id:loc,product_ids:[mat,equal],confirm:true},owner,201))).session;
  const counted=(await json(call('/stock-counts/'+count.id,{method:'PATCH',body:{revision:count.revision,actual:[{product_id:mat,quantity:'1.500'},{product_id:equal,quantity:'0'}],reason:'Synthetic count',confirm:true},cookie:owner}))).session;
  assert.equal(counted.lines.find(x=>x.product_id===mat).difference_milli,-505);assert.equal(counted.lines.find(x=>x.product_id===equal).difference_milli,-1000);
  const reviewedCount=(await json(post('/stock-counts/'+count.id+'/review',{revision:counted.revision,reason:'Synthetic review',confirm:true},owner))).session;assert.equal(reviewedCount.state,'reviewed');
  const unchanged=await json(get('stock-work'));assert.deepEqual(unchanged,stockBefore);assert.equal(unchanged.moves.length,movesBefore);
  await stock('move',{revision:stockBefore.revision,product_id:mat,from_location:null,to_location:loc2,quantity:'4',description:'Synthetic source changed'});
  const stale=await json(get('stock-replenishment'));assert.equal(stale.draft_stale,true);assert.equal(stale.items.length,0);
  await post('/stock-replenishment',{...plan,revision:reviewed.revision},owner,409);
 }finally{await mf.dispose()}
});
