import {readBoundedJSON} from './request-limits.js';
export const STOCK_UNITS=['buc','kg','l','m','m²','m³','set','cutie'];
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const fields=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&b.confirm===true&&Object.keys(b).every(k=>keys.includes(k));
export function quantityMilli(x){
 if(typeof x!=='string'||/^\d{1,6}([.,]\d{1,3})?$/.exec(x)?.[0]!==x)throw Error('Cantitate nevalidă: maximum 6 cifre și 3 zecimale.');
 const [whole,frac='']=x.split(/[.,]/);return Number(whole)*1000+Number(frac.padEnd(3,'0'));
}
export function stockProjection(products,locations,moves){
 if(products.length>100||locations.length>20||moves.length>1000)throw Error('Limita registrului a fost depășită.');
 const balances=new Map(),p=new Map(products.map(x=>[x.id,x])),l=new Set(locations.map(x=>x.id)),reversed=new Set(moves.filter(x=>x.reversal_of).map(x=>x.reversal_of));
 for(const m of moves){
  if(!p.has(m.product_id)||!Number.isSafeInteger(m.quantity)||m.quantity<=0||m.from_location&&(!l.has(m.from_location)||m.from_location===m.to_location)||m.to_location&&!l.has(m.to_location)||!m.from_location&&!m.to_location)throw Error('Registru de stoc nevalid.');
  for(const [loc,delta] of [[m.from_location,-m.quantity],[m.to_location,m.quantity]])if(loc){const k=m.product_id+':'+loc,v=(balances.get(k)||0)+delta;if(v<0||!Number.isSafeInteger(v))throw Error('Stoc nevalid.');balances.set(k,v);}
 }
 const items=products.map(x=>{const levels=locations.map(loc=>({location_id:loc.id,quantity:balances.get(x.id+':'+loc.id)||0})),quantity=levels.reduce((a,b)=>a+b.quantity,0);return {...x,quantity,low:x.minimum>0&&quantity<=x.minimum,levels}});
 return {items,locations,moves:moves.map(m=>({...m,state:m.reversal_of?'correction':reversed.has(m.id)?'reversed':'active'})),revision:moves.at(-1)?.id||'',originals:moves.filter(m=>!m.reversal_of).length};
}
export async function handleStockWork(req,env,u,h){
 const url=new URL(req.url),base='/api/stock-work',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;h.accountant(u);
 const keys=[...url.searchParams.keys()];
 if(p===base&&m==='GET'){
  const client=url.searchParams.get('client');h.ok(keys.length===1&&client,'Alege firma.');await h.checkClient(env,u,client);
  const scope=[u.workspace_id,client];
  const moves=await h.all(env,'SELECT id,ordinal,product_id,from_location,to_location,quantity,description,reversal_of,created_at FROM stock_moves WHERE workspace_id=? AND client_id=? ORDER BY ordinal LIMIT 1001',...scope);
  const products=await h.all(env,'SELECT id,name,sku,unit,minimum FROM stock_products WHERE workspace_id=? AND client_id=? ORDER BY sku_key LIMIT 101',...scope);
  const locations=await h.all(env,'SELECT id,name FROM stock_locations WHERE workspace_id=? AND client_id=? ORDER BY name_key LIMIT 21',...scope);
  return h.json(stockProjection(products,locations,moves));
 }
 if(keys.length||m!=='POST'||!['product','location','move','reverse'].some(a=>p===base+'/'+a))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'stock-work-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096),action=p.slice(base.length+1),id=h.uuid();
 h.ok(typeof b?.client==='string'&&b.confirm===true,'Confirmă firma și operațiunea.');
 await h.checkClient(env,u,b.client);const scope=[u.workspace_id,b.client];
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 const audit=(event)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,id);
 const amount=x=>{try{return quantityMilli(x)}catch(e){throw h.err(400,e.message)}};
 let stmt,table,event;
 if(action==='product'){
  const name=clean(b.name,120),sku=clean(b.sku,48);h.ok(fields(b,['client','name','sku','unit','minimum','confirm'])&&name&&sku&&key(sku)&&STOCK_UNITS.includes(b.unit),'Completează denumirea, codul unic și unitatea.');
  stmt=h.sql(env,'INSERT INTO stock_products(id,workspace_id,client_id,name,sku,sku_key,unit,minimum) SELECT ?,?,?,?,?,?,?,? WHERE '+session,id,...scope,name,sku,key(sku),b.unit,amount(b.minimum),...sa);table='stock_products';event='stock.product_created';
 }else if(action==='location'){
  const name=clean(b.name,100);h.ok(fields(b,['client','name','confirm'])&&name&&key(name),'Completează denumirea gestiunii.');
  stmt=h.sql(env,'INSERT INTO stock_locations(id,workspace_id,client_id,name,name_key) SELECT ?,?,?,?,? WHERE '+session,id,...scope,name,key(name),...sa);table='stock_locations';event='stock.location_created';
 }else{
  h.ok(b.revision===''||uuid(b.revision),'Actualizează registrul.');
  let v;
  if(action==='move'){
   const from=b.from_location||null,to=b.to_location||null,description=clean(b.description,180);
   h.ok(fields(b,['client','revision','product_id','from_location','to_location','quantity','description','confirm'])&&uuid(b.product_id)&&(!from||uuid(from))&&(!to||uuid(to))&&(from||to)&&from!==to&&description,'Alege produsul, gestiunea sursă/destinație diferită și explicația.');
   const quantity=amount(b.quantity);h.ok(quantity>0,'Cantitatea trebuie să fie pozitivă.');
   v={product_id:b.product_id,from_location:from,to_location:to,quantity,description,reversal_of:null};
  }else{
   h.ok(fields(b,['client','revision','entry','reason','confirm'])&&uuid(b.entry)&&clean(b.reason,180),'Confirmă corecția și motivul.');
   const s=await h.first(env,'SELECT * FROM stock_moves WHERE id=? AND workspace_id=? AND client_id=? AND reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM stock_moves r WHERE r.reversal_of=stock_moves.id)',b.entry,...scope);
   if(!s)throw h.err(409,'Mișcarea nu este disponibilă pentru corecție.');
   v={product_id:s.product_id,from_location:s.to_location,to_location:s.from_location,quantity:s.quantity,description:b.reason.trim(),reversal_of:s.id};
  }
  stmt=h.sql(env,`INSERT INTO stock_moves(id,workspace_id,client_id,ordinal,product_id,from_location,to_location,quantity,description,reversal_of,created_by)
   SELECT ?,?,?,coalesce((SELECT max(ordinal) FROM stock_moves WHERE workspace_id=? AND client_id=?),0)+1,?,?,?,?,?,?,?
   WHERE coalesce((SELECT id FROM stock_moves WHERE workspace_id=? AND client_id=? ORDER BY ordinal DESC LIMIT 1),'')=? AND `+session,
   id,...scope,...scope,v.product_id,v.from_location,v.to_location,v.quantity,v.description,v.reversal_of,u.id,...scope,b.revision,...sa);
  table='stock_moves';event=action==='reverse'?'stock.corrected':'stock.move_added';
 }
 try{await env.DB.batch([stmt,audit(event)]);}catch(e){if(/stock_(product_guard|location_guard|move_guard)|UNIQUE constraint failed: stock_|CHECK constraint failed: ordinal/.test(e.message))throw h.err(409,'Stoc insuficient, articol/gestiune nevalidă, cod duplicat sau limită atinsă. Actualizează registrul.');throw e}
 if(!await h.first(env,'SELECT id FROM '+table+' WHERE id=? AND workspace_id=? AND client_id=?',id,...scope))throw h.err(409,'Registrul sau sesiunea s-a modificat. Actualizează lista.');
 return h.json({id},201);
}
