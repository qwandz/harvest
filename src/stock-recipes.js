import {readBoundedJSON} from './request-limits.js';
import {quantityMilli,stockProjection} from './stock-work.js';

export const STOCK_RECIPE_LIMITS=Object.freeze({recipes:50,lines:20,versions:50,batches:1000});
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const fields=(b,allowed)=>b&&typeof b==='object'&&!Array.isArray(b)&&b.confirm===true&&Object.keys(b).every(k=>allowed.includes(k));
const quantity=x=>Number.isSafeInteger(x)&&x>0&&x<=999999999;
const project=r=>({id:r.id,client_id:r.client_id,title:r.title,output_product_id:r.output_product_id,output_quantity:r.output_quantity,inputs:JSON.parse(r.inputs),revision:r.revision,archived_at:r.archived_at,created_at:r.created_at,updated_at:r.updated_at});
export function recipeInput(b){
 const title=clean(b?.title,120);
 if(!title||!key(title)||!uuid(b.output_product_id)||!Array.isArray(b.inputs)||b.inputs.length<1||b.inputs.length>STOCK_RECIPE_LIMITS.lines)throw Error('Alege denumirea, articolul rezultat și 1–20 de materiale.');
 const output_quantity=quantityMilli(b.output_quantity),used=new Set([b.output_product_id]);
 if(!quantity(output_quantity))throw Error('Cantitatea rezultatului trebuie să fie pozitivă.');
 const inputs=b.inputs.map(x=>{
  if(!x||typeof x!=='object'||Array.isArray(x)||Object.keys(x).length!==2||!Object.hasOwn(x,'product_id')||!Object.hasOwn(x,'quantity')||!uuid(x.product_id)||used.has(x.product_id))throw Error('Materialele trebuie să fie articole distincte, diferite de rezultat.');
  used.add(x.product_id);const q=quantityMilli(x.quantity);if(!quantity(q))throw Error('Cantitățile materialelor trebuie să fie pozitive.');
  return {product_id:x.product_id,quantity:q};
 });
 return {title,title_key:key(title),output_product_id:b.output_product_id,output_quantity,inputs};
}
// Single-level arithmetic only. No recursion, unit conversion, cost, stock
// reservation, consumption, production posting or fiscal claim.
export function simulateStockRecipe(recipe,stock,batches,location=''){
 if(!Number.isInteger(batches)||batches<1||batches>STOCK_RECIPE_LIMITS.batches||!recipe||recipe.archived_at||!quantity(recipe.output_quantity)||!Array.isArray(recipe.inputs)||!recipe.inputs.length||recipe.inputs.length>STOCK_RECIPE_LIMITS.lines)throw Error('Rețetă sau număr de loturi nevalid.');
 const items=new Map(stock.items.map(p=>[p.id,p])),locations=new Map(stock.locations.map(l=>[l.id,l.name])),output=items.get(recipe.output_product_id);
 if(!output||location&&!locations.has(location))throw Error('Articol sau gestiune inexistentă.');
 const used=new Set([output.id]);
 const materials=recipe.inputs.map(line=>{
  const p=items.get(line.product_id);
  if(!p||used.has(p.id)||!quantity(line.quantity))throw Error('Material nevalid.');used.add(p.id);
  const required=line.quantity*batches;
  if(!Number.isSafeInteger(required)||!Number.isSafeInteger(p.quantity)||p.quantity<0)throw Error('Cantitate nevalidă.');
  const levels=p.levels.map(l=>{if(!locations.has(l.location_id)||!Number.isSafeInteger(l.quantity)||l.quantity<0)throw Error('Nivel de stoc nevalid.');return {location_id:l.location_id,location_name:locations.get(l.location_id),available:l.quantity,shortfall:Math.max(0,required-l.quantity)};});
  if(levels.length!==locations.size||new Set(levels.map(l=>l.location_id)).size!==levels.length||levels.reduce((n,l)=>n+l.available,0)!==p.quantity)throw Error('Niveluri de stoc neconcordante.');
  const selected=location?levels.find(l=>l.location_id===location)?.available:p.quantity;
  if(!Number.isSafeInteger(selected)||selected<0)throw Error('Gestiune nevalidă.');
  return {product_id:p.id,name:p.name,sku:p.sku,unit:p.unit,per_batch:line.quantity,required,available_total:p.quantity,shortfall_total:Math.max(0,required-p.quantity),available_selected:selected,shortfall_selected:Math.max(0,required-selected),levels};
 });
 return {recipe:{id:recipe.id,title:recipe.title,revision:recipe.revision},batches,location_id:location||null,location_name:location?locations.get(location):null,stock_revision:stock.revision,
 output:{product_id:output.id,name:output.name,sku:output.sku,unit:output.unit,per_batch:recipe.output_quantity,quantity:recipe.output_quantity*batches},
 materials,sufficient_total:materials.every(x=>x.shortfall_total===0),sufficient_selected:materials.every(x=>x.shortfall_selected===0)};
}
async function snapshot(env,u,h,client){
 const scope=[u.workspace_id,client];
 // All stock evidence and recipe definitions are read in one SQL snapshot.
 // Never aggregate a truncated ledger; the stock projection's established
 // hard limits reject over-limit or nonconcordant data.
 const row=await h.first(env,`SELECT
 (SELECT json_group_array(json_object('id',p.id,'name',p.name,'sku',p.sku,'unit',p.unit,'minimum',p.minimum)) FROM (SELECT id,name,sku,unit,minimum FROM stock_products WHERE workspace_id=? AND client_id=? ORDER BY sku_key,id LIMIT 101) p) AS products_json,
 (SELECT json_group_array(json_object('id',l.id,'name',l.name)) FROM (SELECT id,name FROM stock_locations WHERE workspace_id=? AND client_id=? ORDER BY name_key,id LIMIT 21) l) AS locations_json,
 (SELECT json_group_array(json_object('id',m.id,'ordinal',m.ordinal,'product_id',m.product_id,'from_location',m.from_location,'to_location',m.to_location,'quantity',m.quantity,'reversal_of',m.reversal_of)) FROM (SELECT id,ordinal,product_id,from_location,to_location,quantity,reversal_of FROM stock_moves WHERE workspace_id=? AND client_id=? ORDER BY ordinal LIMIT 1001) m) AS moves_json,
 (SELECT json_group_array(json_object('id',r.id,'client_id',r.client_id,'title',r.title,'output_product_id',r.output_product_id,'output_quantity',r.output_quantity,'inputs',json(r.inputs),'revision',r.revision,'archived_at',r.archived_at,'created_at',r.created_at,'updated_at',r.updated_at)) FROM (SELECT * FROM stock_recipes WHERE workspace_id=? AND client_id=? ORDER BY archived_at IS NOT NULL,title_key,id LIMIT ${STOCK_RECIPE_LIMITS.recipes+1}) r) AS recipes_json`,...scope,...scope,...scope,...scope);
 const recipes=JSON.parse(row.recipes_json);
 if(recipes.length>STOCK_RECIPE_LIMITS.recipes)throw h.err(409,'Limita registrului de rețete a fost depășită.');
 let stock;try{stock=stockProjection(JSON.parse(row.products_json),JSON.parse(row.locations_json),JSON.parse(row.moves_json));}catch{throw h.err(409,'Registrul de stoc nu permite o simulare exactă. Verifică articolele și mișcările.');}
 return {recipes,stock};
}
export async function handleStockRecipes(req,env,u,h){
 const url=new URL(req.url),base='/api/stock-recipes',p=url.pathname,m=req.method;
 if(p!==base&&!p.startsWith(base+'/'))return null;if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const q=url.searchParams,keys=[...q.keys()];
 const queryOk=allowed=>keys.every(k=>allowed.includes(k)&&q.getAll(k).length===1);
 if(p===base&&m==='GET'){
  const client=q.get('client');h.ok(client&&client.length<=80&&keys.length===1&&queryOk(['client']),'Alege firma.');await h.checkClient(env,u,client);
  const {recipes,stock}=await snapshot(env,u,h,client);
  return h.json({client,recipes,products:stock.items,locations:stock.locations,stock_revision:stock.revision,limits:STOCK_RECIPE_LIMITS});
 }
 if(p===base+'/simulate'){
  if(m!=='GET')throw h.err(405,'Metodă nepermisă.');
  const client=q.get('client'),id=q.get('recipe'),revision=q.get('revision'),batches=q.get('batches'),location=q.get('location')||'';
  h.ok(queryOk(['client','recipe','revision','batches','location'])&&client&&client.length<=80&&uuid(id)&&uuid(revision)&&/^[1-9]\d{0,3}$/.test(batches??'')&&Number(batches)<=STOCK_RECIPE_LIMITS.batches&&(!location||uuid(location)),'Alege rețeta, revizia, 1–1.000 loturi întregi și gestiunea opțională.');
  await h.checkClient(env,u,client);const {recipes,stock}=await snapshot(env,u,h,client),r=recipes.find(x=>x.id===id);
  if(!r)throw h.err(404,'Rețetă inexistentă.');
  if(r.archived_at||r.revision!==revision)throw h.err(409,'Rețeta s-a modificat sau este arhivată. Actualizează lista.');
  if(location&&!stock.locations.some(l=>l.id===location))throw h.err(404,'Gestiune inexistentă.');
  try{return h.json(simulateStockRecipe(r,stock,Number(batches),location));}catch{throw h.err(409,'Simularea nu poate fi calculată exact.');}
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 const match=p.match(/^\/api\/stock-recipes\/([a-f0-9-]{36})(?:\/(archive|history))?$/),id=match?.[1],suffix=match?.[2];
 if(id&&suffix==='history'&&m==='GET'){
  if(!await h.first(env,'SELECT id FROM stock_recipes WHERE id=? AND workspace_id=?',id,u.workspace_id))throw h.err(404,'Rețetă inexistentă.');
  const rows=await h.all(env,'SELECT version_no,revision,changed_at,reason,snapshot FROM stock_recipe_versions WHERE recipe_id=? ORDER BY version_no DESC LIMIT '+(STOCK_RECIPE_LIMITS.versions+1),id);
  if(rows.length>STOCK_RECIPE_LIMITS.versions)throw h.err(409,'Istoric indisponibil.');
  return h.json({versions:rows.map(r=>({...r,snapshot:JSON.parse(r.snapshot)})),limit:STOCK_RECIPE_LIMITS.versions});
 }
 const create=p===base&&m==='POST',update=!!id&&!suffix&&m==='PATCH',archive=!!id&&suffix==='archive'&&m==='POST';
 if(!create&&!update&&!archive)throw h.err(p!==base&&!id?404:405,'Operațiune nepermisă.');
 await h.limit(req,env,'stock-recipes-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,8192),newId=id||h.uuid(),revision=h.uuid();
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 const allowed=['title','output_product_id','output_quantity','inputs','confirm'];
 let stmt,event;
 if(create){
  h.ok(fields(b,[...allowed,'client'])&&typeof b.client==='string'&&b.client.length>0&&b.client.length<=80,'Confirmă firma și rețeta.');
  const client=(await h.checkClient(env,u,b.client)).id;let v;try{v=recipeInput(b)}catch(e){throw h.err(400,e.message)}
  stmt=h.sql(env,'INSERT INTO stock_recipes(id,workspace_id,client_id,title,title_key,output_product_id,output_quantity,inputs,created_by,changed_by,revision) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE '+session,newId,u.workspace_id,client,v.title,v.title_key,v.output_product_id,v.output_quantity,JSON.stringify(v.inputs),u.id,u.id,revision,...sa);event='recipe.created';
 }else{
  const reason=clean(b?.reason,180);h.ok(fields(b,archive?['revision','reason','confirm']:[...allowed,'revision','reason'])&&uuid(b.revision)&&reason,'Confirmă revizia și motivul.');
  const r=await h.first(env,'SELECT id,revision,archived_at FROM stock_recipes WHERE id=? AND workspace_id=?',id,u.workspace_id);
  if(!r)throw h.err(404,'Rețetă inexistentă.');
  if(r.archived_at||r.revision!==b.revision)throw h.err(409,'Rețeta s-a modificat sau este arhivată. Actualizează lista.');
  if(archive){
   stmt=h.sql(env,'UPDATE stock_recipes SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,reason=?,changed_by=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL AND '+session,reason,u.id,revision,id,u.workspace_id,r.revision,...sa);event='recipe.archived';
  }else{
   let v;try{v=recipeInput(b)}catch(e){throw h.err(400,e.message)}
   stmt=h.sql(env,'UPDATE stock_recipes SET title=?,title_key=?,output_product_id=?,output_quantity=?,inputs=?,reason=?,changed_by=?,revision=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL AND '+session,v.title,v.title_key,v.output_product_id,v.output_quantity,JSON.stringify(v.inputs),reason,u.id,revision,id,u.workspace_id,r.revision,...sa);event='recipe.updated';
  }
 }
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,newId);
 try{await env.DB.batch([stmt,audit]);}catch(e){if(/stock_recipe_guard|stock_recipe_immutable|UNIQUE constraint failed: stock_recipe/.test(String(e.message)))throw h.err(409,'Articol sau firmă nevalidă, denumire duplicată ori limită atinsă.');throw e}
 const current=await h.first(env,'SELECT * FROM stock_recipes WHERE id=? AND workspace_id=?',newId,u.workspace_id);
 if(!current||current.revision!==revision)throw h.err(409,'Rețeta sau sesiunea s-a modificat. Actualizează lista.');
 return h.json({recipe:project(current)},create?201:200);
}
