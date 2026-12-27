import {readBoundedJSON} from './request-limits.js';
import {validDueDate,accountingDay} from './workflow.js';
export const CONTRACT_LIMIT=50;
export const CONTRACT_CADENCES=Object.freeze({manual:'Fără periodicitate',monthly:'Lunar',quarterly:'Trimestrial',yearly:'Anual',other:'Alt interval'});
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const date=v=>{if(v===''||v==null)return null;if(!validDueDate(v))throw Error('Dată nevalidă.');return v;};
export function contractInput(b,existing=false){
 if(!b||typeof b!=='object'||Array.isArray(b)||!Object.keys(b).every(k=>['client','revision','title','counterparty','reference','start_date','end_date','next_date','cadence','template_mode','draft_id','draft_revision','confirm'].includes(k))||b.confirm!==true)throw Error('Confirmă salvarea fișei.');
 const title=clean(b.title,120),counterparty=clean(b.counterparty,180),reference=b.reference===''||b.reference==null?null:clean(b.reference,64);
 if(!title||!counterparty||(b.reference!=null&&b.reference!==''&&(!reference||!key(reference)))||(typeof b.cadence!=='string'||!Object.hasOwn(CONTRACT_CADENCES,b.cadence)))throw Error('Completează denumirea, partenerul și periodicitatea. Referința are maximum 64 caractere.');
 const start_date=date(b.start_date),end_date=date(b.end_date),next_date=date(b.next_date);
 if(start_date&&end_date&&end_date<start_date||next_date&&start_date&&next_date<start_date||next_date&&end_date&&next_date>end_date)throw Error('Verifică ordinea datelor introduse. Data de planificare trebuie să fie în intervalul declarat.');
 const mode=b.template_mode;
 if(!['none','replace','keep'].includes(mode)||mode==='keep'&&!existing||mode==='replace'&&(!uuid(b.draft_id)||!uuid(b.draft_revision))||mode!=='replace'&&(Object.hasOwn(b,'draft_id')||Object.hasOwn(b,'draft_revision')))throw Error('Alege explicit modelul de ciornă.');
 return {title,counterparty,reference,reference_key:reference?key(reference):null,start_date,end_date,next_date,cadence:b.cadence,mode,draft_id:b.draft_id,draft_revision:b.draft_revision};
}
function templateFrom(row){
 const lines=JSON.parse(row.lines);
 if(!clean(row.title,120)||!clean(row.recipient,180)||!Array.isArray(lines)||!lines.length||lines.length>20||lines.some(l=>!l||!clean(l.description,180)||!Number.isSafeInteger(l.net)||l.net<0||l.net>9999999999||!Number.isSafeInteger(l.tax)||l.tax<0||l.tax>9999999999))throw Error('Modelul sursă nu este disponibil.');
 return {title:row.title,recipient:row.recipient,lines};
}
function projection(r,today){
 const template=r.template_snapshot?JSON.parse(r.template_snapshot):null;return {id:r.id,client_id:r.client_id,title:r.title,counterparty:r.counterparty,reference:r.reference,start_date:r.start_date,end_date:r.end_date,next_date:r.next_date,cadence:r.cadence,template,revision:r.revision,archived_at:r.archived_at,planning:r.archived_at?'archived':!r.next_date?'unset':r.next_date<today?'overdue':r.next_date===today?'today':'future'};
}
export async function handleCommercialContracts(req,env,u,h){
 const url=new URL(req.url),base='/api/commercial-contracts',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;h.accountant(u);
 const match=p.match(/^\/api\/commercial-contracts\/([a-f0-9-]{36})(\/archive)?$/),id=match?.[1],archive=!!match?.[2],today=accountingDay();
 if(p!==base&&!id)throw h.err(404,'Fișă inexistentă.');
 const keys=[...url.searchParams.keys()];
 if(p===base&&m==='GET'){
 const client=url.searchParams.get('client');h.ok(keys.length===1&&keys[0]==='client'&&client,'Alege firma.');await h.checkClient(env,u,client);
 return h.json({contracts:(await h.all(env,'SELECT * FROM commercial_contracts WHERE workspace_id=? AND client_id=? ORDER BY archived_at IS NOT NULL,next_date IS NULL,next_date,id LIMIT 50',u.workspace_id,client)).map(r=>projection(r,today)),today,limit:CONTRACT_LIMIT});
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 if(!((p===base&&m==='POST')||(id&&!archive&&m==='PATCH')||(id&&archive&&m==='POST')))throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,4096),revision=h.uuid();let row;
 if(id){row=await h.first(env,'SELECT * FROM commercial_contracts WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!row)throw h.err(404,'Fișă inexistentă.');if(row.archived_at||b?.revision!==row.revision)throw h.err(409,'Fișa a fost modificată sau arhivată. Reîncarcă lista.');}
 const audit=(action,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,target);
 try{
 if(archive){
 h.ok(b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>['revision','confirm'].includes(k))&&b.confirm===true,'Confirmă arhivarea.');
 await env.DB.batch([h.sql(env,'UPDATE commercial_contracts SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL',revision,id,u.workspace_id,row.revision),audit('contract.archived',id)]);
 }else{
 let input;try{input=contractInput(b,!!id)}catch(e){throw h.err(400,e.message)}
 h.ok(id?!Object.hasOwn(b,'client'):typeof b.client==='string'&&!Object.hasOwn(b,'revision'),'Alege firma; firma unei fișe nu se poate schimba.');
 const client=id?row.client_id:(await h.checkClient(env,u,b.client)).id;
 let templateId=null,templateRevision=null,templateSnapshot=null;
 if(input.mode==='keep'){templateId=row.template_source_id;templateRevision=row.template_source_revision;templateSnapshot=row.template_snapshot;}
 if(input.mode==='replace'){
 const source=await h.first(env,'SELECT * FROM commercial_drafts WHERE workspace_id=? AND client_id=? AND id=? AND revision=? AND archived_at IS NULL',u.workspace_id,client,input.draft_id,input.draft_revision);
 if(!source)throw h.err(409,'Ciorna sursă nu este disponibilă sau a fost modificată. Reîncarcă lista.');
 try{templateSnapshot=JSON.stringify(templateFrom(source))}catch{throw h.err(409,'Datele ciornei sursă nu sunt disponibile.');}
 templateId=source.id;templateRevision=source.revision;
 }
 const values=[input.title,input.counterparty,input.reference,input.reference_key,input.start_date,input.end_date,input.next_date,input.cadence,templateId,templateRevision,templateSnapshot,revision];
 if(id){
 await env.DB.batch([h.sql(env,'UPDATE commercial_contracts SET title=?,counterparty=?,reference=?,reference_key=?,start_date=?,end_date=?,next_date=?,cadence=?,template_source_id=?,template_source_revision=?,template_snapshot=?,revision=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL',...values,id,u.workspace_id,row.revision),audit('contract.updated',id)]);
 }else{
 const newId=h.uuid();await env.DB.batch([h.sql(env,'INSERT INTO commercial_contracts(id,workspace_id,client_id,created_by,title,counterparty,reference,reference_key,start_date,end_date,next_date,cadence,template_source_id,template_source_revision,template_snapshot,revision) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',newId,u.workspace_id,client,u.id,...values),audit('contract.created',newId)]);
 return h.json({contract:projection(await h.first(env,'SELECT * FROM commercial_contracts WHERE id=? AND workspace_id=?',newId,u.workspace_id),today)},201);
 }
 }
 }catch(e){const msg=String(e.message);if(msg.includes('commercial_contract_limit'))throw h.err(409,'Maximum 50 de fișe per firmă, inclusiv arhivate.');if(msg.includes('commercial_contract_template_stale'))throw h.err(409,'Ciorna sursă a fost modificată între timp. Reîncarcă lista.');if(msg.includes('UNIQUE constraint failed: commercial_contracts.workspace_id, commercial_contracts.client_id, commercial_contracts.reference_key'))throw h.err(409,'Referința există deja, inclusiv printre fișele arhivate.');throw e;}
 const current=await h.first(env,'SELECT * FROM commercial_contracts WHERE id=? AND workspace_id=?',id,u.workspace_id);if(current?.revision!==revision)throw h.err(409,'Fișa a fost modificată între timp. Reîncarcă lista.');
 return h.json({contract:projection(current,today)});
}
