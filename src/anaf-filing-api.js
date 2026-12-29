import {readBoundedBytes,readBoundedJSON} from './request-limits.js';
import {createAnafFiling,appendAnafFiling,projectAnafFiling,observeAnafFilingArtifact,ANAF_FILING_CHANNELS,ANAF_FILING_LIMITS} from './anaf-filing-evidence.js';
const BASE='/api/anaf-filing',MAX_PACKETS=25,MAX_DOCUMENTS=100,MAX_AGGREGATE=16*1024*1024,MAX_ARTIFACTS=6;
const id=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(x);
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const exact=(o,k)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).length===k.length&&k.every(x=>Object.hasOwn(o,x));
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id JOIN workspaces w ON w.id=u.workspace_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND s.expires>unixepoch() AND u.workspace_id=? AND u.role='accountant' AND w.access_mode IN ('pilot','private') AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))";
const firmGuard='EXISTS(SELECT 1 FROM clients c WHERE c.workspace_id=? AND c.id=? AND c.cui=?)';
const validDoc="d.kind='other' AND d.status<>'rejected' AND d.source='upload' AND d.mime IN ('application/xml','application/pdf')";
const docStamp="json_array(d.id,d.workspace_id,d.client_id,d.name,d.mime,d.kind,d.status,d.sha256,d.object_key,d.source,d.uploader,d.intake_period,d.updated_at,d.bank_revision)";
const docCols='d.id,d.name,d.mime,d.status,d.sha256,d.object_key,'+docStamp+' AS db_stamp';
const guardDocs='NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS (SELECT 1 FROM documents d WHERE d.id=json_extract(j.value,\'$.document\') AND d.workspace_id=? AND d.client_id=? AND d.uploader=? AND '+validDoc+' AND '+docStamp+"=json_extract(j.value,'$.db_stamp')))";
const headStamp=o=>o?JSON.stringify([o.etag??null,o.version??null,o.size??null,o.httpMetadata?.contentType??null,o.httpMetadata?.contentEncoding??null]):null;
const headValid=(o,row)=>o&&Number.isSafeInteger(o.size)&&o.size>0&&o.size<=ANAF_FILING_LIMITS.artifactBytes&&typeof o.etag==='string'&&o.etag&&typeof o.version==='string'&&o.version&&o.httpMetadata?.contentType===row.mime&&!o.httpMetadata.contentEncoding;
const eventArtifact={ 'validation-observed':'evidence','unsigned-pdf-observed':'pdf','signed-pdf-observed':'signed_pdf','receipt-reviewed':'receipt' };
const json=s=>JSON.parse(s);
const cancel=async o=>{try{await o?.body?.cancel()}catch{}};
const errorMessage='Datele dosarului de depunere sunt nevalide sau nu corespund etapelor. Revizuiește dovezile; Harvest nu confirmă depunerea.';
export async function handleAnafFiling(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==BASE&&!p.startsWith(BASE+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const ws=u.workspace_id,sessionHash=await h.sha(h.tokenFrom(req)),sa=()=>[sessionHash,u.id,h.now(),ws];
 const live=async()=>{if(!await h.first(env,'SELECT 1 AS allowed WHERE '+owner,...sa()))throw h.err(403,'Doar titularul cabinetului pilot are acces.');};
 const reply=async(value,status=200)=>{await live();return h.json(value,status);};
 const firmFor=async client=>{h.ok(id(client),'Alege firma.');return h.checkClient(env,u,client);};
 const getDoc=(client,doc)=>h.first(env,'SELECT '+docCols+' FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.id=? AND d.uploader=? AND '+validDoc,ws,client,doc,u.id);
 const getPacket=(client,packet)=>h.first(env,'SELECT * FROM anaf_filing_packets WHERE workspace_id=? AND client_id=? AND id=?',ws,client,packet);
 const currentHead=async key=>{try{return headStamp(await env.FILES.head(key))}catch{return null}};
 function parseLog(row,events){return {seed:json(row.seed),events:events.map(e=>({event:json(e.event),actor:e.created_by,at:e.created_at,revision:e.seq}))};}
 const project=(log)=>{try{return projectAnafFiling(log)}catch{throw h.err(409,'Istoricul dosarului nu poate fi verificat.');}};
 async function observe(firm,doc,budget){
  const row=await getDoc(firm.id,doc);
  if(!row)throw h.err(404,'Originalul încărcat de titular lipsește.');
  if(row.object_key!==ws+'/'+firm.id+'/'+row.id||!hash(row.sha256))throw h.err(409,'Identitatea originalului nu poate fi verificată.');
  let head;try{head=await env.FILES.head(row.object_key)}catch{}
  if(!head)throw h.err(409,'Originalul nu este disponibil.');
  if(!headValid(head,row)||head.size>budget)throw h.err(413,'Original prea mare sau metadate nevalide.');
  const hs=headStamp(head);let obj;
  try{obj=await env.FILES.get(row.object_key,{onlyIf:{etagMatches:head.etag},range:{offset:0,length:head.size}})}catch{}
  if(!obj?.body||headStamp(obj)!==hs){await cancel(obj);throw h.err(409,'Originalul s-a modificat.');}
  let bytes;try{bytes=await readBoundedBytes({headers:new Headers({'Content-Length':String(head.size)}),body:obj.body},head.size,h.err)}catch(e){if(e.status===413)throw e;throw h.err(409,'Original incomplet.');}
  if(bytes.length!==head.size)throw h.err(409,'Original incomplet.');
  let descriptor;try{descriptor=await observeAnafFilingArtifact({scope:{workspace:ws,client:firm.id,cui:firm.cui},document:row.id,mime:row.mime},bytes)}catch{throw h.err(400,'Containerul PDF/XML nu poate fi inspectat.');}
  if(descriptor.sha256!==row.sha256||await currentHead(row.object_key)!==hs||(await getDoc(firm.id,row.id))?.db_stamp!==row.db_stamp)throw h.err(409,'Originalul sau metadatele s-au modificat.');
  return {descriptor,document:row.id,db_stamp:row.db_stamp,head_stamp:hs,object_key:row.object_key};
 }
 const guard=(firm,observed)=>[JSON.stringify(observed.map(x=>({document:x.document,db_stamp:x.db_stamp}))),ws,firm.id,u.id];
 const artifactStmt=(packet,firm,x,existSql,existArgs)=>h.sql(env,'INSERT INTO anaf_filing_artifacts(packet_id,workspace_id,client_id,document_id,sha256,length,db_stamp,head_stamp) SELECT ?,?,?,?,?,?,?,? WHERE '+existSql,packet,ws,firm.id,x.document,x.descriptor.sha256,x.descriptor.length,x.db_stamp,x.head_stamp,...existArgs);
 const audit=(event,target,existSql,existArgs)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE "+existSql,h.uuid(),ws,u.id,event,target,...existArgs);
 async function persist(stmts,exists){
  try{await env.DB.batch(stmts)}catch(e){if(/anaf_filing_guard|UNIQUE constraint failed/i.test(String(e.message)))throw h.err(409,'Limită, referință reutilizată sau dosar modificat.');throw e}
  if(!await exists())throw h.err(409,'Sesiunea, firma, originalul sau revizia s-au modificat.');
 }
 const projected=(log,firm)=>({...project(log),originals_current:'not_rechecked',firm_identity_current:log.seed.scope.cui===firm.cui});
 await live();
 if(m==='GET'&&p===BASE){
  h.ok([...q.keys()].length===1&&q.getAll('client').length===1,'Alege firma.');const firm=await firmFor(q.get('client'));
  const packets=await h.all(env,'SELECT * FROM anaf_filing_packets WHERE workspace_id=? AND client_id=? ORDER BY created_at DESC,id LIMIT ?',ws,firm.id,MAX_PACKETS+1);
  if(packets.length>MAX_PACKETS)throw h.err(409,'Limita de dosare este depășită.');
  const ev=await h.all(env,'SELECT * FROM anaf_filing_events WHERE workspace_id=? AND client_id=? AND packet_id IN (SELECT value FROM json_each(?)) ORDER BY seq',ws,firm.id,JSON.stringify(packets.map(x=>x.id)));
  const documents=await h.all(env,'SELECT d.id,d.name,d.mime,d.status FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.uploader=? AND '+validDoc+' ORDER BY d.created_at DESC,d.id LIMIT ?',ws,firm.id,u.id,MAX_DOCUMENTS+1);
  if((await firmFor(firm.id)).cui!==firm.cui)throw h.err(409,'Firma s-a modificat.');
  return reply({client:{id:firm.id,name:firm.name,cui:firm.cui},packets:packets.map(x=>projected(parseLog(x,ev.filter(y=>y.packet_id===x.id)),firm)),documents:documents.slice(0,MAX_DOCUMENTS),documents_truncated:documents.length>MAX_DOCUMENTS,official_links:ANAF_FILING_CHANNELS,limits:{...ANAF_FILING_LIMITS,aggregateBytes:MAX_AGGREGATE,packets:MAX_PACKETS,artifacts:MAX_ARTIFACTS},pilot_only:true});
 }
 if(m!=='POST'||url.search||![BASE,BASE+'/event'].includes(p))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'anaf-filing-'+ws);
 const b=await readBoundedJSON(req,h.err,24_000);const firm=await firmFor(b.client),ctx={scope:{workspace:ws,client:firm.id,cui:firm.cui},actor:u.id,now:new Date().toISOString()},fg=[ws,firm.id,firm.cui];
 if(p===BASE){
  h.ok(exact(b,['client','report','source_document','confirm'])&&b.confirm===true&&id(b.source_document),'Confirmă dosarul și originalul.');
  const o=await observe(firm,b.source_document,MAX_AGGREGATE),packet=h.uuid();let log;
  try{log=createAnafFiling({packet,scope:ctx.scope,report:b.report,source:o.descriptor,confirm:true},ctx);}catch{throw h.err(400,errorMessage);}
  const exists='EXISTS(SELECT 1 FROM anaf_filing_packets WHERE id=? AND workspace_id=? AND client_id=?)',exArgs=[packet,ws,firm.id];
  const ins=h.sql(env,'INSERT INTO anaf_filing_packets(id,workspace_id,client_id,cui,seed,source_doc,created_by,created_at) SELECT ?,?,?,?,?,?,?,? WHERE '+owner+' AND '+firmGuard+' AND '+guardDocs,packet,ws,firm.id,firm.cui,JSON.stringify(log.seed),o.document,u.id,ctx.now,...sa(),...fg,...guard(firm,[o]));
  if(await currentHead(o.object_key)!==o.head_stamp)throw h.err(409,'Originalul s-a modificat.');
  await persist([ins,artifactStmt(packet,firm,o,exists,exArgs),audit('anaf_filing.created',packet,exists,exArgs)],()=>getPacket(firm.id,packet));
  return reply({packet:projected(log,firm)},201);
 }
 h.ok(exact(b,['client','packet','revision','event'])&&id(b.packet)&&Number.isSafeInteger(b.revision)&&b.revision>=0&&b.event&&typeof b.event==='object'&&!Array.isArray(b.event)&&b.event.confirm===true&&!Object.hasOwn(b.event,'binding'),'Confirmă dosarul, revizia și etapa.');
 const row=await getPacket(firm.id,b.packet);if(!row)throw h.err(404,'Dosar inexistent.');if(row.cui!==firm.cui)throw h.err(409,'Identitatea firmei s-a modificat.');
 const events=await h.all(env,'SELECT * FROM anaf_filing_events WHERE packet_id=? AND workspace_id=? AND client_id=? ORDER BY seq',row.id,ws,firm.id),log=parseLog(row,events),view=project(log);
 if(view.revision!==b.revision)throw h.err(409,'Revizia s-a modificat.');
 const refs=await h.all(env,'SELECT * FROM anaf_filing_artifacts WHERE packet_id=? AND workspace_id=? AND client_id=? ORDER BY document_id',row.id,ws,firm.id),observed=[];
 // Replay identifies precisely the descriptors expected in this immutable ledger;
 // don't let absent or unexpected artifact rows silently pass as an empty list.
 const byDoc=new Map([[log.seed.source.document,log.seed.source]]);
 for(const e of log.events){const field=eventArtifact[e.event.kind];if(field)byDoc.set(e.event[field].document,e.event[field]);}
 if(refs.length>MAX_ARTIFACTS||refs.length!==byDoc.size||refs.some(r=>!byDoc.has(r.document_id)))throw h.err(409,'Legăturile originalelor lipsesc.');
 let budget=MAX_AGGREGATE;
 for(const ref of refs){
  const o=await observe(firm,ref.document_id,budget),a=byDoc.get(ref.document_id);budget-=o.descriptor.length;
  if(o.db_stamp!==ref.db_stamp||o.head_stamp!==ref.head_stamp||o.descriptor.sha256!==ref.sha256||o.descriptor.length!==ref.length||a.sha256!==ref.sha256||a.length!==ref.length||a.mime!==o.descriptor.mime)throw h.err(409,'Un original istoric s-a modificat; nu continuăm.');
  observed.push(o);
 }
 const event={...b.event,binding:view.binding},field=Object.hasOwn(eventArtifact,event.kind)?eventArtifact[event.kind]:null;let add=null;
 if(field){
  h.ok(id(event[field]),'Alege originalul etapei.');let o=observed.find(x=>x.document===event[field]);
  if(!o){if(observed.length>=MAX_ARTIFACTS)throw h.err(409,'Limita de șase originale a dosarului pilot este atinsă.');o=await observe(firm,event[field],budget);budget-=o.descriptor.length;observed.push(o);add=o;}
  event[field]=o.descriptor;
 }
 let next;try{next=appendAnafFiling(log,event,b.revision,ctx)}catch{throw h.err(409,errorMessage);}
 const newEvent=next.events.at(-1),eid=h.uuid(),seq=newEvent.revision,externalIndex=event.kind==='submission-index-observed'?event.index:null;
 for(const x of observed)if(await currentHead(x.object_key)!==x.head_stamp)throw h.err(409,'Un original s-a modificat.');
 const exists='EXISTS(SELECT 1 FROM anaf_filing_events WHERE id=? AND packet_id=? AND workspace_id=? AND client_id=?)',exArgs=[eid,row.id,ws,firm.id];
 const cas='EXISTS(SELECT 1 FROM anaf_filing_packets p WHERE p.id=? AND p.workspace_id=? AND p.client_id=? AND p.cui=? AND p.seed=? AND (SELECT coalesce(max(e.seq),0) FROM anaf_filing_events e WHERE e.packet_id=p.id)=?)';
 const ins=h.sql(env,'INSERT INTO anaf_filing_events(id,packet_id,workspace_id,client_id,seq,event,external_index,created_by,created_at) SELECT ?,?,?,?,?,?,?,?,? WHERE '+owner+' AND '+firmGuard+' AND '+cas+' AND '+guardDocs,eid,row.id,ws,firm.id,seq,JSON.stringify(newEvent.event),externalIndex,u.id,newEvent.at,...sa(),...fg,row.id,ws,firm.id,firm.cui,row.seed,b.revision,...guard(firm,observed));
 const stmts=[ins];if(add)stmts.push(artifactStmt(row.id,firm,add,exists,exArgs));stmts.push(audit('anaf_filing.observation',row.id,exists,exArgs));
 await persist(stmts,()=>h.first(env,'SELECT id FROM anaf_filing_events WHERE id=? AND packet_id=? AND workspace_id=? AND client_id=?',...exArgs));
 return reply({packet:projected(next,firm)},201);
}
