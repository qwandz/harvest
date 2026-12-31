// Batches for SAGA: preview, export, transfer and the saved SAGA WEB access. Moved unchanged from worker.js; replies are fixed by test/route-contract.test.js.
import {documentData} from './document-integrity.js';
import {cui,sagaXML,validateInvoice,zSummaryCSV} from './documents.js';
import {sagaReadbackEnabled} from './institution-evidence-api.js';
import {checkSagaRead} from './integrations.js';
import {invoicePreview,invoiceQuery,selectionMap} from './invoice-batch.js';
import {canonicalRecoveryObjectKey} from './recovery-integrity-model.js';
import {receiptCollisionSQL} from './saga-receipt.js';
import {claimTransfer,finishTransfer,interruptTransfer} from './saga-transfer.js';
import {submitSagaBatch} from './saga.js';
import {accountingDay,validDueDate,validPeriod} from './workflow.js';
const enc=new TextEncoder();
export async function createExport(x,env,u,c,period,end,versions){
 const {all,audit,err,first,reservePilot,sha,sql,uuid}=x;
  const docs=await all(env,...invoiceQuery(u.workspace_id,c.id,period,[...versions.keys()],0,end));
  const preview=await invoicePreview(docs,c,[period,end],{sha,validateInvoice,cui});
  if(docs.length!==versions.size||preview.some(x=>x.version!==versions.get(x.id)||x.issue))throw err(409,'Facturile s-au modificat sau au blocaje. Reîncarcă lotul și verifică selecția.');
  const sourceConflict="EXISTS(SELECT 1 FROM journal_drafts_source_view j JOIN json_each(?) e ON j.source_document_id=e.value OR j.legacy_source_document_id=e.value WHERE j.workspace_id=? AND j.client_id=? AND j.archived_at IS NULL)";if(await first(env,'SELECT 1 AS conflict WHERE '+sourceConflict,JSON.stringify(docs.map(d=>d.id)),u.workspace_id,c.id))throw err(409,'O factură are o ciornă contabilă activă. Arhivează ciorna înainte de exportul separat în SAGA.');const xml=sagaXML(docs.map(x=>({...x,data:documentData(x.data)})),c),id=uuid(),key=u.workspace_id+'/exports/'+id;await reservePilot(env,u,{bytes:enc.encode(xml).length,exports:1});await env.FILES.put(key,xml,{httpMetadata:{contentType:'application/xml'}});
 const ids=docs.map(d=>d.id),idsJson=JSON.stringify(ids),expectedJson=JSON.stringify(docs.map(d=>({id:d.id,data:d.data,updated:d.updated_at,intake:d.intake_period})));
 const statements=[sql(env,"INSERT INTO exports(id,workspace_id,client_id,user_id,document_ids,object_key) SELECT ?,?,?,?,?,? WHERE (SELECT count(*) FROM documents d JOIN json_each(?) e ON d.id=json_extract(e.value,'$.id') AND d.data=json_extract(e.value,'$.data') AND d.updated_at=json_extract(e.value,'$.updated') AND d.intake_period IS json_extract(e.value,'$.intake') WHERE d.workspace_id=? AND d.client_id=? AND d.kind='invoice' AND d.status='approved' AND NOT "+receiptCollisionSQL('d',{exportedReceiptsOnly:true})+")=? AND NOT "+sourceConflict,id,u.workspace_id,c.id,u.id,idsJson,key,expectedJson,u.workspace_id,c.id,docs.length,idsJson,u.workspace_id,c.id),sql(env,"UPDATE documents SET status='exported' WHERE id IN (SELECT value FROM json_each(?)) AND status='approved' AND EXISTS(SELECT 1 FROM exports WHERE id=?)",idsJson,id),sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM exports WHERE id=?)",uuid(),u.workspace_id,u.id,'export.created',id,JSON.stringify({start:period,end,months:docs.reduce((counts,d)=>{counts[d.work_period]=(counts[d.work_period]||0)+1;return counts},{})}),id)];let result;try{result=await env.DB.batch(statements)}catch(e){try{if(!await first(env,'SELECT id FROM exports WHERE workspace_id=? AND id=?',u.workspace_id,id))await env.FILES.delete(key)}catch{}if(/journal_source_export_conflict|constraint failed/i.test(String(e.message)))throw err(409,'Facturile au o legătură contabilă sau s-au modificat. Verifică și arhivează ciorna înainte de export.');throw e;}if(!result[0].meta.changes){await env.FILES.delete(key);throw err(409,'Documentele sau ciornele s-au modificat. Reîmprospătați și încercați din nou.')}return {id,count:docs.length};
}
export async function handleExports(req,env,u,x,body){
 const url=new URL(req.url),p=url.pathname,m=req.method;
 const {accountant,all,audit,checkClient,crypt,err,first,json,limit,ok,reservePilot,sha,sql,uuid}=x;
 if(p==='/api/z-summary'&&m==='GET'){accountant(u);const c=await checkClient(env,u,url.searchParams.get('client'));const period=url.searchParams.get('period');if(period)ok(validPeriod(period),'Lună invalidă.');const damaged=await first(env,"SELECT id FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='z' AND d.status='approved' AND CASE WHEN json_valid(d.data) THEN json_type(d.data)<>'object' ELSE 1 END LIMIT 1",u.workspace_id,c.id);if(damaged)throw err(409,'Un raport Z aprobat are date indisponibile; centralizatorul nu a fost creat.');const ds=await all(env,"SELECT d.data,d.note,c.name AS client_name,c.cui AS client_cui FROM documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.workspace_id=? AND d.client_id=? AND d.kind='z' AND d.status='approved'"+(period?" AND substr(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,1,7)=?":'')+" ORDER BY CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END,d.created_at",u.workspace_id,c.id,...(period?[period]:[]));if(!ds.length)throw err(404,'Nu există rapoarte Z aprobate.');const csv=zSummaryCSV(ds.map(d=>({...d,data:JSON.parse(d.data)})));return new Response(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="Raport-Z-'+c.cui+'.csv"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
 if(p==='/api/exports'&&m==='GET'){accountant(u);return json({exports:await all(env,`SELECT e.id,e.client_id,e.created_at,e.document_ids,e.saga_state,e.saga_sent_at,c.name AS client_name,attempt.started_at,attempt.retry_at,attempt.http_status,actor.name AS started_by,(SELECT CASE WHEN NOT EXISTS(SELECT 1 FROM json_each(r.result_json) z WHERE json_extract(z.value,'$.state') IS NOT 'matched') THEN 1 ELSE 0 END FROM export_evidence_reviews r WHERE r.export_id=e.id AND r.workspace_id=e.workspace_id AND r.client_id=e.client_id ORDER BY r.version_no DESC LIMIT 1) AS manual_match FROM exports e JOIN clients c ON c.id=e.client_id AND c.workspace_id=e.workspace_id LEFT JOIN saga_import_attempts attempt ON attempt.workspace_id=e.workspace_id AND attempt.export_id=e.id LEFT JOIN users actor ON actor.id=attempt.actor AND actor.workspace_id=e.workspace_id WHERE e.workspace_id=? ORDER BY e.created_at DESC,e.id DESC LIMIT 50`,u.workspace_id)})}
 if(p==='/api/exports/preview'&&m==='GET'){
  accountant(u);
  const q=url.searchParams,c=await checkClient(env,u,q.get('client')),period=q.get('period'),end=q.get('end')??period,page=Number(q.get('page')||0);
  ok(validPeriod(period)&&validPeriod(end)&&end>=period&&Number.isSafeInteger(page)&&page>=0&&page<=100000,'Lună sau pagină invalidă.');
  const rows=await all(env,...invoiceQuery(u.workspace_id,c.id,period,null,page,end));
  return json({items:await invoicePreview(rows.slice(0,100),c,[period,end],{sha,validateInvoice,cui}),more:rows.length>100});
 }
 if(p==='/api/exports'&&m==='POST'){
  accountant(u);const b=await body(),c=await checkClient(env,u,b.client_id),versions=selectionMap(b.items);
  ok(b.confirm===true,'Confirmați exportul.');
  const end=b.end===undefined?b.period:b.end;
  if(!validPeriod(b.period)||!validPeriod(end)||end<b.period||end!==b.period&&b.confirmRange!==true||!versions)throw err(409,'Deschide luna și confirmă între 1 și 100 de facturi din previzualizare.');
  return json(await createExport(x,env,u,c,b.period,end,versions));
 }
 const em=p.match(/^\/api\/exports\/([a-f0-9-]+)$/);if(em&&m==='GET'){accountant(u);const e=await first(env,'SELECT e.*,c.cui FROM exports e JOIN clients c ON c.id=e.client_id AND c.workspace_id=e.workspace_id WHERE e.id=? AND e.workspace_id=?',em[1],u.workspace_id);if(!e)throw err(404,'Export inexistent.');const key=canonicalRecoveryObjectKey('export',e);if(!key||e.object_key!==key)throw err(404,'Fișier export indisponibil.');const o=await env.FILES.get(key);if(!o)throw err(404,'Fișier export indisponibil.');return new Response(o.body,{headers:{'Content-Type':'application/xml','Content-Disposition':'attachment; filename="F_'+e.cui+'_multiple_'+e.created_at.slice(0,10).replaceAll('-','')+'.xml"','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}})}
 if(p==='/api/saga/check'&&m==='POST'){
  accountant(u);await limit(req,env,'saga-check');const b=await body(),c=await checkClient(env,u,b.client_id),account=String(b.account??'').trim(),day=String(b.date||accountingDay()),side=String(b.side||'D');
  ok(/^[0-9.]{1,25}$/.test(account)&&validDueDate(day)&&['D','C'].includes(side),'Alege cont contabil, dată și tip sold.');
  const initial=await first(env,'SELECT state,encrypted FROM saga_connections WHERE workspace_id=?',u.workspace_id);if(!initial||initial.state!=='ready')throw err(409,'Configurează sau reautorizează cheia SAGA WEB.');
  const lock=await first(env,"UPDATE saga_connections SET state='sending',updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND state='ready' AND encrypted=? RETURNING updated_at",u.workspace_id,initial.encrypted);if(!lock)throw err(409,'O altă operațiune SAGA este în curs.');
  let result;try{const credential=await crypt(env,'decrypt',initial.encrypted);result=await checkSagaRead({key:credential.key,company:c.cui,account,date:day.split('-').reverse().join('.'),side})}catch{result={verified:false,httpStatus:0,token:null,reauthorize:true}}
  const encrypted=result.token?await crypt(env,'encrypt',{key:result.token}):initial.encrypted;
  const message=result.verified?'SAGA a confirmat citirea soldului pentru firma selectată. Nicio sumă nu a fost salvată.':result.httpStatus===401||result.httpStatus===403?'Cheia sau accesul la firmă a fost refuzat de SAGA.':result.httpStatus===429?'SAGA limitează apelurile. Reîncearcă mai târziu.':result.httpStatus===400?'Verifică dacă firma și contul selectat există în SAGA.':result.httpStatus?'SAGA nu a confirmat citirea soldului (HTTP '+result.httpStatus+').':'Conexiunea nu a putut fi verificată. Verifică cheia înainte de reîncercare.';
  const state=result.verified?'verified':'failed';
  const [saved]=await env.DB.batch([
   sql(env,"UPDATE saga_connections SET state=?,encrypted=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND state='sending' AND encrypted=? AND updated_at=?",result.reauthorize?'reauthorize':'ready',encrypted,u.workspace_id,initial.encrypted,lock.updated_at),
   sql(env,`INSERT INTO integration_checks(workspace_id,client_id,provider,state,http_status,message)
    SELECT ?,?,'saga',?,?,? WHERE changes()=1
    ON CONFLICT(workspace_id,client_id,provider) DO UPDATE SET state=excluded.state,http_status=excluded.http_status,message=excluded.message,checked_at=CURRENT_TIMESTAMP`,
    u.workspace_id,c.id,state,result.httpStatus||null,message),
   sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'saga.checked',?,? WHERE changes()=1",uuid(),u.workspace_id,u.id,c.id,state)
  ]);
  if(!saved.meta.changes)throw err(409,'Verificarea a fost întreruptă. Reîncarcă starea SAGA.');
  return json({state,httpStatus:result.httpStatus||null,message});
 }
 if(p==='/api/saga/interrupt'&&m==='POST'){
  accountant(u);const b=await body();
  ok(b.confirm===true&&typeof b.started==='string','Confirmă verificarea în SAGA.');
  const changed=await interruptTransfer({db:env.DB,stmt:(...args)=>sql(env,...args),workspace:u.workspace_id,user:u.id},b.started,uuid());
  if(!changed)throw err(409,'Operațiunea s-a schimbat sau este încă în termen.');
  return json({state:'reauthorize'});
 }
 if(p==='/api/saga/status'&&m==='GET'){accountant(u);const s=await first(env,"SELECT state,updated_at,updated_at<=datetime('now','-10 minutes') AS stale,(SELECT MAX(retry_at) FROM saga_import_attempts a WHERE a.workspace_id=saga_connections.workspace_id AND retry_at>unixepoch()) AS retry_at FROM saga_connections WHERE workspace_id=?",u.workspace_id);return json({retryAt:s?.retry_at??null,interrupted:s?.state==='sending'&&s.stale===1,configured:!!env.TOKEN_ENCRYPTION_KEY&&env.TOKEN_ENCRYPTION_KEY.length>=32,connected:!!s,state:s?.state??'not_connected',updated_at:s?.updated_at??null,readbackEnabled:sagaReadbackEnabled(env,u)})}
 if(p==='/api/saga/connect'&&m==='POST'){accountant(u);await limit(req,env,'saga-config');const b=await body(),key=String(b.key??'').trim();ok(key.length>=10&&key.length<=4096&&/^[\x21-\x7E]+$/.test(key),'Introduceți cheia API generată în SAGA WEB.');const saved=await first(env,"INSERT INTO saga_connections(workspace_id,encrypted,state) VALUES(?,?,'ready') ON CONFLICT(workspace_id) DO UPDATE SET encrypted=excluded.encrypted,state='ready',updated_at=CURRENT_TIMESTAMP WHERE saga_connections.state!='sending' RETURNING workspace_id",u.workspace_id,await crypt(env,'encrypt',{key}));if(!saved)throw err(409,'O operațiune SAGA este în curs.');await env.DB.batch([sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='saga'",u.workspace_id),audit(env,u,'saga.key_saved',u.workspace_id)]);return json({ok:true})}
 if(p==='/api/saga/disconnect'&&m==='POST'){accountant(u);const removed=await first(env,"DELETE FROM saga_connections WHERE workspace_id=? AND state!='sending' RETURNING workspace_id",u.workspace_id);if(!removed&&await first(env,'SELECT workspace_id FROM saga_connections WHERE workspace_id=?',u.workspace_id))throw err(409,'Verifică mai întâi operațiunea în curs.');await env.DB.batch([sql(env,"DELETE FROM integration_checks WHERE workspace_id=? AND provider='saga'",u.workspace_id),audit(env,u,'saga.disconnected',u.workspace_id)]);return json({ok:true})}
 const sm=p.match(/^\/api\/exports\/([a-f0-9-]+)\/saga$/);
 if(sm&&m==='POST'){accountant(u);const b=await body();ok(b.confirm===true,'Confirmați trimiterea lotului către SAGA WEB, fără import automat.');const e=await first(env,'SELECT e.*,c.cui FROM exports e JOIN clients c ON c.id=e.client_id AND c.workspace_id=e.workspace_id WHERE e.id=? AND e.workspace_id=?',sm[1],u.workspace_id);if(!e)throw err(404,'Export inexistent.');const key=canonicalRecoveryObjectKey('export',e);if(!key||e.object_key!==key)throw err(404,'Fișier export indisponibil.');if(e.saga_state!=='not_sent')throw err(409,'Lotul a fost deja încercat. Verificați modulul Import date în SAGA; nu retrimiteți automat.');
 const s=await first(env,'SELECT state,encrypted FROM saga_connections WHERE workspace_id=?',u.workspace_id);if(!s||s.state!=='ready')throw err(409,'Conectați sau reautorizați SAGA WEB.');const credential=await crypt(env,'decrypt',s.encrypted),o=await env.FILES.get(key);if(!o)throw err(404,'Fișier export indisponibil.');const xml=await o.text(),filename='F_'+e.cui+'_multiple_'+e.created_at.slice(0,10).replaceAll('-','')+'.xml';
 const transfer={db:env.DB,stmt:(...args)=>sql(env,...args),workspace:u.workspace_id,user:u.id,id:e.id,encrypted:s.encrypted};
 if(!await claimTransfer(transfer))throw err(409,'Lot încercat, verificat manual sau acces temporar limitat. Consultă istoricul SAGA.');
 let result;try{result=await submitSagaBatch({key:credential.key,company:e.cui,filename,xml});}catch{result={state:'unknown',httpStatus:0,token:null,reauthorize:true}}
 const newEncrypted=result.token?await crypt(env,'encrypt',{key:result.token}):s.encrypted;
 if(!await finishTransfer(transfer,newEncrypted,result,uuid()))throw err(409,'Starea operațiunii s-a schimbat. Verifică istoricul și Import date în SAGA înainte de orice altă acțiune.');
 return json({state:result.state,httpStatus:result.httpStatus,retryAfter:result.retryAfter??null});}
 return null;
}
