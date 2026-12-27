import {commercialPrint} from './commercial-print.js';
import {readBoundedJSON} from './request-limits.js';
export const COMMERCIAL_LIMITS={drafts:50,lines:20};
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f]/.test(x)?x.trim():null;
export function decimalBani(v){
 if(typeof v!=='string'||!/^(0|[1-9]\d{0,7})([.,]\d{1,2})?$/.test(v))throw Error('Sume RON pozitive sau zero, maximum 8 cifre întregi și 2 zecimale.');
 const [whole,dec='']=v.replace(',','.').split('.');return Number(whole)*100+Number(dec.padEnd(2,'0'));
}
function draftInput(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||!Object.keys(b).every(k=>['client','revision','title','recipient','lines','confirm'].includes(k))||b.confirm!==true)throw Error('Confirmă salvarea ciornei.');
 const title=clean(b.title,120),recipient=clean(b.recipient,180);
 if(!title||!recipient||!Array.isArray(b.lines)||b.lines.length<1||b.lines.length>COMMERCIAL_LIMITS.lines)throw Error('Completează titlul, destinatarul și 1–20 poziții.');
 const lines=b.lines.map(l=>{if(!l||typeof l!=='object'||Array.isArray(l)||Object.keys(l).some(k=>!['description','net','tax'].includes(k)))throw Error('Poziție invalidă.');const description=clean(l.description,180);if(!description)throw Error('Completează descrierea fiecărei poziții.');return {description,net:decimalBani(l.net),tax:decimalBani(l.tax)};});
 return {title,recipient,lines};
}
function projection(row){
 const lines=JSON.parse(row.lines);let net=0,tax=0;
 for(const l of lines){net+=l.net;tax+=l.tax;}
 return {id:row.id,client_id:row.client_id,title:row.title,recipient:row.recipient,lines,revision:row.revision,created_at:row.created_at,updated_at:row.updated_at,archived_at:row.archived_at,totals:{net,tax,gross:net+tax}};
}
export async function handleCommercialDrafts(req,env,u,h){
 const url=new URL(req.url),base='/api/commercial-drafts',p=url.pathname,m=req.method;
 if(p!==base&&!p.startsWith(base+'/'))return null;h.accountant(u);
 const printable=p.match(/^\/api\/commercial-drafts\/([a-f0-9-]{36})\/print$/);if(printable)return commercialPrint(req,env,u,h,printable[1]);
 const match=p.match(/^\/api\/commercial-drafts\/([a-f0-9-]{36})(\/archive)?$/),id=match?.[1],archive=!!match?.[2];
 if(p!==base&&!id)throw h.err(404,'Ciornă inexistentă.');
 const keys=[...url.searchParams.keys()];
 if(p===base&&m==='GET'){
  const client=url.searchParams.get('client');
  h.ok(keys.length===1&&keys[0]==='client'&&client,'Alege firma.');await h.checkClient(env,u,client);
  const rows=await h.all(env,'SELECT * FROM commercial_drafts WHERE workspace_id=? AND client_id=? ORDER BY created_at DESC,id DESC LIMIT 50',u.workspace_id,client);
  return h.json({drafts:rows.map(projection),limits:COMMERCIAL_LIMITS});
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 if(!((p===base&&m==='POST')||(id&&!archive&&m==='PATCH')||(id&&archive&&m==='POST')))throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,16_384),revision=h.uuid();
 let row;if(id){row=await h.first(env,'SELECT * FROM commercial_drafts WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!row)throw h.err(404,'Ciornă inexistentă.');if(row.archived_at||b?.revision!==row.revision)throw h.err(409,'Ciorna a fost modificată sau arhivată. Reîncarcă lista.');}
 const audit=(action,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,target);
 if(archive){
  h.ok(b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>['revision','confirm'].includes(k))&&b.confirm===true,'Confirmă arhivarea.');
  await env.DB.batch([h.sql(env,'UPDATE commercial_drafts SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL',revision,id,u.workspace_id,row.revision),audit('commercial.archived',id)]);
 }else{
  let input;try{input=draftInput(b)}catch(e){throw h.err(400,e.message)}
  if(id){
   h.ok(!Object.hasOwn(b,'client'),'Firma unei ciorne nu se poate schimba.');
   await env.DB.batch([h.sql(env,'UPDATE commercial_drafts SET title=?,recipient=?,lines=?,revision=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL',input.title,input.recipient,JSON.stringify(input.lines),revision,id,u.workspace_id,row.revision),audit('commercial.updated',id)]);
  }else{
   h.ok(typeof b.client==='string'&&!Object.hasOwn(b,'revision'),'Alege firma.');const c=await h.checkClient(env,u,b.client),newId=h.uuid();
   try{await env.DB.batch([h.sql(env,'INSERT INTO commercial_drafts(id,workspace_id,client_id,created_by,title,recipient,lines,revision) VALUES(?,?,?,?,?,?,?,?)',newId,u.workspace_id,c.id,u.id,input.title,input.recipient,JSON.stringify(input.lines),revision),audit('commercial.created',newId)]);}catch(e){if(String(e.message).includes('commercial_draft_limit'))throw h.err(409,'Maximum 50 de ciorne per firmă, inclusiv arhivate.');throw e}
   return h.json({draft:projection(await h.first(env,'SELECT * FROM commercial_drafts WHERE id=? AND workspace_id=?',newId,u.workspace_id))},201);
  }
 }
 const current=await h.first(env,'SELECT * FROM commercial_drafts WHERE id=? AND workspace_id=?',id,u.workspace_id);
 if(current?.revision!==revision)throw h.err(409,'Ciorna a fost modificată între timp. Reîncarcă lista.');
 return h.json({draft:projection(current)});
}
