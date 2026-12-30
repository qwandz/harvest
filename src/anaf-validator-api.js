import {isPilot} from './plans.js';
import {canonicalRecoveryObjectKey} from './recovery-integrity-model.js';
import {readBoundedBytes,readBoundedJSON} from './request-limits.js';
import {ANAF_VALIDATOR_BASE,ANAF_VALIDATOR_CODES,MAX_XML_BYTES,preflightAnafXml,validateAnafXml} from './anaf-validator-foundation.js';
const PREFIX='/api/anaf-validator/';
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(s);
const hex=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const enabled=(env,u)=>!isPilot(u)&&env.ANAF_VALIDATOR_ENABLED==='true'&&env.ANAF_VALIDATOR_PROD_ENABLED==='true';
const fixture=code=>new TextEncoder().encode('<?xml version="1.0" encoding="UTF-8"?><ExempluFictivHarvest><Cod>'+code+'</Cod><Nota>Nu este declaratie ANAF. Exclusiv test.</Nota></ExempluFictivHarvest>');
const fixtureTransport=async()=>Response.json({stare:'ok',trace_id:'00000000000000000000000000000000'});
const OWNER_GUARD="EXISTS(SELECT 1 FROM clients c JOIN workspaces w ON w.id=c.workspace_id JOIN users a ON a.workspace_id=w.id AND a.id=? AND a.role='accountant' JOIN sessions s ON s.user_id=a.id AND s.hash=? AND s.expires>? LEFT JOIN team_members tm ON tm.user_id=a.id WHERE c.id=? AND c.workspace_id=? AND c.cui=? AND tm.user_id IS NULL AND (?='mock' OR w.access_mode!='pilot'))";
const DOCUMENT_GUARD="(?='mock' OR EXISTS(SELECT 1 FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.sha256=? AND d.object_key=? AND d.kind='other' AND d.mime='application/xml'))";
export async function handleAnafValidator(req,env,u,h){
 const url=new URL(req.url);if(!url.pathname.startsWith(PREFIX))return null;h.accountant(u);const op=url.pathname.slice(PREFIX.length),method=req.method;
 if(op==='status'&&method==='GET')return h.json({enabled:enabled(env,u),codes:ANAF_VALIDATOR_CODES,limitBytes:MAX_XML_BYTES,productionEndpoint:ANAF_VALIDATOR_BASE,filing:false});
 const session=await h.sha(h.tokenFrom(req));
 if(op==='documents'&&method==='GET'){
  if(isPilot(u))throw h.err(403,'Pilotul utilizează exclusiv XML-ul fictiv generat local.');
  const id=url.searchParams.get('client_id');if(!validId(id))throw h.err(400,'Alege firma.');const c=await h.checkClient(env,u,id);
  const rows=await h.all(env,"SELECT id,name,intake_period,created_at,sha256 FROM documents WHERE workspace_id=? AND client_id=? AND kind='other' AND mime='application/xml' AND object_key=workspace_id||'/'||client_id||'/'||id ORDER BY created_at DESC,id LIMIT 100",u.workspace_id,c.id);
  return h.json({client_id:c.id,documents:rows.map(d=>({id:d.id,name:d.name,period:d.intake_period,created_at:d.created_at,sha256:d.sha256}))});
 }
 if(method!=='POST'||!['preview','run'].includes(op))throw h.err(404,'Operațiune de validare necunoscută.');
 await h.limit(req,env,'anaf-validator-'+op);const b=await readBoundedJSON(req,h.err,4096);
 if(!validId(b.client_id)||!ANAF_VALIDATOR_CODES.includes(b.code)||!['mock','production'].includes(b.mode))throw h.err(400,'Selectează firma, modul și un cod oficial disponibil.');
 if(b.mode==='production'&&isPilot(u))throw h.err(403,'Pilotul nu utilizează documente reale.');
 if(op==='run'&&b.mode==='production'&&!enabled(env,u))throw h.err(403,'Transmiterea oficială este dezactivată.');
 const c=await h.checkClient(env,u,b.client_id),mode=b.mode,fileId=mode==='mock'?'synthetic-'+b.code:b.document_id;
 if(!validId(fileId)||mode==='mock'&&b.document_id!==undefined)throw h.err(400,'Selectează exact originalul sau exemplul generat local.');
 const ownerArgs=()=>[u.id,session,h.now(),c.id,u.workspace_id,c.cui,mode];
 const current=async()=>!!await h.first(env,'SELECT 1 AS ok WHERE '+OWNER_GUARD,...ownerArgs());
 if(!await current())throw h.err(409,'Firma sau sesiunea s-a schimbat.');
 let bytes,doc=null,key='',name='Exemplu-fictiv-Harvest-'+b.code+'.xml';
 if(mode==='mock')bytes=fixture(b.code);else{
  doc=await h.first(env,"SELECT id,workspace_id,client_id,object_key,sha256,name FROM documents WHERE workspace_id=? AND client_id=? AND id=? AND kind='other' AND mime='application/xml'",u.workspace_id,c.id,fileId);
  if(!doc||!hex(doc.sha256))throw h.err(404,'Originalul XML nu este disponibil pentru această firmă.');key=canonicalRecoveryObjectKey('document',doc);if(!key||doc.object_key!==key)throw h.err(404,'Originalul XML nu este disponibil.');
  const o=await env.FILES.get(key);if(!o||!Number.isSafeInteger(o.size)||o.size<1||o.size>MAX_XML_BYTES||!o.body)throw h.err(422,'Originalul depășește limita de 2 MiB sau lipsește.');
  bytes=await readBoundedBytes(new Response(o.body),MAX_XML_BYTES,h.err);if(bytes.byteLength!==o.size)throw h.err(409,'Originalul s-a modificat.');name=doc.name;
 }
 let evidence;try{evidence=await preflightAnafXml(bytes);}catch{throw h.err(422,'XML-ul nu a trecut inspecția locală UTF-8 și de siguranță. Nu s-a transmis nimic.');}
 if(doc&&doc.sha256!==evidence.sha256)throw h.err(409,'Amprenta originalului nu corespunde. Nu se transmite nimic.');
 const documentArgs=[mode,u.workspace_id,c.id,fileId,evidence.sha256,key],details={client_id:c.id,code:b.code,mode,document_id:mode==='mock'?null:fileId,name,sha256:evidence.sha256,bytes:evidence.bytes,preflight:'structure_only',identity:'not_checked',destination:mode==='production'?ANAF_VALIDATOR_BASE+b.code:null,filing:false};
 const sourceCurrent=async()=>!!await h.first(env,'SELECT 1 AS ok WHERE '+OWNER_GUARD+' AND '+DOCUMENT_GUARD,...ownerArgs(),...documentArgs);
 if(!await sourceCurrent())throw h.err(409,'Firma, documentul sau sesiunea s-a schimbat.');
 if(op==='preview'){
  if(mode==='production'){
   details.history=await h.all(env,`SELECT endpoint,checked_ms,provider_status,message_count,trace_id
    FROM anaf_validation_reports WHERE workspace_id=? AND client_id=? AND document_id=? AND cui=? AND sha256=? AND code=?
    AND ${OWNER_GUARD} AND ${DOCUMENT_GUARD} ORDER BY checked_ms DESC,id DESC LIMIT 5`,
    u.workspace_id,c.id,fileId,c.cui,evidence.sha256,b.code,...ownerArgs(),...documentArgs);
  }
  if(mode==='production'&&!enabled(env,u))return h.json({...details,canRun:false,challenge:null});
  const raw=h.rand(),stamp=Date.now(),expires=stamp+300000;
  const batch=await env.DB.batch([h.sql(env,'DELETE FROM anaf_validation_challenges WHERE expires_ms<=? OR (workspace_id=? AND owner_id=? AND session_hash=? AND client_id=?)',stamp,u.workspace_id,u.id,session,c.id),h.sql(env,'INSERT INTO anaf_validation_challenges(hash,workspace_id,owner_id,session_hash,client_id,cui,file_id,mode,declaration_code,sha256,byte_count,created_ms,expires_ms) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE '+OWNER_GUARD+' AND '+DOCUMENT_GUARD,await h.sha(raw),u.workspace_id,u.id,session,c.id,c.cui,fileId,mode,b.code,evidence.sha256,evidence.bytes,stamp,expires,...ownerArgs(),...documentArgs)]);
  if(!batch[1].meta.changes)throw h.err(409,'Firma, documentul sau sesiunea s-a schimbat.');return h.json({...details,canRun:true,challenge:raw,expires_ms:expires});
 }
 if(!hex(b.challenge)||b.confirm!==true||b.acknowledgement!==(mode==='mock'?'synthetic-no-network':'original-xml-to-anaf')||b.sha256!==evidence.sha256)throw h.err(400,'Confirmă explicit destinația și amprenta exactă.');
 const stamp=Date.now();
 const consumed=await h.first(env,'DELETE FROM anaf_validation_challenges WHERE hash=? AND workspace_id=? AND owner_id=? AND session_hash=? AND client_id=? AND cui=? AND file_id=? AND mode=? AND declaration_code=? AND sha256=? AND byte_count=? AND expires_ms>? AND '+OWNER_GUARD+' AND '+DOCUMENT_GUARD+' RETURNING created_ms,expires_ms',await h.sha(b.challenge),u.workspace_id,u.id,session,c.id,c.cui,fileId,mode,b.code,evidence.sha256,evidence.bytes,stamp,...ownerArgs(),...documentArgs);
 if(!consumed)throw h.err(409,'Confirmarea a expirat, a fost deja utilizată sau nu corespunde originalului. Reia inspecția locală.');
 if(mode==='production'){
  const gate=await h.first(env,'INSERT INTO login_attempts(key,count,window) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1,window=excluded.window WHERE login_attempts.window<=excluded.window-60000 RETURNING count','anaf-validator-global',Date.now());if(!gate)throw h.err(429,'Așteaptă înainte de o altă consultare ANAF și reia inspecția.');
  if(!enabled(env,u)||!await current())throw h.err(409,'Sesiunea sau activarea s-a schimbat.');
  await h.run(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,?,?,?)',h.uuid(),u.workspace_id,u.id,'anaf.validation_attempt',fileId,b.code);
  if(!enabled(env,u)||!await sourceCurrent())throw h.err(409,'Documentul sau accesul s-a schimbat înainte de transmitere.');
 }
 const scope={tenantId:u.workspace_id,companyId:c.id,fileId,mode};let result;try{result=await validateAnafXml({config:{...scope,liveEnabled:enabled(env,u)},request:{...scope,code:b.code},consent:{...scope,purpose:'anaf-xml-validation',explicit:true,consumed:true,code:b.code,sha256:evidence.sha256,confirmedAt:stamp,expiresAt:consumed.expires_ms},xml:bytes,fetcher:mode==='mock'?fixtureTransport:(u,o)=>fetch(u,o)});}catch(e){throw h.err(e?.code==='rate_limited'?429:502,'Răspunsul de validare nu a fost confirmat. Reia inspecția pentru altă încercare; nu s-a făcut depunere.');}
 if(!await sourceCurrent())throw h.err(409,'Sesiunea, firma sau originalul nu mai este disponibil.');
 if(mode==='production'){
  const checked=Date.now();
  const saved=await h.first(env,`INSERT INTO anaf_validation_reports
   (id,workspace_id,client_id,document_id,cui,sha256,code,endpoint,checked_ms,provider_status,message_count,trace_id)
   SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE ${OWNER_GUARD} AND ${DOCUMENT_GUARD} RETURNING id`,
   h.uuid(),u.workspace_id,c.id,fileId,c.cui,evidence.sha256,b.code,details.destination,checked,
   result.providerStatus,result.messageCount,result.traceId,...ownerArgs(),...documentArgs);
  if(!saved)throw h.err(409,'Accesul sau originalul s-a schimbat. Rezultatul nu a fost arhivat.');
  details.checked_ms=checked;
 }
 return h.json({...details,source:mode==='mock'?'synthetic-local':'official-response',providerStatus:mode==='mock'?null:result.providerStatus,messageCount:mode==='mock'?null:result.messageCount,traceId:mode==='mock'?null:result.traceId,filing:false});
}
