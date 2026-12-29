import {isPilot} from './plans.js';
import {canonicalRecoveryObjectKey} from './recovery-integrity-model.js';
import {readBoundedBytes,readBoundedJSON} from './request-limits.js';
import {MAX_XML_BYTES} from './anaf-validator-foundation.js';
import {ANAF_PDF_CODES,ANAF_DAC9_VALIDATOR,ANAF_PDF_MAX_BYTES,anafPdfEndpoint,preflightAnafPdfXml,
 transformAnafXmlToPdf,validateAnafDac9Xml} from './anaf-pdf-foundation.js';

const PREFIX='/api/anaf-pdf/',actions=['pdf','dac9-validation'];
const id=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const cui=s=>typeof s==='string'&&/^[1-9]\d{1,9}$/.test(s);
const eligible="d.kind='other' AND d.mime='application/xml' AND d.status<>'rejected'";
const dbStamp="json_array(d.id,d.workspace_id,d.client_id,d.name,d.mime,d.kind,d.status,d.sha256,d.object_key,d.source,d.uploader,d.intake_period,d.updated_at,d.bank_revision)";
const OWNER="EXISTS(SELECT 1 FROM users a JOIN sessions s ON s.user_id=a.id WHERE a.id=? AND a.workspace_id=? AND a.role='accountant' AND s.hash=? AND s.expires>? AND s.expires>unixepoch() AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=a.id))";
const FIRM="EXISTS(SELECT 1 FROM clients c JOIN workspaces w ON w.id=c.workspace_id WHERE c.id=? AND c.workspace_id=? AND c.cui=? AND (?='mock' OR w.access_mode!='pilot'))";
const DOCUMENT="(?='mock' OR EXISTS(SELECT 1 FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND "+eligible+" AND d.sha256=? AND d.object_key=? AND "+dbStamp+"=?))";
const guard=OWNER+' AND '+FIRM+' AND '+DOCUMENT;
const allowed=(env,u,action)=>!isPilot(u)&&(action==='pdf'?
 env.ANAF_PDF_ENABLED==='true'&&env.ANAF_PDF_PROD_ENABLED==='true':
 env.ANAF_DAC9_VALIDATOR_ENABLED==='true'&&env.ANAF_DAC9_VALIDATOR_PROD_ENABLED==='true');
const headStamp=o=>o?JSON.stringify([o.etag??null,o.version??null,o.size??null,o.httpMetadata?.contentType??null,o.httpMetadata?.contentEncoding??null]):null;
function headValid(o){return o&&Number.isSafeInteger(o.size)&&o.size>0&&o.size<=MAX_XML_BYTES&&
 typeof o.etag==='string'&&o.etag&&typeof o.version==='string'&&o.version&&
 o.httpMetadata?.contentType==='application/xml'&&!o.httpMetadata.contentEncoding;}
const fixture=(code,action)=>new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8"?><ExempluFictivHarvest><Cod>'+code+'</Cod><Actiune>'+action+'</Actiune><Nota>Nu este declaratie ANAF. Exclusiv test local.</Nota></ExempluFictivHarvest>');
const destination=(code,action)=>action==='pdf'?anafPdfEndpoint(code):ANAF_DAC9_VALIDATOR;
const acknowledge=(mode,action)=>mode==='mock'?'synthetic-no-network':action==='pdf'?'original-xml-to-anaf-pdf':'original-xml-to-anaf-dac9-validation';
async function cancel(o){try{await o?.body?.cancel();}catch{}}

export async function handleAnafPdf(req,env,u,h){
 const url=new URL(req.url),path=url.pathname;if(!path.startsWith(PREFIX))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const operation=path.slice(PREFIX.length),method=req.method;
 const session=await h.sha(h.tokenFrom(req)),ownerArgs=()=>[u.id,u.workspace_id,session,h.now()];
 const owner=async()=>!!await h.first(env,'SELECT 1 AS ok WHERE '+OWNER,...ownerArgs());
 if(!await owner())throw h.err(403,'Doar proprietarul cabinetului are acces.');
 if(operation==='status'&&method==='GET'){
  if(url.search)throw h.err(400,'Parametri nevalizi.');
  return h.json({codes:ANAF_PDF_CODES,actions,pdfEnabled:allowed(env,u,'pdf'),dac9ValidationEnabled:allowed(env,u,'dac9-validation'),
   maxXmlBytes:MAX_XML_BYTES,maxPdfBytes:ANAF_PDF_MAX_BYTES,filing:false});
 }
 if(operation==='documents'&&method==='GET'){
  if(isPilot(u))throw h.err(403,'Pilotul utilizează exclusiv XML-ul fictiv generat local.');
  if([...url.searchParams.keys()].join(',')!=='client_id')throw h.err(400,'Alege exact o firmă.');
  const client=url.searchParams.get('client_id');if(!id(client))throw h.err(400,'Alege firma.');
  const c=await h.checkClient(env,u,client);
  const rows=await h.all(env,"SELECT d.id,d.name,d.intake_period,d.created_at,d.sha256 FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND "+eligible+
   " AND d.object_key=d.workspace_id||'/'||d.client_id||'/'||d.id ORDER BY d.created_at DESC,d.id LIMIT 100",u.workspace_id,c.id);
  if(!await h.first(env,'SELECT 1 AS ok WHERE '+OWNER+' AND '+FIRM,...ownerArgs(),c.id,u.workspace_id,c.cui,'production'))throw h.err(409,'Firma sau sesiunea s-a schimbat.');
  return h.json({client_id:c.id,documents:rows.map(d=>({id:d.id,name:d.name,period:d.intake_period,created_at:d.created_at,sha256:d.sha256}))});
 }
 if(method!=='POST'||!['preview','run'].includes(operation)||url.search)throw h.err(404,'Operațiune ANAF necunoscută.');
 await h.limit(req,env,'anaf-pdf-'+operation);
 const b=await readBoundedJSON(req,h.err,4096),mode=b.mode,action=b.action,code=b.code;
 const baseKeys=['client_id','mode','action','code',...(mode==='production'?['document_id']:[])];
 const runKeys=['challenge','sha256','source_version','confirm','acknowledgement',...(mode==='production'?['attest_owner']:[])];
 const keys=[...baseKeys,...(operation==='run'?runKeys:[])];
 if(Object.keys(b).length!==keys.length||Object.keys(b).some(k=>!keys.includes(k))||
  !id(b.client_id)||!['mock','production'].includes(mode)||!actions.includes(action)||!ANAF_PDF_CODES.includes(code)||
  (action==='dac9-validation'&&code!=='DAC9'))throw h.err(400,'Selectează firma, acțiunea, modul și un cod oficial disponibil.');
 if(mode==='production'&&isPilot(u))throw h.err(403,'Pilotul nu utilizează documente reale.');
 if(operation==='run'&&mode==='production'&&!allowed(env,u,action))throw h.err(403,'Transmiterea oficială este dezactivată.');
 const c=await h.checkClient(env,u,b.client_id),fileId=mode==='mock'?'synthetic-'+code+'-'+action:b.document_id;
 if(!id(fileId)||!cui(c.cui))throw h.err(400,'Alege exact firma și originalul XML.');
 const firmArgs=[c.id,u.workspace_id,c.cui,mode];
 if(!await h.first(env,'SELECT 1 AS ok WHERE '+OWNER+' AND '+FIRM,...ownerArgs(),...firmArgs))throw h.err(409,'Firma sau sesiunea s-a schimbat.');
 let bytes,name='Exemplu-fictiv-Harvest-'+code+'.xml',doc,key='',stamp='',hs='';
 if(mode==='mock')bytes=fixture(code,action);
 else{
  doc=await h.first(env,'SELECT d.id,d.workspace_id,d.client_id,d.object_key,d.sha256,d.name,'+dbStamp+
   ' AS db_stamp FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND '+eligible,u.workspace_id,c.id,fileId);
  if(!doc||!hex(doc.sha256)||!(key=canonicalRecoveryObjectKey('document',doc))||key!==doc.object_key)throw h.err(404,'Originalul XML nu este disponibil pentru această firmă.');
  const head=await env.FILES.head(key);
  if(!headValid(head))throw h.err(422,'Originalul nu este disponibil, este neconform sau depășește limita de 2 MiB.');
  hs=headStamp(head);stamp=doc.db_stamp;
  const original=await env.FILES.get(key,{onlyIf:{etagMatches:head.etag}});
  if(!original?.body||headStamp(original)!==hs){await cancel(original);throw h.err(409,'Originalul s-a modificat.');}
  bytes=await readBoundedBytes(new Response(original.body,{headers:{'Content-Length':String(head.size)}}),MAX_XML_BYTES,h.err);
  if(bytes.byteLength!==head.size||headStamp(await env.FILES.head(key))!==hs)throw h.err(409,'Originalul s-a modificat.');
  name=doc.name;
 }
 let evidence;try{evidence=await preflightAnafPdfXml(bytes);}catch{throw h.err(422,'XML-ul nu a trecut inspecția locală. Nu s-a transmis nimic.');}
 if(doc&&doc.sha256!==evidence.sha256)throw h.err(409,'Amprenta originalului nu corespunde. Nu se transmite nimic.');
 const sourceVersion=await h.sha(JSON.stringify([mode,fileId,code,action,evidence.sha256,stamp,hs]));
 const docArgs=[mode,u.workspace_id,c.id,fileId,evidence.sha256,key,stamp];
 const args=()=>[...ownerArgs(),...firmArgs,...docArgs];
 const sourceCurrent=async()=>!!await h.first(env,'SELECT 1 AS ok WHERE '+guard,...args())&&
  (mode==='mock'||headStamp(await env.FILES.head(key))===hs);
 const details={client_id:c.id,code,action,mode,document_id:mode==='mock'?null:fileId,name,sha256:evidence.sha256,source_version:sourceVersion,
  bytes:evidence.bytes,preflight:'structure_only',identity:'not_checked',destination:mode==='production'?destination(code,action):null,filing:false};
 if(!await sourceCurrent())throw h.err(409,'Firma, documentul sau sesiunea s-a schimbat.');
 if(operation==='preview'){
  if(mode==='production'&&!allowed(env,u,action))return h.json({...details,canRun:false,challenge:null});
  const raw=h.rand(),created=Date.now(),expires=created+300000;
  const batch=await env.DB.batch([
   h.sql(env,'DELETE FROM anaf_pdf_challenges WHERE expires_ms<=? OR (workspace_id=? AND owner_id=? AND session_hash=? AND client_id=?)',created,u.workspace_id,u.id,session,c.id),
   h.sql(env,'INSERT INTO anaf_pdf_challenges(hash,workspace_id,owner_id,session_hash,client_id,cui,file_id,mode,action,declaration_code,sha256,source_version,byte_count,created_ms,expires_ms) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE '+guard,
    await h.sha(raw),u.workspace_id,u.id,session,c.id,c.cui,fileId,mode,action,code,evidence.sha256,sourceVersion,evidence.bytes,created,expires,...args())]);
  if(!batch[1].meta.changes||!await sourceCurrent())throw h.err(409,'Firma, documentul sau sesiunea s-a schimbat.');
  return h.json({...details,canRun:true,challenge:raw,expires_ms:expires});
 }
 if(!hex(b.challenge)||b.confirm!==true||b.acknowledgement!==acknowledge(mode,action)||b.sha256!==evidence.sha256||
  b.source_version!==sourceVersion||(mode==='production'&&b.attest_owner!==true))throw h.err(400,'Confirmă explicit firma, originalul, acțiunea, destinația și amprenta exactă.');
 const now=Date.now();
 const consumed=await h.first(env,'DELETE FROM anaf_pdf_challenges WHERE hash=? AND workspace_id=? AND owner_id=? AND session_hash=? AND client_id=? AND cui=? AND file_id=? AND mode=? AND action=? AND declaration_code=? AND sha256=? AND source_version=? AND byte_count=? AND expires_ms>? AND '+guard+' RETURNING created_ms,expires_ms',
  await h.sha(b.challenge),u.workspace_id,u.id,session,c.id,c.cui,fileId,mode,action,code,evidence.sha256,sourceVersion,evidence.bytes,now,...args());
 if(!consumed||!await sourceCurrent())throw h.err(409,'Confirmarea a expirat, a fost deja utilizată sau sursa s-a schimbat. Reia inspecția locală.');
 if(mode==='production'){
  // Shared conservative quota with the existing official validation endpoint.
  const gate=await h.first(env,'INSERT INTO login_attempts(key,count,window) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1,window=excluded.window WHERE login_attempts.window<=excluded.window-60000 RETURNING count','anaf-validator-global',Date.now());
  if(!gate)throw h.err(429,'Așteaptă înainte de o altă consultare ANAF și reia inspecția.');
  if(!allowed(env,u,action)||!await sourceCurrent())throw h.err(409,'Sesiunea, sursa sau activarea s-a schimbat.');
  await h.run(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,?,?,?)',h.uuid(),u.workspace_id,u.id,
   action==='pdf'?'anaf.pdf_attempt':'anaf.dac9_validation_attempt',fileId,code);
  if(!allowed(env,u,action)||!await sourceCurrent())throw h.err(409,'Sursa sau accesul s-a schimbat înainte de transmitere.');
 }
 const scope={tenantId:u.workspace_id,companyId:c.id,fileId,cui:c.cui,code,mode,sourceVersion};
 let result;
 try{
  result=await (action==='pdf'?transformAnafXmlToPdf:validateAnafDac9Xml)({config:{...scope,liveEnabled:allowed(env,u,action),sourceOwnerVerified:mode==='production'&&b.attest_owner===true},
   request:scope,consent:{...scope,purpose:action==='pdf'?'anaf-xml-pdf':'anaf-dac9-validation',explicit:true,consumed:true,sha256:evidence.sha256,
    byteCount:evidence.bytes,confirmedAt:consumed.created_ms,expiresAt:consumed.expires_ms},xml:bytes,
   fetcher:mode==='production'?async(url,options)=>{
    // Recheck after the adapter's asynchronous source digest, immediately before egress.
    if(!allowed(env,u,action)||!await sourceCurrent()||Date.now()>=consumed.expires_ms)throw Error('Source authorization changed');
    return fetch(url,options);
   }:undefined});
 }catch(e){throw h.err(e?.code==='rate_limited'?429:502,'Răspunsul ANAF nu a fost confirmat. Reia inspecția pentru altă încercare; nu s-a făcut depunere.');}
 if(!await sourceCurrent()||(mode==='production'&&!allowed(env,u,action)))throw h.err(409,'Sesiunea, firma sau originalul nu mai este disponibil.');
 if(result.transformed&&result.pdfBytes instanceof Uint8Array){
  const filename='ANAF-'+code+'-'+evidence.sha256.slice(0,12)+'.pdf';
  return new Response(result.pdfBytes,{headers:{'Content-Type':'application/pdf','Content-Disposition':'attachment; filename="'+filename+'"',
   'Content-Length':String(result.pdfSize),'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','X-Harvest-Pdf-Sha256':result.pdfSha256,
   'X-Harvest-Source-Sha256':evidence.sha256,'X-Harvest-Source-Version':sourceVersion,'X-Harvest-Signed':'not-checked','X-Harvest-Filed':'false'}});
 }
 return h.json({...details,source:result.source,providerStatus:result.providerStatus,messageCount:result.messageCount,traceId:result.traceId,transformed:false,filing:false,signed:false});
}
