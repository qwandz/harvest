import {readBoundedJSON} from './request-limits.js';

export const STOCK_COUNT_LIMITS=Object.freeze({lines:100,sessions:1000,page:25,versions:50});
const base='/api/stock-counts',states=['draft','reviewed','cancelled'];
const uuid=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const fields=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const clean=x=>typeof x==='string'&&x.trim().length>0&&x.length<=180&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x);
export function countQuantityMilli(v){
 const m=typeof v==='string'&&/^(\d{1,9})(?:[.,](\d{1,3}))?$/.exec(v);
 if(!m||m[0]!==v)throw Error('Cantitate nevalidă: maximum 9 cifre și 3 zecimale.');
 return Number(m[1])*1000+Number((m[2]||'').padEnd(3,'0'));
}
const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const latest="coalesce((SELECT id FROM stock_moves WHERE workspace_id=s.workspace_id AND client_id=s.client_id ORDER BY ordinal DESC LIMIT 1),'')";
const select="s.id,s.client_id,c.name AS client_name,s.location_id,s.location_name,s.stock_revision,s.state,s.revision,s.created_at,s.updated_at,("+latest+"<>s.stock_revision) AS stock_changed,(SELECT count(*) FROM stock_moves m WHERE m.count_id=s.id AND m.reversal_of IS NULL) AS posted";
const from=" FROM stock_counts s JOIN clients c ON c.id=s.client_id AND c.workspace_id=s.workspace_id";
function project(r){
 const {snapshot,actual,...rest}=r,values=JSON.parse(actual);
 return {...rest,stock_changed:!!rest.stock_changed,lines:JSON.parse(snapshot).map(l=>{
  const actual_milli=Object.hasOwn(values,l.product_id)?values[l.product_id]:null;
  return {...l,actual_milli,difference_milli:actual_milli===null?null:actual_milli-l.expected_milli};
 })};
}
async function detail(env,u,h,id){
 const r=await h.first(env,'SELECT '+select+',s.snapshot,s.actual'+from+' WHERE s.id=? AND s.workspace_id=?',id,u.workspace_id);
 if(!r)throw h.err(404,'Numerotare inexistentă.');return project(r);
}
async function write(env,h,stmts){
 try{await env.DB.batch(stmts)}catch(e){if(/stock_count_guard|stock_count_immutable|UNIQUE constraint failed: stock_count|CHECK constraint failed:.*snapshot/.test(String(e.message)))throw h.err(409,'Inventarierea de lucru, stocul sau revizia nu mai este disponibilă ori limita a fost atinsă.');throw e;}
}
export async function handleStockCounts(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,keys=[...q.keys()],limits=STOCK_COUNT_LIMITS;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(p===base&&m==='GET'){
  const client=q.get('client'),state=q.get('state')??'',pageText=q.get('page')??'0',page=Number(pageText);
  h.ok(typeof client==='string'&&client.length>0&&client.length<=80&&(!state||states.includes(state))&&/^\d{1,2}$/.test(pageText)&&page<40&&keys.every(k=>['client','state','page'].includes(k)&&q.getAll(k).length===1),'Alege firma și filtrul.');
  await h.checkClient(env,u,client);
  const rows=await h.all(env,'SELECT '+select+',json_array_length(s.snapshot) AS line_count,(SELECT count(*) FROM json_each(s.actual)) AS counted'+from+" WHERE s.workspace_id=? AND s.client_id=? AND (?='' OR s.state=?) ORDER BY s.created_at DESC,s.id LIMIT ? OFFSET ?",u.workspace_id,client,state,state,limits.page+1,page*limits.page);
  return h.json({sessions:rows.slice(0,limits.page).map(r=>({...r,stock_changed:!!r.stock_changed})),next:rows.length>limits.page?page+1:null,page,limits});
 }
 h.ok(keys.length===0,'Parametri nevalizi.');
 const match=p.match(/^\/api\/stock-counts\/([a-f0-9-]{36})(?:\/(review|cancel|history))?$/),id=match?.[1],suffix=match?.[2];
 if(p!==base&&!uuid(id))throw h.err(404,'Operațiune inexistentă.');
 if(id&&!suffix&&m==='GET')return h.json({session:await detail(env,u,h,id)});
 if(suffix==='history'&&m==='GET'){
  const item=await detail(env,u,h,id),rows=await h.all(env,'SELECT version_no,revision,state,actual,reason,changed_at FROM stock_count_versions WHERE count_id=? ORDER BY version_no DESC LIMIT 51',id);
  if(rows.length>limits.versions)throw h.err(409,'Istoric indisponibil.');
  return h.json({versions:rows.map(({actual,...r})=>({...r,actual:JSON.parse(actual)})),limit:limits.versions});
 }
 const create=p===base&&m==='POST',edit=id&&!suffix&&m==='PATCH',final=id&&['review','cancel'].includes(suffix)&&m==='POST';
 if(!create&&!edit&&!final)throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'stock-counts-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,24000),sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id],revision=h.uuid(),newId=id||h.uuid();
 let stmt,event;
 if(create){
  h.ok(fields(b,['client','location_id','product_ids','confirm'])&&b.confirm===true&&typeof b.client==='string'&&b.client.length>0&&b.client.length<=80&&uuid(b.location_id)&&Array.isArray(b.product_ids)&&b.product_ids.length>0&&b.product_ids.length<=limits.lines&&b.product_ids.every(uuid)&&new Set(b.product_ids).size===b.product_ids.length,'Confirmă firma, gestiunea și 1–100 produse existente, fără duplicate.');
  await h.checkClient(env,u,b.client);
  // Every expected value, product identity and movement revision is read in
  // one INSERT SELECT, in the same transaction as history and audit.
  const chosen=JSON.stringify(b.product_ids);
  stmt=h.sql(env,"INSERT INTO stock_counts(id,workspace_id,client_id,location_id,location_name,stock_revision,snapshot,revision,created_by,changed_by) SELECT ?,l.workspace_id,l.client_id,l.id,l.name,coalesce((SELECT id FROM stock_moves WHERE workspace_id=l.workspace_id AND client_id=l.client_id ORDER BY ordinal DESC LIMIT 1),''),(SELECT json_group_array(json_object('product_id',p.id,'name',p.name,'sku',p.sku,'unit',p.unit,'expected_milli',coalesce((SELECT sum(CASE WHEN m.to_location=l.id THEN m.quantity ELSE 0 END-CASE WHEN m.from_location=l.id THEN m.quantity ELSE 0 END) FROM stock_moves m WHERE m.workspace_id=l.workspace_id AND m.client_id=l.client_id AND m.product_id=p.id),0))) FROM stock_products p WHERE p.workspace_id=l.workspace_id AND p.client_id=l.client_id AND p.id IN (SELECT value FROM json_each(?))),?,?,? FROM stock_locations l WHERE l.id=? AND l.workspace_id=? AND l.client_id=? AND (SELECT count(*) FROM stock_products p WHERE p.workspace_id=l.workspace_id AND p.client_id=l.client_id AND p.id IN (SELECT value FROM json_each(?)))=? AND "+session,newId,chosen,revision,u.id,u.id,b.location_id,u.workspace_id,b.client,chosen,b.product_ids.length,...sa);event='stock_count.created';
 }else{
  h.ok(fields(b,edit?['revision','actual','reason','confirm']:['revision','reason','confirm'])&&b.confirm===true&&uuid(b.revision)&&clean(b.reason),'Confirmă revizia și motivul.');
  const item=await detail(env,u,h,id);
  if(item.state!=='draft'||item.revision!==b.revision)throw h.err(409,'Fișa este închisă sau revizia s-a schimbat.');
  if(edit){
   h.ok(Array.isArray(b.actual)&&b.actual.length===item.lines.length,'Trimite toate liniile; lasă cantitatea necompletată explicit.');
   const allowed=new Set(item.lines.map(l=>l.product_id)),values={};
   for(const a of b.actual){
    h.ok(fields(a,['product_id','quantity'])&&allowed.delete(a.product_id),'Produs nevalid sau duplicat.');
    if(a.quantity===null)continue;
    try{values[a.product_id]=countQuantityMilli(a.quantity)}catch(e){throw h.err(400,e.message)}
   }
   stmt=h.sql(env,'UPDATE stock_counts SET actual=?,revision=?,reason=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND state=\'draft\' AND '+session,JSON.stringify(values),revision,b.reason.trim(),u.id,id,u.workspace_id,b.revision,...sa);event='stock_count.saved';
  }else{
   if(suffix==='review'&&item.lines.some(l=>l.actual_milli===null))throw h.err(409,'Completează cantitatea faptică pentru fiecare produs înainte de verificare.');
   const state=suffix==='review'?'reviewed':'cancelled';
   stmt=h.sql(env,'UPDATE stock_counts SET state=?,revision=?,reason=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND state=\'draft\' AND '+session,state,revision,b.reason.trim(),u.id,id,u.workspace_id,b.revision,...sa);event='stock_count.'+state;
  }
 }
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,newId);
 await write(env,h,[stmt,audit]);
 const saved=await h.first(env,'SELECT revision FROM stock_counts WHERE id=? AND workspace_id=?',newId,u.workspace_id);
 if(!saved||saved.revision!==revision)throw h.err(409,'Gestiunea, produsele, sesiunea sau revizia s-au schimbat.');
 return h.json({session:await detail(env,u,h,newId)},create?201:200);
}
