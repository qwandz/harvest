import {canonicalRecoveryObjectKey} from './recovery-integrity-model.js';
import {readBoundedJSON,REQUEST_LIMITS} from './request-limits.js';
import {validPeriod,validDueDate} from './workflow.js';

const REPORT_KINDS=new Set(['balanta','jurnal','declaratie','recipisa','situatie','altul']);
const OBLIGATION_STATES=new Set(['open','paid','withdrawn']);
const OBLIGATION_COLUMNS='o.id,o.client_id,o.period,o.title,o.category,o.due_date,o.amount_cents,o.state,o.reference,o.created_at,o.confirmed_at,o.acknowledged_at';
const REPORT_COLUMNS='r.id,r.client_id,r.period,r.title,r.kind,r.name,r.state,r.created_at';
const MAX_REPORT_BYTES=10_000_000;
const MAX_ROWS=100;

// Do not parse money with floating point. Only a positive RON decimal string is accepted.
export function obligationCents(value){
 if(typeof value!=='string')return null;
 const match=value.trim().match(/^(\d{1,10})(?:[,.](\d{1,2}))?$/);
 if(!match)return null;
 const cents=BigInt(match[1])*100n+BigInt((match[2]||'').padEnd(2,'0'));
 return cents>0n&&cents<=999999999999n?Number(cents):null;
}
function boundedText(value,max,optional=false){
 if(value==null&&optional)return '';
 if(typeof value!=='string')return null;
 const s=value.trim();
 if(s.length>max||(!optional&&!s)||/[\u0000-\u001f\u007f]/.test(s))return null;
 return s;
}
function safeReportName(value){
 const s=Array.from(String(value||'').split(/[\\/]/).at(-1).replace(/[\u0000-\u001f\u007f]/g,'').trim()).slice(0,180).join('');
 if(!s)return 'raport.pdf';
 return /\.pdf$/i.test(s)?s:s+'.pdf';
}
async function readReportForm(req,err){
 const contentType=req.headers.get('Content-Type')||'';
 if(!/^multipart\/form-data(?:;|$)/i.test(contentType))throw err(415,'Folosiți formular multipart pentru PDF.');
 const max=MAX_REPORT_BYTES+65_536,claimed=req.headers.get('Content-Length');
 if(claimed&&Number(claimed)>max)throw err(413,'Fișierul PDF trebuie să aibă maximum 10 MB.');
 // Also enforce the bound if no content-length is available.
 const chunks=[],reader=req.body?.getReader();let size=0;
 if(!reader)throw err(400,'Formular invalid.');
 try{
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max){try{await reader.cancel()}catch{}throw err(413,'Fișierul PDF trebuie să aibă maximum 10 MB.');}chunks.push(value);}
 }catch(e){if(e.status)throw e;throw err(400,'Formular invalid.');}finally{reader.releaseLock();}
 const data=new Uint8Array(size);let offset=0;for(const c of chunks){data.set(c,offset);offset+=c.byteLength;}
 try{return await new Response(data,{headers:{'Content-Type':contentType}}).formData()}catch{throw err(400,'Formular invalid.');}
}
function filenameHeader(name){
 // RFC 5987: keep ASCII header bytes; encode quotes and delimiters as well.
 return "attachment; filename=\"raport.pdf\"; filename*=UTF-8''"+encodeURIComponent(name).replace(/['()*]/g,c=>'%'+c.charCodeAt(0).toString(16).toUpperCase());
}

/** Called after authentication, same-origin write protection and pilot action accounting. */
export async function handleHubDeliverables(req,env,u,h){
 const url=new URL(req.url),path=url.pathname,method=req.method;
 const {json,err,ok,sql,first,all,audit,checkClient,accountant,limit,uuid,reservePilot,sha}=h;
 const obligationRoute=path.match(/^\/api\/hub\/obligations\/([a-f0-9-]+)\/(state|ack)$/);
 const reportRoute=path.match(/^\/api\/hub\/reports\/([a-f0-9-]+)\/(file|revoke)$/);
 if(!['/api/hub/deliverables','/api/hub/obligations','/api/hub/reports'].includes(path)&&!obligationRoute&&!reportRoute)return null;

 async function findClient(id){
  const clientId=id|| (u.role==='client'?u.client_id:null);
  ok(typeof clientId==='string'&&clientId.length>0,'Selectați firma.');
  return checkClient(env,u,clientId);
 }
 async function findObligation(id){
  const row=await first(env,'SELECT o.* FROM hub_obligations o JOIN clients c ON c.workspace_id=o.workspace_id AND c.id=o.client_id WHERE o.workspace_id=? AND o.id=?'+(u.role==='client'?' AND o.client_id=?':''),u.workspace_id,id,...(u.role==='client'?[u.client_id]:[]));
  if(!row)throw err(404,'Obligație inexistentă.');return row;
 }
 async function findReport(id){
  const row=await first(env,'SELECT r.* FROM hub_reports r JOIN clients c ON c.workspace_id=r.workspace_id AND c.id=r.client_id WHERE r.workspace_id=? AND r.id=?'+(u.role==='client'?" AND r.client_id=? AND r.state='published'":''),u.workspace_id,id,...(u.role==='client'?[u.client_id]:[]));
  if(!row)throw err(404,'Raport inexistent sau retras.');return row;
 }
 if(path==='/api/hub/deliverables'&&method==='GET'){
  const client=await findClient(url.searchParams.get('client')),period=url.searchParams.get('period')||'';
  ok(!period||validPeriod(period),'Perioadă invalidă.');
  const args=[u.workspace_id,client.id,...(period?[period]:[])];
  const periodO=period?' AND o.period=?':'',periodR=period?' AND r.period=?':'';
  const [obligationRows,reportRows]=await Promise.all([
   all(env,'SELECT '+OBLIGATION_COLUMNS+' FROM hub_obligations o JOIN clients c ON c.workspace_id=o.workspace_id AND c.id=o.client_id WHERE o.workspace_id=? AND o.client_id=?'+periodO+" ORDER BY CASE o.state WHEN 'open' THEN 0 WHEN 'paid' THEN 1 ELSE 2 END,o.due_date ASC,o.created_at DESC,o.id LIMIT "+(MAX_ROWS+1),...args),
   all(env,'SELECT '+REPORT_COLUMNS+' FROM hub_reports r JOIN clients c ON c.workspace_id=r.workspace_id AND c.id=r.client_id WHERE r.workspace_id=? AND r.client_id=?'+periodR+(u.role==='client'?" AND r.state='published'":'')+' ORDER BY r.created_at DESC,r.id DESC LIMIT '+(MAX_ROWS+1),...args)
  ]);
  return json({obligations:obligationRows.slice(0,MAX_ROWS),reports:reportRows.slice(0,MAX_ROWS),obligations_truncated:obligationRows.length>MAX_ROWS,reports_truncated:reportRows.length>MAX_ROWS});
 }
 if(path==='/api/hub/obligations'&&method==='POST'){
  accountant(u);await limit(req,env,'hub-obligation-create');
  const b=await readBoundedJSON(req,err,REQUEST_LIMITS.auth),client=await findClient(b?.client_id),title=boundedText(b?.title,160),category=boundedText(b?.category,80),reference=boundedText(b?.reference,500,true),cents=obligationCents(b?.amount);
  ok(b?.confirm===true,'Confirmați suma și termenul verificate de contabil.');
  ok(title&&category&&reference!==null,'Completați titlul și categoria. Referința poate avea cel mult 500 de caractere.');
  ok(validPeriod(b.period)&&validDueDate(b.due_date),'Perioadă sau dată scadentă invalidă.');
  ok(cents!==null,'Introduceți o sumă RON pozitivă, cu maximum două zecimale.');
  const id=uuid();
  await env.DB.batch([sql(env,'INSERT INTO hub_obligations(id,workspace_id,client_id,period,title,category,due_date,amount_cents,reference,created_by) VALUES(?,?,?,?,?,?,?,?,?,?)',id,u.workspace_id,client.id,b.period,title,category,b.due_date,cents,reference,u.id),audit(env,u,'obligation.created',id,'manual')]);
  return json({id,state:'open'},201);
 }
 if(obligationRoute&&method==='POST'){
  const [,id,action]=obligationRoute;
  if(action==='state'){
   accountant(u);await limit(req,env,'hub-obligation-state');
   const b=await readBoundedJSON(req,err,REQUEST_LIMITS.auth),row=await findObligation(id);
   ok(b?.confirm===true&&OBLIGATION_STATES.has(b?.state),'Confirmați schimbarea stării.');
   if(row.state===b.state)return json({id,state:row.state,confirmed_at:row.confirmed_at});
   const stamp=b.state==='paid'?new Date().toISOString():null;
   // The status is an accountant's record of confirmation, not a payment instruction.
   await env.DB.batch([sql(env,'UPDATE hub_obligations SET state=?,confirmed_at=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=?',b.state,stamp,u.workspace_id,row.client_id,id),audit(env,u,'obligation.state',id,b.state)]);
   return json({id,state:b.state,confirmed_at:stamp});
  }
  if(u.role!=='client')throw err(403,'Doar clientul confirmă vizualizarea.');
  await limit(req,env,'hub-obligation-ack');
  const b=await readBoundedJSON(req,err,REQUEST_LIMITS.auth),row=await findObligation(id);
  ok(b?.confirm===true,'Confirmați că ați citit obligația, nu plata.');
  if(row.state==='withdrawn')throw err(409,'Obligația a fost retrasă.');
  if(row.acknowledged_at)return json({id,acknowledged_at:row.acknowledged_at});
  const stamp=new Date().toISOString();
  // Race-safe/idempotent even if the accountant withdraws the obligation meanwhile.
  const updated=await first(env,"UPDATE hub_obligations SET acknowledged_at=?,acknowledged_by=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND acknowledged_at IS NULL AND state<>'withdrawn' RETURNING acknowledged_at",stamp,u.id,u.workspace_id,u.client_id,id);
  if(!updated){const current=await findObligation(id);if(current.state==='withdrawn')throw err(409,'Obligația a fost retrasă.');return json({id,acknowledged_at:current.acknowledged_at});}
  await audit(env,u,'obligation.acknowledged',id,'viewed').run();
  return json({id,acknowledged_at:updated.acknowledged_at});
 }
 if(path==='/api/hub/reports'&&method==='POST'){
  accountant(u);await limit(req,env,'hub-report-publish');
  const f=await readReportForm(req,err),client=await findClient(f.get('client_id')),period=f.get('period'),title=boundedText(f.get('title'),160),kind=f.get('kind'),file=f.get('file');
  ok(f.get('confirm')==='on','Confirmați că raportul poate fi partajat acestei firme.');
  ok(validPeriod(period)&&title&&REPORT_KINDS.has(kind),'Completați perioada, titlul și tipul raportului.');
  ok(file instanceof File&&file.size>5&&file.size<=MAX_REPORT_BYTES,'Încărcați un PDF de maximum 10 MB.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  if(new TextDecoder().decode(bytes.slice(0,5))!=='%PDF-')throw err(415,'Fișierul trebuie să fie un PDF.');
  const hash=await sha(bytes),name=safeReportName(file.name);
  const same=await first(env,"SELECT id FROM hub_reports WHERE workspace_id=? AND client_id=? AND period=? AND kind=? AND sha256=? AND state='published'",u.workspace_id,client.id,period,kind,hash);
  if(same)return json({id:same.id,state:'published',duplicate:true});
  const id=uuid(),key=u.workspace_id+'/'+client.id+'/reports/'+id;
  await reservePilot(env,u,{bytes:bytes.length,documents:1});
  await env.FILES.put(key,bytes,{httpMetadata:{contentType:'application/pdf'}});
  try{
   await env.DB.batch([sql(env,'INSERT INTO hub_reports(id,workspace_id,client_id,period,title,kind,name,object_key,sha256,size_bytes,published_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)',id,u.workspace_id,client.id,period,title,kind,name,key,hash,bytes.length,u.id),audit(env,u,'report.published',id,kind)]);
  }catch(e){
   // Never leave an orphaned object after a metadata failure.
   try{await env.FILES.delete(key)}catch{}
   const duplicate=await first(env,"SELECT id FROM hub_reports WHERE workspace_id=? AND client_id=? AND period=? AND kind=? AND sha256=? AND state='published'",u.workspace_id,client.id,period,kind,hash);
   if(duplicate)return json({id:duplicate.id,state:'published',duplicate:true});throw e;
  }
  return json({id,state:'published',duplicate:false},201);
 }
 if(reportRoute){
  const [,id,action]=reportRoute;
  if(action==='file'&&method==='GET'){
   const row=await findReport(id),key=canonicalRecoveryObjectKey('report',row);if(!key||row.object_key!==key)throw err(404,'Raport indisponibil.');const file=await env.FILES.get(key);
   if(!file)throw err(404,'Raport indisponibil.');
   return new Response(file.body,{headers:{'Content-Type':'application/pdf','Content-Disposition':filenameHeader(row.name),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':'sandbox'}});
  }
  if(action==='revoke'&&method==='POST'){
   accountant(u);await limit(req,env,'hub-report-revoke');
   const b=await readBoundedJSON(req,err,REQUEST_LIMITS.auth),row=await findReport(id);
   ok(b?.confirm===true,'Confirmați retragerea accesului clientului.');
   if(row.state==='revoked')return json({id,state:'revoked'});
   await env.DB.batch([sql(env,"UPDATE hub_reports SET state='revoked',revoked_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=?",u.workspace_id,row.client_id,id),audit(env,u,'report.revoked',id,'')]);
   return json({id,state:'revoked'});
  }
 }
 throw err(405,'Metodă nepermisă.');
}
