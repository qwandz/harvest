import {readBoundedJSON} from './request-limits.js';
import {quantityMilli,stockProjection} from './stock-work.js';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
const revision=v=>v===''||uuid(v);
const strict=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
const clean=x=>typeof x==='string'&&x.length<=120&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
export const replenishmentQty=m=>String(Math.floor(m/1000))+(m%1000?'.'+String(m%1000).padStart(3,'0').replace(/0+$/,''):'');
export function replenishmentCandidates(products,locations,moves){
 const stock=stockProjection(products,locations,moves);
 return {stock_revision:stock.revision,product_count:products.length,location_count:locations.length,items:stock.items.filter(p=>p.quantity<p.minimum).map(p=>({product_id:p.id,name:p.name,sku:p.sku,unit:p.unit,actual:p.quantity,minimum:p.minimum,shortfall:p.minimum-p.quantity}))};
}
export function validateReplenishmentLines(lines,items){
 if(!Array.isArray(lines)||lines.length>100)throw Error('Maximum 100 de articole.');
 const seen=new Set(),byId=new Map(items.map(i=>[i.product_id,i]));
 return lines.map(line=>{
  if(!strict(line,['product_id','quantity','supplier'])||!uuid(line.product_id)||seen.has(line.product_id)||!byId.has(line.product_id))throw Error('Articol duplicat sau fără deficit curent.');
  seen.add(line.product_id);
  const quantity=quantityMilli(line.quantity),supplier=clean(line.supplier??'');
  if(quantity<=0||supplier===null)throw Error('Cantitate pozitivă și furnizor opțional (maximum 120 caractere).');
  return {...byId.get(line.product_id),planned:quantity,supplier};
 });
}
const csvCell=v=>'"'+String(v??'').replace(/^[\s\uFEFF]*[=+\-@]/,m=>"'"+m).replace(/"/g,'""')+'"';
export function replenishmentCSV(draft){
 return '\uFEFF'+[['Stare plan intern','Cod','Produs','UM','Stoc actual','Minim','Deficit','Cantitate planificată','Furnizor declarat'],...draft.lines.map(r=>[draft.state,r.sku,r.name,r.unit,replenishmentQty(r.actual),replenishmentQty(r.minimum),replenishmentQty(r.shortfall),replenishmentQty(r.planned),r.supplier])].map(r=>r.map(csvCell).join(';')).join('\r\n')+'\r\n';
}
// One SQL statement gives a consistent read of all immutable source tables and draft.
async function readSnapshot(env,h,scope){
 const s=await h.first(env,`SELECT
 (SELECT json_group_array(json_object('id',id,'name',name,'sku',sku,'unit',unit,'minimum',minimum)) FROM (SELECT * FROM stock_products WHERE workspace_id=? AND client_id=? ORDER BY sku_key LIMIT 101)) AS products,
 (SELECT json_group_array(json_object('id',id,'name',name)) FROM (SELECT * FROM stock_locations WHERE workspace_id=? AND client_id=? LIMIT 21)) AS locations,
 (SELECT json_group_array(json_object('id',id,'ordinal',ordinal,'product_id',product_id,'from_location',from_location,'to_location',to_location,'quantity',quantity,'reversal_of',reversal_of)) FROM (SELECT * FROM stock_moves WHERE workspace_id=? AND client_id=? ORDER BY ordinal LIMIT 1001)) AS moves,
 (SELECT json_object('revision',revision,'stock_revision',stock_revision,'product_count',product_count,'location_count',location_count,'state',state,'lines',json(lines_json),'updated_at',updated_at) FROM stock_replenishment WHERE workspace_id=? AND client_id=?) AS draft`,...scope,...scope,...scope,...scope);
 const current=replenishmentCandidates(JSON.parse(s.products),JSON.parse(s.locations),JSON.parse(s.moves));
 const draft=JSON.parse(s.draft||'null');
 return {...current,draft,draft_stale:!!draft&&(draft.stock_revision!==current.stock_revision||draft.product_count!==current.product_count||draft.location_count!==current.location_count)};
}
export async function handleStockReplenishment(req,env,u,h){
 const url=new URL(req.url),base='/api/stock-replenishment';
 if(url.pathname!==base)return null;
 if(!u)throw h.err(401,'Autentificare necesară.');
 h.accountant(u);
 if(req.method==='GET'){
  const client=url.searchParams.get('client');h.ok([...url.searchParams.keys()].length===1&&uuid(client),'Alege firma.');
  await h.checkClient(env,u,client);
  return h.json(await readSnapshot(env,h,[u.workspace_id,client]));
 }
 if(req.method!=='POST'||url.search)throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'stock-replenishment-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,32000);
 h.ok(strict(b,['client','revision','stock_revision','product_count','location_count','state','lines','confirm'])&&uuid(b.client)&&revision(b.revision)&&revision(b.stock_revision)&&Number.isInteger(b.product_count)&&b.product_count>=0&&b.product_count<=100&&Number.isInteger(b.location_count)&&b.location_count>=0&&b.location_count<=20&&['draft','reviewed'].includes(b.state)&&b.confirm===true,'Confirmă firma și planul intern.');
 await h.checkClient(env,u,b.client);
 const scope=[u.workspace_id,b.client],s=await readSnapshot(env,h,scope);
 if((s.draft?.revision||'')!==b.revision||s.stock_revision!==b.stock_revision||s.product_count!==b.product_count||s.location_count!==b.location_count)throw h.err(409,'Planul sau stocul s-a modificat. Actualizează și verifică din nou.');
 let lines;try{lines=validateReplenishmentLines(b.lines,s.items)}catch(e){throw h.err(400,e.message)}
 h.ok(b.state==='draft'||lines.length>0,'Selectează articole pentru verificare.');
 const id=h.uuid(),serialized=JSON.stringify(lines);h.ok(serialized.length<=32000,'Plan prea mare.');
 const token=h.tokenFrom(req);if(!token)throw h.err(401,'Autentificare necesară.');
 const stmt=h.sql(env,`INSERT INTO stock_replenishment(workspace_id,client_id,revision,stock_revision,product_count,location_count,state,lines_json,updated_by)
 SELECT ?,?,?,?,?,?,?,?,?
 WHERE EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?)
 AND EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))
 AND COALESCE((SELECT revision FROM stock_replenishment WHERE workspace_id=? AND client_id=?),'')=?
 AND COALESCE((SELECT id FROM stock_moves WHERE workspace_id=? AND client_id=? ORDER BY ordinal DESC LIMIT 1),'')=?
 AND (SELECT count(*) FROM stock_products WHERE workspace_id=? AND client_id=?)=?
 AND (SELECT count(*) FROM stock_locations WHERE workspace_id=? AND client_id=?)=?
 ON CONFLICT(workspace_id,client_id) DO UPDATE SET revision=excluded.revision,stock_revision=excluded.stock_revision,product_count=excluded.product_count,location_count=excluded.location_count,state=excluded.state,lines_json=excluded.lines_json,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP`,...scope,id,b.stock_revision,b.product_count,b.location_count,b.state,serialized,u.id,...scope,await h.sha(token),u.id,h.now(),u.workspace_id,...scope,b.revision,...scope,b.stock_revision,...scope,b.product_count,...scope,b.location_count);
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,'stock.replenishment_saved',b.client);
 const result=await env.DB.batch([stmt,audit]);
 if(result[0]?.meta?.changes!==1)throw h.err(409,'Planul, stocul sau sesiunea s-a modificat. Actualizează lista.');
 return h.json({revision:id},200);
}
