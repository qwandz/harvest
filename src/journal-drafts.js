import {readBoundedJSON} from './request-limits.js';
import {decimalBani} from './commercial-drafts.js';
import {validDueDate} from './workflow.js';
import {readJournalSource,sourceInput,sourceProblem} from './document-journal-source.js';
export const JOURNAL_LIMITS={drafts:50,lines:20,versions:20};
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const clean=x=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=180&&!/[\u0000-\u001f\u007f]/.test(x)?x.trim():null;
export function journalInput(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||!Object.keys(b).every(k=>['client','revision','entry_date','description','lines','confirm','source'].includes(k))||b.confirm!==true)throw Error('Confirmă salvarea ciornei.');
 const description=clean(b.description);if(!description||!validDueDate(b.entry_date)||!Array.isArray(b.lines)||b.lines.length<2||b.lines.length>JOURNAL_LIMITS.lines)throw Error('Completează data, descrierea și 2–20 poziții.');
 let debit=0,credit=0;
 const lines=b.lines.map(l=>{
  if(!l||typeof l!=='object'||Array.isArray(l)||Object.keys(l).some(k=>!['account_id','account_revision','side','amount'].includes(k))||!uuid(l.account_id)||!uuid(l.account_revision)||!['debit','credit'].includes(l.side))throw Error('Alege un cont de lucru activ și tipul Debit / Credit.');
  const amount=decimalBani(l.amount);if(amount<=0)throw Error('Fiecare sumă trebuie să fie strict pozitivă.');
  if(l.side==='debit')debit+=amount;else credit+=amount;return {account_id:l.account_id,account_revision:l.account_revision,side:l.side,amount};
 });
 if(debit!==credit)throw Error('Totalul Debit trebuie să fie egal cu totalul Credit.');
 return {entry_date:b.entry_date,description,lines,totals:{debit,credit}};
}
function projection(r){
 const lines=JSON.parse(r.lines),totals={debit:0,credit:0};for(const l of lines)totals[l.side]+=l.amount;
 return {id:r.id,client_id:r.client_id,entry_date:r.entry_date,description:r.description,lines,revision:r.revision,created_at:r.created_at,updated_at:r.updated_at,archived_at:r.archived_at,source_state:r.source_state??'manual',source_document_id:r.source_document_id??r.legacy_source_document_id??null,source_document_minor:r.source_document_minor??null,totals};
}
export async function handleJournalDrafts(req,env,u,h){
 const url=new URL(req.url),base='/api/journal-drafts',p=url.pathname,m=req.method;
 if(p!==base&&!p.startsWith(base+'/'))return null;h.accountant(u);
 if(p===base+'/source'){
  if(m!=='GET')throw h.err(405,'Metodă nepermisă.');
  const client=url.searchParams.get('client'),document=url.searchParams.get('document');
  h.ok([...url.searchParams.keys()].length===2&&client&&uuid(document),'Alege firma și documentul.');
  await h.checkClient(env,u,client);return h.json({source:await readJournalSource(env,u,h,client,document)});
 }
 const history=p.match(/^\/api\/journal-drafts\/([a-f0-9-]{36})\/history$/);if(history){
  if(m!=='GET')throw h.err(405,'Metodă nepermisă.');if(url.search)throw h.err(400,'Parametri nevalizi.');
  const draft=await h.first(env,'SELECT d.id,d.source_document_id,d.source_document_revision,d.source_document_hash,d.source_document_minor FROM journal_drafts d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.id=? AND d.workspace_id=?',history[1],u.workspace_id);if(!draft)throw h.err(404,'Ciornă inexistentă.');
  const rows=await h.all(env,'SELECT v.version_no,v.event,v.entry_date,v.description,v.lines,v.saved_at,v.archived_at FROM journal_draft_versions v JOIN journal_drafts d ON d.id=v.draft_id WHERE v.draft_id=? AND d.workspace_id=? ORDER BY v.version_no DESC LIMIT 21',draft.id,u.workspace_id);
  const versions=rows.map(r=>{const data=projection(r);return {version_no:r.version_no,event:r.event,saved_at:r.saved_at,archived_at:r.archived_at,entry_date:r.entry_date,description:r.description,lines:data.lines.map(({code,name,side,amount})=>({code,name,side,amount})),totals:data.totals};});
  return h.json({versions,edit_limit:JOURNAL_LIMITS.versions,archive_reserved:true,source:draft.source_document_id?{document_id:draft.source_document_id,revision:draft.source_document_revision,digest:draft.source_document_hash,minor:draft.source_document_minor}:null});
 }
 const match=p.match(/^\/api\/journal-drafts\/([a-f0-9-]{36})(\/archive)?$/),id=match?.[1],archive=!!match?.[2];
 if(p!==base&&!id)throw h.err(404,'Ciornă inexistentă.');
 const keys=[...url.searchParams.keys()];
 if(p===base&&m==='GET'){
 const client=url.searchParams.get('client');h.ok(keys.length===1&&keys[0]==='client'&&client,'Alege firma.');await h.checkClient(env,u,client);
 return h.json({drafts:(await h.all(env,'SELECT * FROM journal_drafts_source_view WHERE workspace_id=? AND client_id=? ORDER BY entry_date DESC,id DESC LIMIT 50',u.workspace_id,client)).map(projection),limits:JOURNAL_LIMITS});
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 if(!((p===base&&m==='POST')||(id&&!archive&&m==='PATCH')||(id&&archive&&m==='POST')))throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,16_384),revision=h.uuid();
 let row;if(id){row=await h.first(env,'SELECT * FROM journal_drafts_source_view WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!row)throw h.err(404,'Ciornă inexistentă.');if(row.archived_at||b?.revision!==row.revision)throw h.err(409,'Ciorna a fost modificată sau arhivată. Reîncarcă lista.');}
 const audit=(action,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,target);
 try{
 if(archive){
 h.ok(b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>['revision','confirm'].includes(k))&&b.confirm===true,'Confirmă arhivarea.');
 await env.DB.batch([h.sql(env,'UPDATE journal_drafts SET archived_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP,revision=? WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL',revision,id,u.workspace_id,row.revision),audit('journal_draft.archived',id)]);
 }else{
 let input;try{input=journalInput(b)}catch(e){throw h.err(400,e.message)}
 h.ok(id?!Object.hasOwn(b,'client'):typeof b.client==='string'&&!Object.hasOwn(b,'revision'),'Alege firma; firma unei ciorne nu se poate schimba.');
 const client=id?row.client_id:(await h.checkClient(env,u,b.client)).id;
 let source=null;
 if(id){
  h.ok(!Object.hasOwn(b,'source'),'Sursa documentului rămâne fixă pentru ciornă.');
  if(['stale','legacy_unverified'].includes(row.source_state))throw h.err(409,sourceProblem);
  if(row.source_state==='current'&&(input.entry_date!==row.entry_date||input.totals.debit!==row.source_document_minor))throw h.err(400,'Data și totalul Debit/Credit trebuie să coincidă cu documentul sursă.');
 }else if(Object.hasOwn(b,'source')){
  h.ok(sourceInput(b.source),'Reîncarcă documentul sursă și confirmă revizia.');
  source=await readJournalSource(env,u,h,client,b.source.document_id);
  if(source.existing||source.revision!==b.source.revision||source.digest!==b.source.digest)throw h.err(409,sourceProblem);
  h.ok(input.entry_date===source.date&&input.totals.debit===source.minor,'Data și totalul Debit/Credit trebuie să coincidă cu documentul sursă.');
 }
 // Read only active accounts of the selected firm, and verify the
 // exact same revisions, codes and names again atomically via D1 triggers.
 const accounts=await h.all(env,'SELECT id,code,name,revision FROM work_accounts WHERE workspace_id=? AND client_id=? AND archived_at IS NULL LIMIT 200',u.workspace_id,client),byId=new Map(accounts.map(a=>[a.id,a]));
 const lines=input.lines.map(l=>{const a=byId.get(l.account_id);if(!a||a.revision!==l.account_revision)throw h.err(409,'Un cont de lucru este indisponibil sau a fost modificat. Reîncarcă lista și verifică din nou ciorna.');return {...l,code:a.code,name:a.name};});
 const values=[input.entry_date,input.description,JSON.stringify(lines),revision];
 if(id){
 await env.DB.batch([h.sql(env,'UPDATE journal_drafts SET entry_date=?,description=?,lines=?,revision=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND archived_at IS NULL',...values,id,u.workspace_id,row.revision),audit('journal_draft.updated',id)]);
 }else{
 const newId=h.uuid();
 await env.DB.batch([h.sql(env,'INSERT INTO journal_drafts(id,workspace_id,client_id,created_by,entry_date,description,lines,revision,source_document_id,source_document_revision,source_document_hash,source_document_minor) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',newId,u.workspace_id,client,u.id,...values,source?.document_id??null,source?.revision??null,source?.digest??null,source?.minor??null),audit('journal_draft.created',newId)]);
 return h.json({draft:projection(await h.first(env,'SELECT * FROM journal_drafts_source_view WHERE id=? AND workspace_id=?',newId,u.workspace_id))},201);
 }
 }
 }catch(e){
 const msg=String(e.message);if(/journal_source_|UNIQUE constraint failed: journal_drafts.source_document_id/.test(msg))throw h.err(409,sourceProblem);if(msg.includes('journal_work_month_sealed'))throw h.err(409,'Luna ciornei este sigilată. Redeschide luna din Sigiliu de lucru lunar înainte de a modifica, muta sau arhiva această ciornă.');if(msg.includes('journal_version_limit'))throw h.err(409,'Limita de 20 versiuni salvate a fost atinsă. Ciorna poate fi consultată și arhivată, dar nu mai poate fi modificată.');
 if(msg.includes('journal_draft_limit'))throw h.err(409,'Maximum 50 de ciorne per firmă, inclusiv arhivate.');
 if(msg.includes('journal_account_stale'))throw h.err(409,'Un cont de lucru a fost modificat între timp. Reîncarcă lista și verifică ciorna.');
 if(msg.includes('journal_balance_invalid'))throw h.err(400,'Pozițiile nu sunt echilibrate sau sunt invalide.');throw e;
 }
 const current=await h.first(env,'SELECT * FROM journal_drafts_source_view WHERE id=? AND workspace_id=?',id,u.workspace_id);
 if(current?.revision!==revision)throw h.err(409,'Ciorna a fost modificată între timp. Reîncarcă lista.');
 return h.json({draft:projection(current)});
}
