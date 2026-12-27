import {readBoundedJSON} from './request-limits.js';
import {decimalBani} from './commercial-drafts.js';
export const CATALOG_LIMIT=100;
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const optionalAmount=x=>x===''||x==null?null:decimalBani(x);
export function catalogInput(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||!Object.keys(b).every(k=>['client','revision','name','sku','net','tax','confirm'].includes(k))||b.confirm!==true)throw Error('Confirmă salvarea poziției.');
 const name=clean(b.name,180),sku=b.sku===''||b.sku==null?null:clean(b.sku,64);
 if(!name||!key(name)||((b.sku!==''&&b.sku!=null)&&(!sku||!key(sku))))throw Error('Denumire 1–180 caractere, cod opțional maximum 64.');
 return {name,name_key:key(name),sku,sku_key:sku?key(sku):null,net:optionalAmount(b.net),tax:optionalAmount(b.tax)};
}
const projection=r=>({id:r.id,client_id:r.client_id,name:r.name,sku:r.sku,net:r.net,tax:r.tax,revision:r.revision,created_at:r.created_at,updated_at:r.updated_at,archived_at:r.archived_at});
export async function handleCommercialCatalog(req,env,u,h){
 const url=new URL(req.url),base='/api/commercial-catalog',p=url.pathname,m=req.method;
 if(p!==base&&!p.startsWith(base+'/'))return null;h.accountant(u);
 const match=p.match(/^\/api\/commercial-catalog\/([a-f0-9-]{36})(\/archive)?$/),id=match?.[1],archive=!!match?.[2];
 if(p!==base&&!id)throw h.err(404,'Poziție inexistentă.');
 const keys=[...url.searchParams.keys()];
 if(p===base&&m==='GET'){
 const client=url.searchParams.get('client');h.ok(keys.length===1&&keys[0]==='client'&&client,'Alege firma.');await h.checkClient(env,u,client);
 return h.json({items:(await h.all(env,'SELECT * FROM commercial_catalog WHERE workspace_id=? AND client_id=? ORDER BY archived_at IS NOT NULL,name_key,id LIMIT 100',u.workspace_id,client)).map(projection),limit:CATALOG_LIMIT});
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 if(!((p===base&&m==='POST')||(id&&!archive&&m==='PATCH')||(id&&archive&&m==='POST')))throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,4096),revision=h.uuid();
 let row;if(id){row=await h.first(env,'SELECT * FROM commercial_catalog WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!row)throw h.err(404,'Poziție inexistentă.');if(row.archived_at||b?.revision!==row.revision)throw h.err(409,'Poziția a fost modificată sau arhivată. Reîncarcă lista.');}
 const audit=(action,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,target);
 try{
 if(archive){
 h.ok(b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>['revision','confirm'].includes(k))&&b.confirm===true,'Confirmă arhivarea.');
 await env.DB.batch([h.sql(env,'UPDATE commercial_catalog SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL',revision,id,u.workspace_id,row.revision),audit('catalog.archived',id)]);
 }else{
 let input;try{input=catalogInput(b)}catch(e){throw h.err(400,e.message)}
 const values=[input.name,input.name_key,input.sku,input.sku_key,input.net,input.tax,revision];
 if(id){
 h.ok(!Object.hasOwn(b,'client'),'Firma unei poziții nu se poate schimba.');
 await env.DB.batch([h.sql(env,'UPDATE commercial_catalog SET name=?,name_key=?,sku=?,sku_key=?,net=?,tax=?,revision=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL',...values,id,u.workspace_id,row.revision),audit('catalog.updated',id)]);
 }else{
 h.ok(typeof b.client==='string'&&!Object.hasOwn(b,'revision'),'Alege firma.');const c=await h.checkClient(env,u,b.client),newId=h.uuid();
 await env.DB.batch([h.sql(env,'INSERT INTO commercial_catalog(id,workspace_id,client_id,created_by,name,name_key,sku,sku_key,net,tax,revision) VALUES(?,?,?,?,?,?,?,?,?,?,?)',newId,u.workspace_id,c.id,u.id,...values),audit('catalog.created',newId)]);
 return h.json({item:projection(await h.first(env,'SELECT * FROM commercial_catalog WHERE id=? AND workspace_id=?',newId,u.workspace_id))},201);
 }
 }
 }catch(e){
 const msg=String(e.message);if(msg.includes('commercial_catalog_limit'))throw h.err(409,'Maximum 100 de poziții per firmă, inclusiv arhivate.');
 if(msg.includes('UNIQUE constraint failed: commercial_catalog.workspace_id, commercial_catalog.client_id, commercial_catalog.name_key'))throw h.err(409,'Denumirea există deja, inclusiv printre pozițiile arhivate.');
 if(msg.includes('UNIQUE constraint failed: commercial_catalog.workspace_id, commercial_catalog.client_id, commercial_catalog.sku_key'))throw h.err(409,'Codul există deja, inclusiv printre pozițiile arhivate.');throw e;
 }
 const current=await h.first(env,'SELECT * FROM commercial_catalog WHERE id=? AND workspace_id=?',id,u.workspace_id);
 if(current?.revision!==revision)throw h.err(409,'Poziția a fost modificată între timp. Reîncarcă lista.');
 return h.json({item:projection(current)});
}
