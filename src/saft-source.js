import {inspectSaftLedgerControls} from './saft-ledger-controls.js';
import {readBoundedBytes,readBoundedJSON} from './request-limits.js';
import {inspectSaftSource,SaftSourceError,SAFT_SOURCE_LIMITS,SAFT_SOURCE_MODEL_VERSION} from './saft-source-model.js';

const id=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const clientId=x=>typeof x==='string'&&x.length<=80&&/^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(x)&&!/\s/.test(x);
const hashOk=x=>typeof x==='string'&&x.length===64&&/^[a-f0-9]{64}$/.test(x);
const safeParserCodes=new Set(['bytes','encoding','xml','root','namespace']);
const ownerSession="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const snapshotSQL="SELECT r.revision,r.form_code,r.report_period,r.state,r.declaration_doc,r.receipt_doc,c.cui AS client_cui,d.id AS document_id,d.kind,d.status AS document_status,d.mime,d.object_key,d.sha256 FROM declaration_work r JOIN clients c ON c.id=r.client_id AND c.workspace_id=r.workspace_id LEFT JOIN documents d ON d.id=r.declaration_doc AND d.workspace_id=r.workspace_id AND d.client_id=r.client_id WHERE r.id=? AND r.client_id=? AND r.workspace_id=? AND "+ownerSession;
const sameSnapshot=(a,b)=>b&&Object.keys(a).every(k=>a[k]===b[k]);
const xmlMetadata=o=>o?.httpMetadata?.contentType==='application/xml'&&!o.httpMetadata.contentEncoding;
const stop=async o=>{try{await o?.body?.cancel()}catch{}};

// Inspection is a read-only diagnostic of an already-linked original.
// No new document, declaration state, receipt matching or external validation.
// The generic Worker pilot action quota may count the explicit POST.
export async function handleSaftSource(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/saft-source/inspect')return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(req.method!=='POST'||url.search)throw h.err(405,'Metodă nepermisă.');
 const token=h.tokenFrom(req);if(typeof token!=='string'||token.length!==64||!hashOk(token))throw h.err(401,'Autentificare necesară.');
 const sessionHash=await h.sha(token);
 const sessionArgs=()=>[sessionHash,u.id,h.now(),u.workspace_id];
 if(!await h.first(env,'SELECT 1 AS allowed WHERE '+ownerSession,...sessionArgs()))throw h.err(403,'Doar proprietarul cabinetului are acces.');
 const b=await readBoundedJSON(req,h.err,1024),keys=['client','record','revision','document','confirm'];
 h.ok(Object.keys(b).length===keys.length&&Object.keys(b).every(k=>keys.includes(k))&&b.confirm===true&&clientId(b.client)&&id(b.record)&&id(b.revision)&&id(b.document),'Confirmă firma, declarația D406 și originalul asociat.');
 const snapshot=()=>h.first(env,snapshotSQL,b.record,b.client,u.workspace_id,...sessionArgs());
 const s=await snapshot();
 if(!s)throw h.err(404,'Declarație inexistentă.');
 if(s.revision!==b.revision)throw h.err(409,'Declarația s-a modificat. Reîncarcă lista.');
 if(s.form_code!=='D406'||!['prepared','submitted','accepted','rejected'].includes(s.state)||s.declaration_doc!==b.document||s.receipt_doc===b.document||s.document_id!==b.document||s.kind!=='other'||s.document_status==='rejected')throw h.err(409,'Originalul D406 asociat nu este disponibil. Nu folosi recipisa.');
 if(s.mime!=='application/xml')throw h.err(415,'Inspecția locală acceptă doar originalul XML.');
 const key=u.workspace_id+'/'+b.client+'/'+b.document;
 if(s.object_key!==key||!hashOk(s.sha256))throw h.err(409,'Identitatea originalului nu poate fi verificată.');
 let head;try{head=await env.FILES.head(key)}catch{throw h.err(409,'Original indisponibil.');}
 if(!head)throw h.err(404,'Original indisponibil.');
 if(!Number.isSafeInteger(head.size)||head.size<1||head.size>SAFT_SOURCE_LIMITS.bytes)throw h.err(413,'Originalul XML depășește limita inspecției sau este gol.');
 if(!xmlMetadata(head))throw h.err(415,'Metadatele originalului nu indică XML.');
 if(typeof head.etag!=='string'||!head.etag)throw h.err(409,'Identitatea originalului nu poate fi verificată.');
 let obj;try{obj=await env.FILES.get(key,{onlyIf:{etagMatches:head.etag},range:{offset:0,length:head.size}})}catch{throw h.err(409,'Original indisponibil.');}
 if(!obj?.body||obj.etag!==head.etag||obj.version!==head.version||obj.size!==head.size||!xmlMetadata(obj)){await stop(obj);throw h.err(409,'Originalul s-a modificat sau nu este disponibil.');}
 // R2 metadata preflight does not replace the bounded stream read. Reject
 // truncation, unexpected extra bytes and mismatching stored content SHA-256.
 let bytes;try{bytes=await readBoundedBytes({headers:new Headers({'Content-Length':String(head.size)}),body:obj.body},SAFT_SOURCE_LIMITS.bytes,h.err)}catch(e){if(e.status===413)throw e;throw h.err(409,'Original indisponibil.');}
 if(bytes.byteLength!==head.size||await h.sha(bytes)!==s.sha256)throw h.err(409,'Amprenta originalului nu corespunde documentului.');
 let result;
 try{result=await inspectSaftSource(bytes,{clientCui:s.client_cui,reportPeriod:s.report_period});}
 catch(e){
  if(!(e instanceof SaftSourceError)||!safeParserCodes.has(e.code))throw h.err(500,'Inspecția locală nu a putut fi finalizată.');
  result={kind:'saft_d406_source',model_version:SAFT_SOURCE_MODEL_VERSION,namespace:null,byte_length:bytes.byteLength,sha256:s.sha256,official_validation:'not_run',company_match:null,period_match:null,period_comparison_basis:null,metadata:null,issues:[e.code]};
 }
 if(result.sha256!==s.sha256||result.byte_length!==bytes.byteLength||result.official_validation!=='not_run')throw h.err(409,'Inspecția nu corespunde originalului.');
 const ledger_control=inspectSaftLedgerControls(bytes,result);
 // Recheck object version and every selected SQL value, including live
 // session/role, client CUI, document availability and declaration revision.
 let finalHead;try{finalHead=await env.FILES.head(key)}catch{throw h.err(409,'Original indisponibil.');}
 if(!finalHead||finalHead.version!==head.version||finalHead.etag!==head.etag||finalHead.size!==head.size||!xmlMetadata(finalHead)||!sameSnapshot(s,await snapshot()))throw h.err(409,'Originalul, sesiunea sau declarația s-a modificat. Reîncarcă lista.');
 return h.json({client:b.client,record:b.record,revision:b.revision,document:b.document,...result,ledger_control});
}
