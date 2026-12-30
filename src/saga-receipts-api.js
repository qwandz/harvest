import {readBoundedJSON} from './request-limits.js';
import {documentData} from './document-integrity.js';
import {validPeriod} from './workflow.js';
import {RECEIPT_BATCH_LIMIT,RECEIPT_PAGE_LIMIT,exactKeys,validReceiptClassification,receiptSourceIssues,receiptClassificationIssues,receiptSourceRevision,receiptCollisionSQL,receiptIdentity,sagaReceiptXML,receiptBuyerForSaga,receiptSourceData} from './saga-receipt.js';
const base='/api/saga-receipts';
const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const segment=x=>typeof x==='string'&&/^[A-Za-z0-9_-]{1,80}$/.test(x);
const digest=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const sourceDate="(CASE WHEN json_valid(d.data) THEN json_extract(d.data,'$.date') END)";
const scope=`(substr(${sourceDate},1,7)=? OR ((${sourceDate} IS NULL OR ${sourceDate}='') AND d.intake_period=?))`;
const collisions=receiptCollisionSQL('d');
const journalConflict="EXISTS(SELECT 1 FROM journal_drafts_source_view j WHERE j.workspace_id=d.workspace_id AND j.client_id=d.client_id AND j.archived_at IS NULL AND (j.source_document_id=d.id OR j.legacy_source_document_id=d.id))";
const select=`SELECT d.id,d.client_id,d.name,d.status,d.data,d.duplicate_key,d.sha256,d.object_key,d.updated_at,d.intake_period,${collisions} AS collision,${journalConflict} AS journal_conflict FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='receipt'`;
const rowRevision=(r,h)=>h.sha(JSON.stringify([r.id,r.status,r.data,r.duplicate_key,r.sha256,r.object_key,r.updated_at,r.intake_period]));
const companyGuard='EXISTS(SELECT 1 FROM clients c WHERE c.id=? AND c.workspace_id=? AND c.cui=? AND c.name=?)';
const guardCount=`(SELECT count(*) FROM documents d JOIN json_each(?) e ON d.id=json_extract(e.value,'$.id') AND d.data=json_extract(e.value,'$.raw') AND d.sha256=json_extract(e.value,'$.sha') AND d.object_key=json_extract(e.value,'$.key') AND d.updated_at=json_extract(e.value,'$.updated') AND d.duplicate_key=json_extract(e.value,'$.identity') WHERE d.workspace_id=? AND d.client_id=? AND d.kind='receipt' AND d.status='approved' AND NOT ${collisions} AND NOT ${journalConflict})=?`;
const expectedRows=rows=>JSON.stringify(rows.map(x=>({id:x.row.id,raw:x.row.data,sha:x.row.sha256,key:x.row.object_key,updated:x.row.updated_at,identity:x.row.duplicate_key,next:JSON.stringify(x.next)})));
const directRows=(r,ids)=>Array.isArray(r?.results)&&r.results.length===ids.length&&new Set(r.results.map(x=>x.id)).size===ids.length&&ids.every(id=>r.results.some(x=>x.id===id));
const issuesFor=(data,c,period,r)=>{
 const issues=receiptSourceIssues(data,c,period);
 if(typeof r.data!=='string'||r.data.length>20000)issues.push('Date detaliate peste limita acestui lot. Verifică separat.');
 if(r.status!=='approved')issues.unshift(r.status==='exported'?'Există deja un fișier exportat pentru acest bon.':'Verifică și aprobă documentul în dosar înainte de clasificare.');
 if(!issues.length&&receiptIdentity(data)!==r.duplicate_key)issues.push('Identitatea bonului nu este confirmată în dosar. Reaprobă originalul.');
 if(r.journal_conflict)issues.push('Bonul are o ciornă contabilă activă. Arhivează ciorna înainte de clasificarea sau exportul separat în SAGA.');
 if(r.collision)issues.push('Document cu același furnizor, număr și dată există deja (bon sau factură). Verifică dublura, inclusiv exporturile.');
 return issues;
};
async function inspectRows(rows,h,c,period){
 return Promise.all(rows.map(async row=>{
  const data=documentData(row.data),revision=await rowRevision(row,h),issues=issuesFor(data,c,period,row);
  let classification=null,stale=false;
  if(data?.sagaReceiptDraft){
   const d=data.sagaReceiptDraft;
   if(d.version===1&&d.source_hash===await receiptSourceRevision(data,c,h.sha)&&validReceiptClassification(d.classification)&&!receiptClassificationIssues(data,c,period,d.classification).length)classification=d.classification;
   else stale=true;
  }
  return {row,data,revision,issues,classification,stale};
 }));
}
const projection=x=>({id:x.row.id,name:x.row.name,status:x.row.status,revision:x.revision,number:x.data?.number||'',date:x.data?.date||'',seller_name:x.data?.seller?.name||'',seller_cui:x.data?.seller?.cui||'',receipt_buyer_cui:x.data?.receiptBuyerCui||'',currency:x.data?.currency||'',net:x.data?.net??null,vat:x.data?.vat??null,total:x.data?.total??null,vat_rate:x.data?.receiptVatRate??null,issues:x.issues,classification:x.classification,stale:x.stale,ready:x.issues.length===0&&!!x.classification});
async function cleanup(env,h,id,key,u){
 // On an ambiguous D1 result, never delete an object if it may be referenced.
 try{const ref=await h.first(env,'SELECT object_key FROM exports WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!ref)await env.FILES.delete(key)}catch{}
}
export async function handleSagaReceipts(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 const hash=await h.sha(h.tokenFrom(req)),sa=()=>[hash,u.id,h.now(),u.workspace_id],owner=()=>h.first(env,'SELECT 1 AS allowed WHERE '+session,...sa());
 if(!await owner())throw h.err(403,'Sesiune indisponibilă.');
 const choose=async(id,period)=>{h.ok(segment(id)&&validPeriod(period),'Alege firma și luna documentului.');return h.checkClient(env,u,id)};
 const load=async(c,period,ids)=>inspectRows(await h.all(env,select+' AND '+scope+' AND d.id IN (SELECT value FROM json_each(?)) ORDER BY d.id',u.workspace_id,c.id,period,period,JSON.stringify(ids)),h,c,period);
 const ca=c=>[c.id,u.workspace_id,c.cui,c.name];
 const bounded=x=>h.ok(new TextEncoder().encode(x).length<900000,'Lotul depășește limita de date. Alege mai puține bonuri.');
 if(p===base&&m==='GET'){
  h.ok([...q.keys()].every(k=>['client','period','page'].includes(k)&&q.getAll(k).length===1),'Filtre nevalide.');
  const period=q.get('period'),c=await choose(q.get('client'),period),page=Number(q.get('page')||'1');h.ok(Number.isInteger(page)&&page>=1&&page<=100&&(!q.has('page')||/^\d+$/.test(q.get('page'))),'Pagina sesiunii este nevalidă.');
  const raw=await h.all(env,select+' AND '+scope+" ORDER BY CASE d.status WHEN 'approved' THEN 0 WHEN 'review' THEN 1 WHEN 'rejected' THEN 2 ELSE 3 END,d.created_at,d.id LIMIT "+(RECEIPT_PAGE_LIMIT+1)+" OFFSET ?",u.workspace_id,c.id,period,period,(page-1)*RECEIPT_PAGE_LIMIT);
  const unknown=await h.first(env,`SELECT count(*) AS n FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind='receipt' AND (${sourceDate} IS NULL OR ${sourceDate}='') AND d.intake_period IS NULL`,u.workspace_id,c.id);
  const rows=await inspectRows(raw.slice(0,RECEIPT_PAGE_LIMIT),h,c,period);
  if(!await owner())throw h.err(403,'Sesiune indisponibilă.');
  return h.json({company:{id:c.id,cui:c.cui,name:c.name},period,page,documents:rows.map(projection),more:raw.length>RECEIPT_PAGE_LIMIT,unassigned:unknown?.n??0,batch_limit:RECEIPT_BATCH_LIMIT});
 }
 if([...q.keys()].length||m!=='POST'||!['/classify','/preview','/confirm'].some(x=>p===base+x))throw h.err(405,'Operațiune indisponibilă.');
 await h.limit(req,env,'saga-receipts-'+u.id);
 const b=await readBoundedJSON(req,h.err,60000);
 if(p===base+'/classify'){
  h.ok(exactKeys(b,['client_id','period','items'])&&Array.isArray(b.items)&&b.items.length>=1&&b.items.length<=RECEIPT_BATCH_LIMIT&&b.items.every(i=>exactKeys(i,['id','revision','classification'])&&segment(i.id)&&digest(i.revision)&&validReceiptClassification(i.classification))&&new Set(b.items.map(i=>i.id)).size===b.items.length,'Completează și confirmă tratamentul pentru 1–40 bonuri unice.');
  const c=await choose(b.client_id,b.period),rows=await load(c,b.period,b.items.map(i=>i.id));
  if(rows.length!==b.items.length)throw h.err(409,'Documentele selectate nu mai sunt disponibile în această lună.');
  for(const x of rows){
   const i=b.items.find(y=>y.id===x.row.id);
   if(i.revision!==x.revision||x.issues.length)throw h.err(409,'Un bon s-a modificat sau este blocat. Reîncarcă dosarul.');
   const issues=receiptClassificationIssues(x.data,c,b.period,i.classification);if(issues.length)throw h.err(400,issues.join(' '));
   x.next={...receiptSourceData(x.data),sagaReceiptDraft:{version:1,source_hash:await receiptSourceRevision(x.data,c,h.sha),classification:i.classification}};
  }
  const expected=expectedRows(rows),auditId=h.uuid();bounded(expected);
  const results=await env.DB.batch([
   h.sql(env,`INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE ${session} AND ${companyGuard} AND ${guardCount} RETURNING id`,auditId,u.workspace_id,u.id,'saga.receipts_classified',c.id,String(rows.length),...sa(),...ca(c),expected,u.workspace_id,c.id,rows.length),
   h.sql(env,`UPDATE documents SET data=(SELECT json_extract(e.value,'$.next') FROM json_each(?) e WHERE json_extract(e.value,'$.id')=documents.id),updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND kind='receipt' AND status='approved' AND id IN (SELECT json_extract(value,'$.id') FROM json_each(?)) AND EXISTS(SELECT 1 FROM audit WHERE id=?) RETURNING id`,expected,u.workspace_id,c.id,expected,auditId)
  ]);
  if(!directRows(results[0],[auditId])||!directRows(results[1],rows.map(x=>x.row.id)))throw h.err(409,'Sursa, sesiunea sau dublurile s-au schimbat. Reîncarcă înainte de clasificare.');
  return h.json({saved:rows.length});
 }
 const confirm=p===base+'/confirm';
 h.ok(exactKeys(b,confirm?['client_id','period','ids','preview_sha256','confirm']:['client_id','period','ids'])&&Array.isArray(b.ids)&&b.ids.length>=1&&b.ids.length<=RECEIPT_BATCH_LIMIT&&b.ids.every(segment)&&new Set(b.ids).size===b.ids.length&&(!confirm||b.confirm===true&&digest(b.preview_sha256)),'Alege 1–40 bonuri clasificate și confirmă previzualizarea exactă.');
 const c=await choose(b.client_id,b.period),rows=await load(c,b.period,b.ids);
 if(rows.length!==b.ids.length||rows.some(x=>x.issues.length||!x.classification))throw h.err(409,'Toate bonurile din lot trebuie să fie aprobate, clasificate și fără dubluri. Reîncarcă selecția.');
 const ids=rows.map(x=>x.row.id),preview_sha256=await h.sha(JSON.stringify({company:{id:c.id,cui:c.cui,name:c.name},period:b.period,rows:rows.map(x=>[x.row.id,x.revision,x.classification])}));
 const totals=rows.reduce((a,x)=>{for(const k of ['net','vat','total'])a[k]+=Math.round(x.data[k]*100);return a},{net:0,vat:0,total:0});
 if(!confirm){
  if(!await owner())throw h.err(403,'Sesiune indisponibilă.');
  return h.json({company:{id:c.id,cui:c.cui,name:c.name},period:b.period,ids,preview_sha256,documents:rows.map(projection),totals:Object.fromEntries(Object.entries(totals).map(([k,v])=>[k,(v/100).toFixed(2)]))});
 }
 if(preview_sha256!==b.preview_sha256)throw h.err(409,'Lotul sau firma s-a modificat după previzualizare. Verifică din nou.');
 let xml;try{xml=sagaReceiptXML(rows.map(x=>({id:x.row.id,data:x.data,classification:x.classification})),c,b.period)}catch(e){throw h.err(400,e.message)}
 for(const x of rows)x.next={...receiptSourceData(x.data),sagaReceipt:{version:1,source_hash:await receiptSourceRevision(x.data,c,h.sha),classification:x.classification,buyer_cui:receiptBuyerForSaga(x.data,c,x.classification)}};
 const id=h.uuid(),key=u.workspace_id+'/exports/'+id,expected=expectedRows(rows),idsJson=JSON.stringify(ids);bounded(expected);
 if(!await owner())throw h.err(403,'Sesiune indisponibilă.');
 await h.reservePilot(env,u,{bytes:new TextEncoder().encode(xml).length,exports:1});
 await env.FILES.put(key,xml,{httpMetadata:{contentType:'application/xml'}});
 let r;
 try{r=await env.DB.batch([
   h.sql(env,`INSERT INTO exports(id,workspace_id,client_id,user_id,document_ids,object_key) SELECT ?,?,?,?,?,? WHERE ${session} AND ${companyGuard} AND ${guardCount} RETURNING id`,id,u.workspace_id,c.id,u.id,idsJson,key,...sa(),...ca(c),expected,u.workspace_id,c.id,rows.length),
   h.sql(env,`UPDATE documents SET status='exported',data=(SELECT json_extract(e.value,'$.next') FROM json_each(?) e WHERE json_extract(e.value,'$.id')=documents.id),updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND kind='receipt' AND status='approved' AND id IN (SELECT value FROM json_each(?)) AND EXISTS(SELECT 1 FROM exports WHERE id=?) RETURNING id`,expected,u.workspace_id,c.id,idsJson,id),
   h.sql(env,`INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM exports WHERE id=?)`,h.uuid(),u.workspace_id,u.id,'export.created',id,rows.length+' bonuri',id)
  ]);
 }catch(e){await cleanup(env,h,id,key,u);if(/journal_source_export_conflict|constraint failed/i.test(String(e.message)))throw h.err(409,'Bonurile au o legătură contabilă sau s-au modificat. Verifică înainte de export.');throw e}
 if(!directRows(r[0],[id])){await cleanup(env,h,id,key,u);throw h.err(409,'Sursa, sesiunea sau dublurile s-au schimbat. Lotul nu a fost creat.')}
 if(!directRows(r[1],ids))throw h.err(409,'Starea lotului necesită verificare manuală. Nu repeta exportul.');
 return h.json({id,count:rows.length,state:'file_created'},201);
}
