import {readBoundedJSON} from './request-limits.js';
import {validDueDate,accountingDay} from './workflow.js';
import {STOCK_UNITS} from './stock-work.js';
import {STOCK_RECIPE_LIMITS} from './stock-recipes.js';
const base='/api/production-variance-evidence',PAGE=25,LIMIT=100,VERSION_LIMIT=50;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v),version=v=>Number.isSafeInteger(v)&&v>=1&&v<VERSION_LIMIT;
const shape=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const clean=(v,max)=>typeof v==='string'&&v.trim().length>0&&v.length<=max&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v)?v.trim():null;
const key=v=>v.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const qOK=(q,keys)=>[...q.keys()].every(k=>keys.includes(k)&&q.getAll(k).length===1);
const batchesOk=n=>Number.isSafeInteger(n)&&n>=1&&n<=STOCK_RECIPE_LIMITS.batches;
const recipeQty=n=>Number.isSafeInteger(n)&&n>=1&&n<=999999999;
export function productionActualMilli(v){
 if(v===null||v==='')return null;
 if(typeof v!=='string'||!/^\d{1,9}(?:[.,]\d{1,3})?$/.test(v))throw Error('Cantitate exactă, maximum nouă cifre întregi și trei zecimale, sau valoare necunoscută.');
 const [w,f='']=v.split(/[.,]/);return Number(w)*1000+Number(f.padEnd(3,'0'));
}
export function projectProductionPlan(recipe,products,batches){
 if(!recipe||!uuid(recipe.id)||!uuid(recipe.revision)||!clean(recipe.title,120)||recipe.archived_at||!batchesOk(batches)||!recipeQty(recipe.output_quantity)||!Array.isArray(recipe.inputs)||recipe.inputs.length<1||recipe.inputs.length>STOCK_RECIPE_LIMITS.lines||!Array.isArray(products)||products.length>21)throw Error('Rețetă activă sau număr de loturi nevalid.');
 const byId=new Map(products.map(p=>[p.id,p])),seen=new Set();
 if(byId.size!==products.length)throw Error('Articole duplicate.');
 function line(product_id,per_batch_milli){
  const p=byId.get(product_id);
  if(!p||!uuid(product_id)||!clean(p.name,120)||!clean(p.sku,48)||!STOCK_UNITS.includes(p.unit)||seen.has(product_id)||!recipeQty(per_batch_milli))throw Error('Articol sau cantitate a rețetei nevalidă.');
  seen.add(product_id);const planned_milli=per_batch_milli*batches;
  if(!Number.isSafeInteger(planned_milli))throw Error('Limita cantității exacte depășită.');
  return {product_id,name:p.name,sku:p.sku,unit:p.unit,per_batch_milli,planned_milli};
 }
 const output=line(recipe.output_product_id,recipe.output_quantity),materials=recipe.inputs.map(x=>{
  if(!shape(x,['product_id','quantity'])||Object.keys(x).length!==2)throw Error('Structura materialului nevalidă.');
  return line(x.product_id,x.quantity);
 });
 return {recipe:{id:recipe.id,title:recipe.title,revision:recipe.revision},batches,output,materials};
}
export function productionVarianceSnapshot(plan,input){
 const run_reference=clean(input.run_reference,180),output_reference=clean(input.output_reference,180),consumption_reference=clean(input.consumption_reference,180);
 if(!run_reference||!output_reference||!consumption_reference||new Set([run_reference,output_reference,consumption_reference].map(key)).size!==3||!validDueDate(input.observed_on)||input.observed_on>accountingDay()||!Array.isArray(input.materials)||input.materials.length!==plan.materials.length)throw Error('Declară referințe distincte, data observației și fiecare material.');
 const actual=new Map();
 for(const m of input.materials){if(!shape(m,['product_id','actual'])||!uuid(m.product_id)||actual.has(m.product_id))throw Error('Material duplicat sau nevalid.');actual.set(m.product_id,productionActualMilli(m.actual))}
 const apply=(l,value)=>({...l,actual_milli:value,difference_milli:value===null?null:value-l.planned_milli});
 const output=apply(plan.output,productionActualMilli(input.output_actual)),materials=plan.materials.map(l=>{if(!actual.has(l.product_id))throw Error('Lipsește un material al rețetei.');return apply(l,actual.get(l.product_id))});
 const diffs=[output,...materials].map(l=>l.difference_milli),comparison=diffs.some(x=>x!==null&&x!==0)?'mismatch':diffs.some(x=>x===null)?'incomplete':'matched';
 return {recipe:plan.recipe,batches:plan.batches,output,materials,run_reference,observed_on:input.observed_on,output_reference,consumption_reference,comparison,basis:'declared_only'};
}
// Product metadata and current recipe bytes only; never reads actual stock moves.
const recipeSQL="(SELECT json_object('id',id,'title',title,'revision',revision,'archived_at',archived_at,'output_product_id',output_product_id,'output_quantity',output_quantity,'inputs',inputs) FROM stock_recipes WHERE workspace_id=? AND client_id=? AND id=?)";
const productsSQL="(SELECT json_group_array(json_object('id',p.id,'name',p.name,'sku',p.sku,'unit',p.unit)) FROM (SELECT DISTINCT p.id,p.name,p.sku,p.unit FROM stock_products p JOIN stock_recipes r ON r.workspace_id=p.workspace_id AND r.client_id=p.client_id WHERE p.workspace_id=? AND p.client_id=? AND r.id=? AND (p.id=r.output_product_id OR p.id IN (SELECT json_extract(value,'$.product_id') FROM json_each(r.inputs))) ORDER BY p.id LIMIT 22) p)";
async function sourceRaw(env,h,s,id,batches){
 const raw=await h.first(env,'SELECT '+recipeSQL+' AS recipe_json,'+productsSQL+' AS products_json',...s,id,...s,id);
 if(!raw?.recipe_json)return {raw,source_hash:null,missing:true};
 return {raw,source_hash:await h.sha(JSON.stringify([batches,raw.recipe_json,raw.products_json]))};
}
async function loadSource(env,h,s,id,batches){
 const live=await sourceRaw(env,h,s,id,batches);if(live.missing)throw h.err(404,'Rețetă inexistentă.');
 let plan;try{const recipe=JSON.parse(live.raw.recipe_json);recipe.inputs=JSON.parse(recipe.inputs);plan=projectProductionPlan(recipe,JSON.parse(live.raw.products_json),batches)}catch(e){throw h.err(409,e.message)}
 return {...live,plan};
}
const guard='('+recipeSQL+'=? AND '+productsSQL+'=?)',guardArgs=(s,id,live)=>[...s,id,live.raw.recipe_json,...s,id,live.raw.products_json];
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const clientGuard='EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?)';
const authArgs=async(req,u,h)=>[await h.sha(h.tokenFrom(req)),u.id,u.workspace_id];
async function assertOwner(req,env,u,h){if(!await h.first(env,'SELECT 1 AS ok WHERE '+owner,...await authArgs(req,u,h)))throw h.err(403,'Sesiunea proprietarului nu mai este activă.')}
const stored=(env,h,s,id)=>h.first(env,'SELECT * FROM production_variance_reviews WHERE workspace_id=? AND client_id=? AND id=?',...s,id);
const project=r=>({...r,snapshot:JSON.parse(r.snapshot)});
async function staleRow(env,h,s,row){const live=await sourceRaw(env,h,s,row.recipe_id,row.batches);return {...project(row),stale:!live.source_hash||live.source_hash!==row.source_hash}}
export async function handleProductionVarianceEvidence(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const match=p.match(/^\/api\/production-variance-evidence\/([a-f0-9-]{36})\/(history|review)$/),id=match?.[1],suffix=match?.[2],preview=p===base+'/preview';
 if(p!==base&&!preview&&!uuid(id))throw h.err(404,'Fișă inexistentă.');
 await assertOwner(req,env,u,h);
 const reply=async(v,status=200)=>{await assertOwner(req,env,u,h);return h.json(v,status)};
 if(m==='GET'){
  const client=q.get('client');h.ok(uuid(client),'Alege firma.');await h.checkClient(env,u,client);const s=[u.workspace_id,client];
  if(preview){
   const recipe=q.get('recipe'),bt=q.get('batches'),batches=Number(bt);h.ok(qOK(q,['client','recipe','batches'])&&uuid(recipe)&&/^[1-9]\d{0,3}$/.test(bt||'')&&batchesOk(batches),'Alege rețeta și loturile întregi.');
   const live=await loadSource(env,h,s,recipe,batches);return reply({...live.plan,source_hash:live.source_hash});
  }
  if(suffix==='history'){
   h.ok(qOK(q,['client']),'Filtru nevalid.');const row=await stored(env,h,s,id);if(!row)throw h.err(404,'Fișă inexistentă.');
   const versions=await h.all(env,'SELECT v.* FROM production_variance_versions v JOIN production_variance_reviews r ON r.id=v.record_id WHERE r.workspace_id=? AND r.client_id=? AND r.id=? ORDER BY v.version DESC LIMIT 51',...s,id);
   if(versions.length>VERSION_LIMIT)throw h.err(409,'Istoric indisponibil.');
   return reply({row:await staleRow(env,h,s,row),versions:versions.map(project)});
  }
  if(id)throw h.err(405,'Metodă nepermisă.');
  const pageText=q.get('page')??'0',page=Number(pageText);h.ok(qOK(q,['client','page'])&&/^\d{1,2}$/.test(pageText)&&page<4,'Alege pagina validă.');
  const recipes=await h.all(env,'SELECT id,title,revision,archived_at,output_product_id,output_quantity,inputs FROM stock_recipes WHERE workspace_id=? AND client_id=? ORDER BY archived_at IS NOT NULL,title_key,id LIMIT 51',...s);
  const records=await h.all(env,'SELECT * FROM production_variance_reviews WHERE workspace_id=? AND client_id=? ORDER BY created_at DESC,id LIMIT 26 OFFSET ?',...s,page*PAGE);
  if(recipes.length>STOCK_RECIPE_LIMITS.recipes||page===3&&records.length>PAGE)throw h.err(409,'Registru peste limită.');
  const rows=[];for(const row of records.slice(0,PAGE))rows.push(await staleRow(env,h,s,row));
  return reply({recipes:recipes.map(r=>({...r,inputs:JSON.parse(r.inputs)})),rows,page,next:records.length>PAGE?page+1:null});
 }
 if(m!=='POST'||preview||suffix==='history')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'production-variance-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,16000);h.ok(qOK(q,[])&&uuid(b?.client)&&b.confirm===true,'Confirmă firma și observația.');await h.checkClient(env,u,b.client);
 const s=[u.workspace_id,b.client],sa=await authArgs(req,u,h);let stmt,action,newId=id,expected;
 if(suffix==='review'){
  h.ok(shape(b,['client','version','state','reason','confirm'])&&version(b.version)&&['pending','reviewed','acknowledged','cancelled'].includes(b.state)&&clean(b.reason,180),'Confirmă starea, versiunea și motivul.');
  const old=await stored(env,h,s,id);if(!old)throw h.err(404,'Fișă inexistentă.');
  if(old.version!==b.version||old.state==='cancelled'||old.state===b.state||old.state!=='pending'&&!['pending','cancelled'].includes(b.state))throw h.err(409,'Stare sau versiune depășită.');
  const snapshot=JSON.parse(old.snapshot);h.ok((b.state!=='reviewed'||snapshot.comparison==='matched')&&(b.state!=='acknowledged'||snapshot.comparison!=='matched'),'Diferențele și valorile necunoscute pot fi consemnate, nu marcate concordante.');
  let liveGuard='',ga=[];
  if(b.state!=='cancelled'){const live=await loadSource(env,h,s,old.recipe_id,old.batches);if(live.source_hash!==old.source_hash)throw h.err(409,'Rețeta s-a schimbat; fișa veche rămâne o fotografie.');liveGuard=' AND '+guard;ga=guardArgs(s,old.recipe_id,live)}
  stmt=h.sql(env,"UPDATE production_variance_reviews SET state=?,reason=?,changed_by=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND state<>'cancelled' AND "+owner+' AND '+clientGuard+liveGuard,b.state,b.reason.trim(),u.id,...s,id,b.version,...sa,...s,...ga);
  expected=b.version+1;action='production_variance.'+({pending:'reopened',reviewed:'reviewed',acknowledged:'acknowledged',cancelled:'cancelled'}[b.state]);
 }else{
  h.ok(shape(b,['client','recipe_id','batches','source_hash','run_reference','observed_on','output_reference','consumption_reference','output_actual','materials','confirm','id','version'])&&uuid(b.recipe_id)&&batchesOk(b.batches)&&hash(b.source_hash),'Alege rețeta și sursa previzualizată.');
  const create=b.id===undefined;h.ok(create?b.version===undefined:uuid(b.id)&&version(b.version),'Identificator sau versiune nevalidă.');
  const live=await loadSource(env,h,s,b.recipe_id,b.batches);if(live.source_hash!==b.source_hash)throw h.err(409,'Rețeta s-a modificat.');
  let snapshot;try{snapshot=productionVarianceSnapshot(live.plan,b)}catch(e){throw h.err(400,e.message)}
  const json=JSON.stringify(snapshot),run_key=key(snapshot.run_reference),ga=guardArgs(s,b.recipe_id,live);
  h.ok(json.length<=16000,'Fișa depășește limita.');
  newId=create?h.uuid():b.id;
  if(create)stmt=h.sql(env,'INSERT INTO production_variance_reviews(id,workspace_id,client_id,recipe_id,recipe_revision,batches,run_reference,run_key,source_hash,snapshot,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE '+owner+' AND '+clientGuard+' AND '+guard+' AND (SELECT count(*) FROM production_variance_reviews WHERE workspace_id=? AND client_id=?)<100 AND NOT EXISTS(SELECT 1 FROM production_variance_reviews WHERE workspace_id=? AND client_id=? AND run_key=?)',newId,...s,b.recipe_id,live.plan.recipe.revision,b.batches,snapshot.run_reference,run_key,b.source_hash,json,u.id,u.id,...sa,...s,...ga,...s,...s,run_key);
  else{
   const old=await stored(env,h,s,newId);if(!old)throw h.err(404,'Fișă inexistentă.');
   if(old.version!==b.version||old.state==='cancelled'||old.recipe_id!==b.recipe_id||old.recipe_revision!==live.plan.recipe.revision||old.batches!==b.batches||old.run_reference!==snapshot.run_reference||old.run_key!==run_key||old.source_hash!==b.source_hash)throw h.err(409,'Planul înghețat, referința sau versiunea sunt stabile. Creează o observație distinctă pentru replanificare.');
   stmt=h.sql(env,"UPDATE production_variance_reviews SET snapshot=?,state='pending',reason='Corectură declarată',changed_by=?,version=version+1,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND state<>'cancelled' AND "+owner+' AND '+clientGuard+' AND '+guard,json,u.id,...s,newId,b.version,...sa,...s,...ga);
  }
  expected=create?1:b.version+1;action='production_variance.'+(create?'created':'corrected');
 }
 const auditId=h.uuid(),audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",auditId,u.workspace_id,u.id,action,newId);
 await env.DB.batch([stmt,audit]);
 if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND user_id=? AND action=? AND target=?',auditId,u.workspace_id,u.id,action,newId))throw h.err(409,'Sursa, sesiunea, referința sau versiunea s-a modificat.');
 const row=await stored(env,h,s,newId);if(!row||row.version!==expected)throw h.err(409,'Versiune depășită.');
 return reply({row:await staleRow(env,h,s,row)},expected===1?201:200);
}
