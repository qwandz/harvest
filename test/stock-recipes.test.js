import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {unstable_splitSqlQuery} from 'wrangler';
import worker from '../src/worker.js';
import {recipeInput,simulateStockRecipe,STOCK_RECIPE_LIMITS} from '../src/stock-recipes.js';
import {stockProjection} from '../src/stock-work.js';

test('recipe quantities and material simulation are exact thousandths, distinct IDs and one-level stock only',()=>{
 const ids=Array.from({length:4},()=>crypto.randomUUID()),[output,flour,oil,location]=ids;
 const input={title:'Rețetă test',output_product_id:output,output_quantity:'2,500',inputs:[{product_id:flour,quantity:'3.501'},{product_id:oil,quantity:'0,750'}]};
 const r=recipeInput(input);assert.equal(r.output_quantity,2500);assert.equal(r.inputs[0].quantity,3501);assert.equal(r.inputs[1].quantity,750);
 for(const bad of [{output_quantity:'0'},{output_quantity:'1e3'},{output_quantity:'1.0001'},{output_quantity:1},{inputs:[]},{inputs:[{product_id:output,quantity:'1'}]},{inputs:[{product_id:flour,quantity:'1'},{product_id:flour,quantity:'1'}]},{inputs:[{product_id:flour,quantity:'0'}]},{inputs:[{product_id:flour,quantity:'1',extra:1}]}])assert.throws(()=>recipeInput({...input,...bad}));
 const products=[{id:output,name:'Rezultat',sku:'R',unit:'buc',minimum:0},{id:flour,name:'Făină',sku:'F',unit:'kg',minimum:0},{id:oil,name:'Ulei',sku:'U',unit:'l',minimum:0}];
 const stock=stockProjection(products,[{id:location,name:'Gestiune'}],[{id:'m1',ordinal:1,product_id:flour,from_location:null,to_location:location,quantity:7001},{id:'m2',ordinal:2,product_id:oil,from_location:null,to_location:location,quantity:1500}]);
 const sim=simulateStockRecipe({...r,id:'r',revision:'v'},stock,2,location);
 assert.equal(sim.output.quantity,5000);assert.equal(sim.materials[0].required,7002);assert.equal(sim.materials[0].shortfall_selected,1);assert.equal(sim.materials[1].required,1500);assert.equal(sim.materials[1].shortfall_total,0);assert.equal(sim.sufficient_selected,false);
 assert.equal(sim.stock_revision,'m2');assert.equal(stock.items[1].quantity,7001);assert.throws(()=>simulateStockRecipe(r,stock,1001));assert.throws(()=>simulateStockRecipe(r,stock,1.5));
});

test('native D1 recipe registry: scoped immutable history, CAS, exact fresh simulation and no stock mutations',{timeout:60000},async()=>{
 const mf=new Miniflare(await convertV4MiniflareOptions({modules:true,script:'export default {fetch(){return new Response("OK")}}',d1Databases:{DB:'stock-recipes-synthetic'},host:'127.0.0.1',port:0}));
 try{
  const db=await mf.getD1Database('DB'),env={DB:db,BOOTSTRAP_SECRET:'recipe-synthetic-secret-12345678'},origin='http://127.0.0.1:8146',password='Synthetic-recipe-password-42';
  for(const name of readdirSync(new URL('../migrations/',import.meta.url)).filter(n=>n.endsWith('.sql')).sort())await db.batch(unstable_splitSqlQuery(readFileSync(new URL('../migrations/'+name,import.meta.url),'utf8')).map(s=>db.prepare(s)));
  let requestNo=0;
  const call=async(path,{method='GET',body,cookie,code=200}={})=>{
   const headers={Origin:origin,'CF-Connecting-IP':'192.0.2.'+(++requestNo)};if(cookie)headers.Cookie=cookie;if(body!==undefined){headers['Content-Type']='application/json';body=JSON.stringify(body)}
   const r=await worker.fetch(new Request(origin+'/api'+path,{method,headers,body}),env);if(code!==null)assert.equal(r.status,code,path+' '+(r.status===code?'':await r.clone().text()));return r;
  };
  const post=(p,b,cookie,code=200)=>call(p,{method:'POST',body:b,cookie,code}),session=r=>r.headers.get('set-cookie').split(';')[0];
  const owner=session(await post('/setup',{workspace:'Synthetic recipe',name:'Test Owner',username:'recipeowner',email:'owner@example.invalid',secret:env.BOOTSTRAP_SECRET,password}));
  const peer=session(await post('/register',{workspace:'Other synthetic',name:'Other Owner',username:'recipepeer',password,password_confirmation:password,pilot_ack:true}));
  const u=(await(await call('/me',{cookie:owner})).json()).user;
  const client=async(cookie,name,cui)=>(await(await post('/clients',{name,cui},cookie,201)).json()).client;
  const a=await client(owner,'Synthetic A','12345678'),b=await client(owner,'Synthetic B','23456789'),foreign=await client(peer,'Foreign','12345678');
  const invitation=(await(await post('/invite',{client_id:a.id,email:'client@example.invalid'},owner)).json()),portal=session(await post('/invite/redeem',{code:new URL(invitation.link).hash.split('=')[1],username:'recipeclient',name:'Client',password}));
  const stock='/stock-work',base='/stock-recipes';
  const product=async(id,name,sku,unit,cookie=owner)=>(await(await post(stock+'/product',{client:id,name,sku,unit,minimum:'0',confirm:true},cookie,201)).json()).id;
  const output=await product(a.id,'Rezultat','OUT','buc'),flour=await product(a.id,'Făină','F','kg'),oil=await product(a.id,'Ulei','U','l'),foreignProduct=await product(b.id,'Foreign material','X','kg');
  const location=async(id,name)=>(await(await post(stock+'/location',{client:id,name,confirm:true},owner,201)).json()).id;
  const locA=await location(a.id,'Gestiune A'),locB=await location(a.id,'Gestiune B'),foreignLoc=await location(b.id,'Foreign location');
  const getStock=async()=>await(await call(stock+'?client='+a.id,{cookie:owner})).json();
  const move=async(product_id,from_location,to_location,quantity)=>{const st=await getStock();return (await(await post(stock+'/move',{client:a.id,revision:st.revision,product_id,from_location,to_location,quantity,description:'Synthetic move',confirm:true},owner,201)).json()).id};
  await move(flour,'',locA,'5.001');await move(flour,'',locB,'2');await move(oil,'',locA,'0.5');await move(oil,'',locB,'1');
  const original=await getStock(),count=async()=>Number((await db.prepare('SELECT count(*) AS n FROM stock_moves').first()).n);
  assert.equal(await count(),4);
  const body={client:a.id,title:'Test recipe',output_product_id:output,output_quantity:'2.500',inputs:[{product_id:flour,quantity:'3.5'},{product_id:oil,quantity:'0.75'}],confirm:true};
  const created=(await(await post(base,body,owner,201)).json()).recipe;
  assert.equal(created.output_quantity,2500);assert.deepEqual(created.inputs.map(l=>l.quantity),[3500,750]);assert.equal(await count(),4);
  await post(base,{...body,title:' test  RECIPE '},owner,409);
  await post(base,{...body,title:'Duplicate material',inputs:[body.inputs[0],body.inputs[0]]},owner,400);
  await post(base,{...body,title:'Self material',inputs:[{product_id:output,quantity:'1'}]},owner,400);
  await post(base,{...body,title:'Foreign material',inputs:[{product_id:foreignProduct,quantity:'1'}]},owner,409);
  await post(base,{...body,title:'Foreign output',output_product_id:foreignProduct},owner,409);
  await post(base,{...body,client:foreign.id},owner,404);
  await post(base,body,portal,403);
  const get=async(cookie=owner)=>(await(await call(base+'?client='+a.id,{cookie})).json());
  const data=await get();assert.equal(data.recipes.length,1);assert.equal(data.products.length,3);assert.equal(data.stock_revision,original.revision);
  const simPath=(revision=created.revision,batches='2',loc='')=>base+'/simulate?'+new URLSearchParams({client:a.id,recipe:created.id,revision,batches,location:loc});
  const sim=async(revision=created.revision,batches='2',loc='')=>(await(await call(simPath(revision,batches,loc),{cookie:owner})).json());
  let s=await sim();assert.equal(s.sufficient_total,true);assert.equal(s.sufficient_selected,true);assert.equal(s.output.quantity,5000);
  assert.deepEqual(s.materials.map(x=>[x.required,x.available_total,x.shortfall_total]),[[7000,7001,0],[1500,1500,0]]);
  s=await sim(created.revision,'2',locA);assert.equal(s.sufficient_selected,false);assert.equal(s.sufficient_total,true);assert.deepEqual(s.materials.map(x=>[x.available_selected,x.shortfall_selected]),[[5001,1999],[500,1000]]);
  assert.equal(s.materials[0].levels.find(l=>l.location_id===locB).shortfall,5000);
  assert.equal(await count(),4);assert.deepEqual((await getStock()).items,original.items);
  for(const batch of ['0','1.5','1e3','1001','-1'])await call(simPath(created.revision,batch),{cookie:owner,code:400});
  await call(simPath(created.revision,'2',foreignLoc),{cookie:owner,code:404});
  await call(simPath(),{cookie:peer,code:404});await call(simPath(),{cookie:portal,code:403});await call(base+'?client='+a.id,{code:401});
  await call(simPath(),{method:'POST',body:{},cookie:owner,code:405});
  const transferred=await move(flour,locA,locB,'1.001');s=await sim(created.revision,'2',locA);assert.equal(s.stock_revision,transferred);assert.equal(s.materials[0].available_selected,4000);assert.equal(s.materials[0].shortfall_selected,3000);
  const afterTransfer=await getStock(),reverse=(await(await post(stock+'/reverse',{client:a.id,revision:afterTransfer.revision,entry:transferred,reason:'Synthetic reversal',confirm:true},owner,201)).json()).id;
  s=await sim(created.revision,'2',locA);assert.equal(s.stock_revision,reverse);assert.equal(s.materials[0].available_selected,5001);
  const patch=async(id,payload,code=200,cookie=owner)=>call(base+'/'+id,{method:'PATCH',body:payload,cookie,code});
  const change={title:body.title,output_product_id:output,output_quantity:'3',inputs:body.inputs,reason:'Private correction',revision:created.revision,confirm:true};
  const attempts=await Promise.all([patch(created.id,change,null),patch(created.id,change,null)]);assert.deepEqual(attempts.map(x=>x.status).sort(),[200,409]);
  const updated=(await attempts.find(x=>x.status===200).json()).recipe;
  await call(simPath(created.revision),{cookie:owner,code:409});assert.equal((await sim(updated.revision)).output.quantity,6000);
  const history=async(id,cookie=owner,code=200)=>(await(await call(base+'/'+id+'/history',{cookie,code})).json());
  let h=await history(created.id);assert.equal(h.versions.length,2);assert.equal(h.versions[1].snapshot.output_quantity,2500);assert.equal(h.versions[0].snapshot.output_quantity,3000);assert.equal(h.versions[0].reason,'Private correction');
  await history(created.id,peer,404);await history(created.id,portal,403);
  const archived=(await(await post(base+'/'+created.id+'/archive',{revision:updated.revision,reason:'Private archive',confirm:true},owner)).json()).recipe;assert(archived.archived_at);
  await call(simPath(archived.revision),{cookie:owner,code:409});await patch(created.id,{...change,revision:archived.revision},409);
  h=await history(created.id);assert.equal(h.versions.length,3);assert.equal(h.versions[0].snapshot.archived_at,archived.archived_at);
  assert.equal(await count(),6);assert.deepEqual((await getStock()).items,original.items);
  const audit=(await db.prepare("SELECT action,detail FROM audit WHERE action LIKE 'recipe.%' ORDER BY action").all()).results;
  assert.deepEqual(audit.map(x=>x.action),['recipe.archived','recipe.created','recipe.updated']);assert(audit.every(x=>x.detail===''));
  await assert.rejects(db.prepare('UPDATE stock_recipe_versions SET reason=? WHERE recipe_id=?').bind('tamper',created.id).run(),/stock_recipe_immutable/);
  await assert.rejects(db.prepare('DELETE FROM stock_recipes WHERE id=?').bind(created.id).run(),/stock_recipe_immutable/);
  // Cap includes archived recipes, and the final history slot is reserved for
  // archival so a heavily corrected recipe cannot get stranded at the limit.
  const capBody={...body,title:'Cap test'},capRecipe=(await(await post(base,capBody,owner,201)).json()).recipe;
  for(let n=0;n<48;n+=24)await db.batch(Array.from({length:24},()=>db.prepare('UPDATE stock_recipes SET output_quantity=2500,revision=?,reason=? WHERE id=?').bind(crypto.randomUUID(),'Synthetic correction',capRecipe.id)));
  const rev=(await db.prepare('SELECT revision FROM stock_recipes WHERE id=?').bind(capRecipe.id).first()).revision;
  await patch(capRecipe.id,{...change,title:'Cap test',revision:rev},409);
  await post(base+'/'+capRecipe.id+'/archive',{revision:rev,reason:'Archive at cap',confirm:true},owner);
  assert.equal((await history(capRecipe.id)).versions.length,STOCK_RECIPE_LIMITS.versions);
  const insert='INSERT INTO stock_recipes(id,workspace_id,client_id,title,title_key,output_product_id,output_quantity,inputs,created_by,changed_by,revision) VALUES(?,?,?,?,?,?,?,?,?,?,?)';
  const seed=i=>db.prepare(insert).bind(crypto.randomUUID(),u.workspace_id,a.id,'Synthetic cap '+i,'synthetic cap '+i,output,1000,JSON.stringify([{product_id:flour,quantity:1000}]),u.id,u.id,crypto.randomUUID());
  for(let n=0;n<48;n+=24)await db.batch(Array.from({length:24},(_,i)=>seed(n+i)));
  assert.equal((await get()).recipes.length,STOCK_RECIPE_LIMITS.recipes);await post(base,{...body,title:'Over cap'},owner,409);
  assert.equal(await count(),6);
 }finally{await mf.dispose()}
});
