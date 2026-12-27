import {readBoundedJSON} from './request-limits.js';
export const RECIPIENT_LIMIT=100;
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
export function recipientInput(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||!Object.keys(b).every(k=>['client','revision','name','reference','confirm'].includes(k))||b.confirm!==true)throw Error('Confirmă salvarea destinatarului.');
 const name=clean(b.name,120),reference=b.reference===''||b.reference==null?null:clean(b.reference,50);
 if(!name||!key(name)||((b.reference!==''&&b.reference!=null)&&(!reference||!key(reference))))throw Error('Denumire 1–120 caractere, referință opțională maximum 50.');
 return {name,name_key:key(name),reference,reference_key:reference?key(reference):null};
}
const projection=r=>({id:r.id,client_id:r.client_id,name:r.name,reference:r.reference,revision:r.revision,created_at:r.created_at,updated_at:r.updated_at,archived_at:r.archived_at});
export async function handleCommercialRecipients(req,env,u,h){
 const url=new URL(req.url),base='/api/commercial-recipients',p=url.pathname,m=req.method;
 if(p!==base&&!p.startsWith(base+'/'))return null;h.accountant(u);
 const match=p.match(/^\/api\/commercial-recipients\/([a-f0-9-]{36})(\/archive)?$/),id=match?.[1],archive=!!match?.[2];
 if(p!==base&&!id)throw h.err(404,'Destinatar inexistent.');
 const keys=[...url.searchParams.keys()];
 if(p===base&&m==='GET'){
 const client=url.searchParams.get('client');h.ok(keys.length===1&&keys[0]==='client'&&client,'Alege firma.');await h.checkClient(env,u,client);
 return h.json({recipients:(await h.all(env,'SELECT * FROM commercial_recipients WHERE workspace_id=? AND client_id=? ORDER BY archived_at IS NOT NULL,name_key,id LIMIT 100',u.workspace_id,client)).map(projection),limit:RECIPIENT_LIMIT});
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 if(!((p===base&&m==='POST')||(id&&!archive&&m==='PATCH')||(id&&archive&&m==='POST')))throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,4096),revision=h.uuid();
 let row;if(id){row=await h.first(env,'SELECT * FROM commercial_recipients WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!row)throw h.err(404,'Destinatar inexistent.');if(row.archived_at||b?.revision!==row.revision)throw h.err(409,'Destinatarul a fost modificat sau arhivat. Reîncarcă lista.');}
 const audit=(action,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,target);
 try{
 if(archive){
 h.ok(b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>['revision','confirm'].includes(k))&&b.confirm===true,'Confirmă arhivarea.');
 await env.DB.batch([h.sql(env,'UPDATE commercial_recipients SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL',revision,id,u.workspace_id,row.revision),audit('recipient.archived',id)]);
 }else{
 let input;try{input=recipientInput(b)}catch(e){throw h.err(400,e.message)}
 const values=[input.name,input.name_key,input.reference,input.reference_key,revision];
 if(id){
 h.ok(!Object.hasOwn(b,'client'),'Firma unui destinatar nu se poate schimba.');
 await env.DB.batch([h.sql(env,'UPDATE commercial_recipients SET name=?,name_key=?,reference=?,reference_key=?,revision=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL',...values,id,u.workspace_id,row.revision),audit('recipient.updated',id)]);
 }else{
 h.ok(typeof b.client==='string'&&!Object.hasOwn(b,'revision'),'Alege firma.');const c=await h.checkClient(env,u,b.client),newId=h.uuid();
 await env.DB.batch([h.sql(env,'INSERT INTO commercial_recipients(id,workspace_id,client_id,created_by,name,name_key,reference,reference_key,revision) VALUES(?,?,?,?,?,?,?,?,?)',newId,u.workspace_id,c.id,u.id,...values),audit('recipient.created',newId)]);
 return h.json({recipient:projection(await h.first(env,'SELECT * FROM commercial_recipients WHERE id=? AND workspace_id=?',newId,u.workspace_id))},201);
 }
 }
 }catch(e){
 const msg=String(e.message);if(msg.includes('commercial_recipients_limit'))throw h.err(409,'Maximum 100 de destinatari per firmă, inclusiv arhivați.');
 if(msg.includes('UNIQUE constraint failed: commercial_recipients.workspace_id, commercial_recipients.client_id, commercial_recipients.name_key'))throw h.err(409,'Denumirea există deja, inclusiv printre destinatarii arhivați.');
 if(msg.includes('UNIQUE constraint failed: commercial_recipients.workspace_id, commercial_recipients.client_id, commercial_recipients.reference_key'))throw h.err(409,'Referința există deja, inclusiv printre destinatarii arhivați.');throw e;
 }
 const current=await h.first(env,'SELECT * FROM commercial_recipients WHERE id=? AND workspace_id=?',id,u.workspace_id);
 if(current?.revision!==revision)throw h.err(409,'Destinatarul a fost modificat între timp. Reîncarcă lista.');
 return h.json({recipient:projection(current)});
}
