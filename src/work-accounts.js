import {readBoundedJSON} from './request-limits.js';
export const WORK_ACCOUNT_LIMIT=200;
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
export const WORK_CLASSIFICATIONS=Object.freeze({asset:'Activ',liability:'Datorii',equity:'Capital propriu',income:'Venituri',expense:'Cheltuieli',other:'Altă categorie'});
export function workAccountInput(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||!Object.keys(b).every(k=>['client','revision','name','code','classification','confirm'].includes(k))||b.confirm!==true)throw Error('Confirmă salvarea contului de lucru.');
 const name=clean(b.name,160),raw=typeof b.code==='string'?b.code.trim():null,code=raw?.toUpperCase(),classification=b.classification===''||b.classification==null?null:b.classification;
 if(!name||!code||!/^[A-Za-z0-9][A-Za-z0-9._-]{0,31}$/.test(raw)||!(classification===null||typeof classification==='string'&&Object.hasOwn(WORK_CLASSIFICATIONS,classification)))throw Error('Cod 1–32 caractere (litere ASCII, cifre, punct, cratimă, underscore), denumire 1–160 caractere și clasificare opțională validă.');
 return {name,code,classification};
}
const projection=r=>({id:r.id,client_id:r.client_id,name:r.name,code:r.code,classification:r.classification,revision:r.revision,created_at:r.created_at,updated_at:r.updated_at,archived_at:r.archived_at});
export async function handleWorkAccounts(req,env,u,h){
 const url=new URL(req.url),base='/api/work-accounts',p=url.pathname,m=req.method;
 if(p!==base&&!p.startsWith(base+'/'))return null;h.accountant(u);
 const match=p.match(/^\/api\/work-accounts\/([a-f0-9-]{36})(\/archive)?$/),id=match?.[1],archive=!!match?.[2];
 if(p!==base&&!id)throw h.err(404,'Cont de lucru inexistent.');
 const keys=[...url.searchParams.keys()];
 if(p===base&&m==='GET'){
 const client=url.searchParams.get('client');h.ok(keys.length===1&&keys[0]==='client'&&client,'Alege firma.');await h.checkClient(env,u,client);
 return h.json({accounts:(await h.all(env,'SELECT * FROM work_accounts WHERE workspace_id=? AND client_id=? ORDER BY archived_at IS NOT NULL,code,id LIMIT 200',u.workspace_id,client)).map(projection),limit:WORK_ACCOUNT_LIMIT});
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 if(!((p===base&&m==='POST')||(id&&!archive&&m==='PATCH')||(id&&archive&&m==='POST')))throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,4096),revision=h.uuid();
 let row;if(id){row=await h.first(env,'SELECT * FROM work_accounts WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!row)throw h.err(404,'Cont de lucru inexistent.');if(row.archived_at||b?.revision!==row.revision)throw h.err(409,'Contul de lucru a fost modificat sau arhivat. Reîncarcă lista.');}
 const audit=(action,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,target);
 try{
 if(archive){
 h.ok(b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>['revision','confirm'].includes(k))&&b.confirm===true,'Confirmă arhivarea.');
 await env.DB.batch([h.sql(env,'UPDATE work_accounts SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL',revision,id,u.workspace_id,row.revision),audit('work_account.archived',id)]);
 }else{
 let input;try{input=workAccountInput(b)}catch(e){throw h.err(400,e.message)}
 const values=[input.name,input.code,input.classification,revision];
 if(id){
 h.ok(!Object.hasOwn(b,'client'),'Firma unui cont de lucru nu se poate schimba.');
 await env.DB.batch([h.sql(env,'UPDATE work_accounts SET name=?,code=?,classification=?,revision=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL',...values,id,u.workspace_id,row.revision),audit('work_account.updated',id)]);
 }else{
 h.ok(typeof b.client==='string'&&!Object.hasOwn(b,'revision'),'Alege firma.');const c=await h.checkClient(env,u,b.client),newId=h.uuid();
 await env.DB.batch([h.sql(env,'INSERT INTO work_accounts(id,workspace_id,client_id,created_by,name,code,classification,revision) VALUES(?,?,?,?,?,?,?,?)',newId,u.workspace_id,c.id,u.id,...values),audit('work_account.created',newId)]);
 return h.json({account:projection(await h.first(env,'SELECT * FROM work_accounts WHERE id=? AND workspace_id=?',newId,u.workspace_id))},201);
 }
 }
 }catch(e){
 const msg=String(e.message);if(msg.includes('work_accounts_limit'))throw h.err(409,'Maximum 200 de conturi de lucru per firmă, inclusiv arhivate.');
 if(msg.includes('UNIQUE constraint failed: work_accounts.workspace_id, work_accounts.client_id, work_accounts.code'))throw h.err(409,'Codul există deja, inclusiv printre conturile arhivate.');throw e;
 }
 const current=await h.first(env,'SELECT * FROM work_accounts WHERE id=? AND workspace_id=?',id,u.workspace_id);
 if(current?.revision!==revision)throw h.err(409,'Contul de lucru a fost modificat între timp. Reîncarcă lista.');
 return h.json({account:projection(current)});
}
