import {readBoundedJSON} from './request-limits.js';
export const SORTED_SAMPLE=Object.freeze([Object.freeze({sku:'DEMO-001',name:'Sample carton',on_hand:12}),Object.freeze({sku:'DEMO-002',name:'Sample tape',on_hand:5})]);
const clean=(v,max)=>typeof v==='string'&&v.length>=1&&v.length<=max&&v.trim()===v&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v);
const key=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===keys.length&&keys.every(k=>Object.hasOwn(o,k));
const codePattern=/^hc_pair_[a-f0-9]{64}$/, tokenPattern=/^hc_link_[a-f0-9]{64}$/;
export function snapshotInput(b,now){
 if(!key(b,['mode','captured_at','rows','confirm'])||b.confirm!==true||!['sample','stock'].includes(b.mode)||typeof b.captured_at!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(b.captured_at)||!Array.isArray(b.rows)||b.rows.length<1||b.rows.length>200)throw Error('Instantaneu invalid.');
 const date=Date.parse(b.captured_at);if(!Number.isFinite(date)||new Date(date).toISOString()!==b.captured_at||date>now*1000+60000||date<now*1000-900000)throw Error('Previzualizarea a expirat. Repetă verificarea.');
 const unique=new Set();const rows=b.rows.map(r=>{
  if(!key(r,['sku','name','on_hand'])||!clean(r.sku,120)||!clean(r.name,160)||!Number.isSafeInteger(r.on_hand)||r.on_hand<0||r.on_hand>999999999||unique.has(r.sku))throw Error('Articol sau cantitate nevalidă.');
  unique.add(r.sku);return {sku:r.sku,name:r.name,on_hand:r.on_hand};
 });
 if(b.mode==='sample'&&JSON.stringify(rows)!==JSON.stringify(SORTED_SAMPLE))throw Error('Pilotul acceptă doar exemplul fictiv fix.');
 return {mode:b.mode,captured_at:b.captured_at,rows};
}
const session="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const ownerValid="EXISTS(SELECT 1 FROM users o WHERE o.id=l.owner_id AND o.workspace_id=l.workspace_id AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const realReady=(env,row)=>env.HARVEST_SORTED_REAL_SYNC_ENABLED==='true'&&row.access_mode!=='pilot';
const identity=(env,r)=>({connection_id:r.id,company:{id:r.client_id,name:r.name,cui:r.cui},country:'RO',scope:'stock-snapshot:submit',real_enabled:realReady(env,r),expires:r.token_expires||r.code_expires});
export async function handleSortedCabinet(req,env,u,h){
 const url=new URL(req.url),base='/api/sorted-cabinet',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;h.accountant(u);
 if(p===base&&m==='GET'){
  const client=url.searchParams.get('client');h.ok([...url.searchParams.keys()].length===1&&client,'Alege firma.');await h.checkClient(env,u,client);
  const link=await h.first(env,'SELECT id,state,code_expires,token_expires FROM sorted_bridge_links WHERE workspace_id=? AND client_id=?',u.workspace_id,client);
  const rows=await h.all(env,'SELECT id,mode,captured_at,rows_json,created_at FROM sorted_bridge_snapshots WHERE workspace_id=? AND client_id=? ORDER BY created_at DESC,id DESC LIMIT 20',u.workspace_id,client);
  return h.json({link:link?{...link,state:link.state==='connected'&&link.token_expires<=h.now()||link.state==='pending'&&link.code_expires<=h.now()?'expired':link.state}:null,snapshots:rows.map(({rows_json,...r})=>({...r,rows:JSON.parse(rows_json)})),real_enabled:realReady(env,u)});
 }
 if(url.search||m!=='POST'||!['issue','revoke'].some(x=>p===base+'/'+x))throw h.err(405,'Metodă nepermisă.');
 if(p.endsWith('/issue'))await h.limit(req,env,'sorted-cabinet-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,2048);h.ok(key(b,['client','confirm'])&&b.confirm===true&&typeof b.client==='string','Alege și confirmă firma.');await h.checkClient(env,u,b.client);
 const args=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id],old=await h.first(env,'SELECT id,state,token_expires FROM sorted_bridge_links WHERE workspace_id=? AND client_id=?',u.workspace_id,b.client);
 const audit=(action,id)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,id);
 if(p.endsWith('/revoke')){
  if(!old)return h.json({ok:true});
  await env.DB.batch([h.sql(env,"UPDATE sorted_bridge_links SET state='revoked',code_hash=NULL,token_hash=NULL,code_expires=0,token_expires=0 WHERE id=? AND workspace_id=? AND client_id=? AND state!='revoked' AND "+session,old.id,u.workspace_id,b.client,...args),audit('sorted.revoked',old.id)]);
  const r=await h.first(env,'SELECT state FROM sorted_bridge_links WHERE id=?',old.id);if(r?.state!=='revoked')throw h.err(409,'Conexiunea s-a modificat. Reîncarcă.');
  return h.json({ok:true});
 }
 if(old?.state==='connected'&&old.token_expires>h.now())throw h.err(409,'Revocă întâi conexiunea activă.');
 const id=h.uuid(),code='hc_pair_'+h.rand(),expires=h.now()+900;
 await env.DB.batch([h.sql(env,`INSERT INTO sorted_bridge_links(id,workspace_id,client_id,owner_id,code_hash,code_expires,state)
 SELECT ?,?,?,?,?,?,'pending' WHERE `+session+` ON CONFLICT(workspace_id,client_id) DO UPDATE SET id=excluded.id,owner_id=excluded.owner_id,code_hash=excluded.code_hash,code_expires=excluded.code_expires,token_hash=NULL,token_expires=0,state='pending',created_at=CURRENT_TIMESTAMP WHERE sorted_bridge_links.state!='connected' OR sorted_bridge_links.token_expires<=?`,
 id,u.workspace_id,b.client,u.id,await h.sha(code),expires,...args,h.now()),audit('sorted.code_issued',id)]);
 if(!await h.first(env,'SELECT id FROM sorted_bridge_links WHERE id=? AND workspace_id=? AND state=\'pending\'',id,u.workspace_id))throw h.err(409,'Sesiunea sau conexiunea s-a modificat.');
 return h.json({code,expires},201);
}
// A distinct machine-to-machine namespace. Cookie sessions and cross-origin browsers
// are never accepted here. Only the scoped one-time pairing code or bearer is valid.
export async function handleSortedBridge(req,env,h){
 const url=new URL(req.url),base='/api/sorted-bridge/v1/',p=url.pathname;if(!p.startsWith(base))return null;
 const action=p.slice(base.length);
 if(req.method!=='POST'||url.search||!['inspect','claim','status','snapshot','disconnect'].includes(action))throw h.err(405,'Metodă nepermisă.');
 if(req.headers.has('Cookie')||req.headers.has('Origin'))throw h.err(403,'Server API numai pentru conexiuni autorizate.');
 const credential=req.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1]||'';
 const pair=action==='inspect'||action==='claim';
 if(!(pair?codePattern:tokenPattern).test(credential))throw h.err(401,'Conexiune neautorizată.');
 await h.limit(req,env,'sorted-bridge-'+(pair?'pair':'access'));
 const hash=await h.sha(credential),clock=h.now();
 const select=`SELECT l.id,l.workspace_id,l.client_id,l.owner_id,l.code_expires,l.token_expires,c.name,c.cui,w.access_mode FROM sorted_bridge_links l JOIN clients c ON c.id=l.client_id AND c.workspace_id=l.workspace_id JOIN workspaces w ON w.id=l.workspace_id WHERE `;
 const condition=(pair?"l.code_hash=? AND l.code_expires>? AND l.state='pending'":"l.token_hash=? AND l.token_expires>? AND l.state='connected'")+" AND "+ownerValid;
 const r=await h.first(env,select+condition,hash,clock);if(!r)throw h.err(401,'Conexiune expirată sau revocată.');
 const b=await readBoundedJSON(req,h.err,action==='snapshot'?64000:2048);
 if(action==='inspect'||action==='status'){h.ok(key(b,[]),'Cerere nevalidă.');return h.json(identity(env,r))}
 const audit=(event,id)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),r.workspace_id,r.owner_id,event,id);
 if(action==='claim'){
  h.ok(key(b,['connection_id','token','confirm'])&&b.connection_id===r.id&&b.confirm===true&&tokenPattern.test(b.token),'Confirmă conexiunea firmei.');
  const expires=clock+90*86400,tokenHash=await h.sha(b.token);
  await env.DB.batch([h.sql(env,"UPDATE sorted_bridge_links AS l SET state='connected',code_hash=NULL,code_expires=0,token_hash=?,token_expires=? WHERE id=? AND "+condition,tokenHash,expires,r.id,hash,clock),audit('sorted.connected',r.id)]);
  if(!await h.first(env,"SELECT id FROM sorted_bridge_links WHERE id=? AND token_hash=? AND state='connected'",r.id,tokenHash))throw h.err(409,'Codul a fost deja folosit.');
  return h.json(identity(env,{...r,token_expires:expires}),201);
 }
 if(action==='disconnect'){
  h.ok(key(b,['confirm'])&&b.confirm===true,'Confirmă deconectarea.');
  await env.DB.batch([h.sql(env,"UPDATE sorted_bridge_links AS l SET state='revoked',token_hash=NULL,token_expires=0 WHERE id=? AND "+condition,r.id,hash,clock),audit('sorted.revoked',r.id)]);
  return h.json({ok:true});
 }
 let snapshot;try{snapshot=snapshotInput(b,clock)}catch(e){throw h.err(400,e.message)}
 if(snapshot.mode==='stock'&&!realReady(env,r))throw h.err(403,'Transferul de stoc real nu este activat. Utilizează exemplul fictiv.');
 const digest=await h.sha(JSON.stringify(snapshot)),id=h.uuid(),prior=await h.first(env,'SELECT id FROM sorted_bridge_snapshots WHERE workspace_id=? AND client_id=? AND digest=?',r.workspace_id,r.client_id,digest);
 if(prior)return h.json({id:prior.id,duplicate:true});
 try{await env.DB.batch([h.sql(env,`INSERT INTO sorted_bridge_snapshots(id,workspace_id,client_id,digest,mode,captured_at,rows_json)
 SELECT ?,l.workspace_id,l.client_id,?,?,?,? FROM sorted_bridge_links l JOIN workspaces w ON w.id=l.workspace_id WHERE l.id=? AND `+condition+" AND (?='sample' OR (?='true' AND w.access_mode!='pilot'))",id,digest,snapshot.mode,snapshot.captured_at,JSON.stringify(snapshot.rows),r.id,hash,clock,snapshot.mode,env.HARVEST_SORTED_REAL_SYNC_ENABLED||'',),audit('sorted.snapshot_received',id)]);}
 catch(e){const duplicate=await h.first(env,'SELECT id FROM sorted_bridge_snapshots WHERE workspace_id=? AND client_id=? AND digest=?',r.workspace_id,r.client_id,digest);if(duplicate)return h.json({id:duplicate.id,duplicate:true});if(String(e.message).includes('sorted_snapshot_guard'))throw h.err(409,'Limita de 20 de instantanee a fost atinsă.');throw e}
 if(!await h.first(env,'SELECT id FROM sorted_bridge_snapshots WHERE id=? AND workspace_id=?',id,r.workspace_id))throw h.err(409,'Conexiunea s-a modificat.');
 return h.json({id,duplicate:false},201);
}
