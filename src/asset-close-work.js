import {accountingDay,validDueDate} from './workflow.js';
import {readBoundedJSON} from './request-limits.js';
import {documentDataValid} from './document-integrity.js';
import {financeMinor} from './finance-review-work.js';

export const ASSET_CLOSE_MODES=Object.freeze(['asset-lifecycle','asset-inventory','fx-close-evidence']);
const MAX=999999999999, LIMIT=50, INVENTORY_LIMIT=20, FX_LIMIT=50;
const base='/api/asset-close-work';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const clean=(v,n)=>typeof v==='string'&&v.trim()&&v.trim().length<=n&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(v)?v.trim():null;
const key=v=>v.normalize('NFKC').trim().toLocaleLowerCase('ro').replace(/\s+/gu,' ');
const fields=(b,keys)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>keys.includes(k));
const fail=m=>{throw Error(m)};
const snapshot=a=>({id:a.id,code:a.code,name:a.name,kind:a.kind,location:a.location,revision:a.revision});
export const activeAssetClose=rows=>{const reversed=new Set(rows.filter(r=>r.reversal_of).map(r=>r.reversal_of));return rows.filter(r=>!r.reversal_of&&!reversed.has(r.id));};
const money=v=>{const n=financeMinor(v);if(n<0)fail('Valorile declarate ale bunului trebuie să fie nenegative.');return n;};
const assetStates=['active','suspended','disposed'];
const operations=['modernize','revalue','suspend','reactivate','sell','scrap'];
export function lifecycleEvidence(b,asset,entries){
 const operation=b.operation,from=b.before_state,after=b.after_state;
 if(!operations.includes(operation)||!assetStates.includes(from)||!assetStates.includes(after)||from==='disposed')fail('Operațiune sau stare declarată nevalidă.');
 const before=money(b.before_value),value=money(b.after_value);
 const ok=(operation==='modernize'&&from===after&&value>before)||(operation==='revalue'&&from===after&&value!==before)||(operation==='suspend'&&from==='active'&&after==='suspended'&&value===before)||(operation==='reactivate'&&from==='suspended'&&after==='active'&&value===before)||(['sell','scrap'].includes(operation)&&after==='disposed');
 if(!ok)fail('Declară o schimbare compatibilă cu operațiunea; suspendarea/reactivarea nu schimbă valoarea în această fișă.');
 const last=activeAssetClose(entries).at(-1);
 if(last&&(b.observed_on<last.observed_on||last.payload.after_state!==from||last.payload.after_value!==before))fail('Continuă ultima stare/valoare declarată și o dată neanterioară sau corectează ultima observație.');
 return {asset:snapshot(asset),operation,before_state:from,after_state:after,before_value:before,after_value:value,delta:value-before};
}
export function inventoryEvidence(rows,assets){
 const expected=assets.filter(a=>!a.archived_at);
 if(!Array.isArray(rows)||!expected.length||rows.length!==expected.length||rows.length>100)fail('Verifică lista completă a bunurilor active (maximum 100).');
 const indexed=new Map(expected.map(a=>[a.id,a])),seen=new Set(),out=[],summary={total:expected.length,present:0,damaged:0,missing:0,not_checked:0,location_mismatch:0,expected_unknown:0};
 for(const r of rows){
  if(!fields(r,['asset','revision','status','observed_location'])||!uuid(r.asset)||seen.has(r.asset)||!['present','damaged','missing','not_checked'].includes(r.status))fail('Observație repetată sau stare nevalidă.');
  seen.add(r.asset);const a=indexed.get(r.asset);
  if(!a||r.revision!==a.revision)fail('Inventarul bunurilor s-a modificat. Reîncarcă.');
  const found=['present','damaged'].includes(r.status),observed=found?clean(r.observed_location,100):null;
  if(found&&!observed||!found&&r.observed_location)fail('Declară locul observat doar pentru bunul găsit.');
  const mismatch=found&&a.location?key(a.location)!==key(observed):null;
  summary[r.status]++;if(mismatch)summary.location_mismatch++;if(found&&!a.location)summary.expected_unknown++;
  out.push({...snapshot(a),status:r.status,observed_location:observed,location_mismatch:mismatch});
 }
 if(summary.not_checked===summary.total)fail('Înregistrează cel puțin un rezultat observat; celelalte pot rămâne neverificate.');
 return {rows:out,summary};
}
const lastDay=day=>{const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+1);return d.getUTCDate()===1;};
export function fxCloseEvidence(b){
 if(!validDueDate(b.observed_on)||!lastDay(b.observed_on)||!Array.isArray(b.rows)||b.rows.length<1||b.rows.length>20)fail('Alege ultima zi calendaristică a lunii și 1–20 poziții declarate.');
 const seen=new Set(),out=[];let totalPrior=0,totalConverted=0,totalDifference=0;
 for(const r of b.rows){
  if(!fields(r,['position','currency','foreign_amount','carrying_ron','source_date','rate','multiplier','source']))fail('Câmpuri neacceptate pentru poziție.');
  const position=clean(r.position,100),source=clean(r.source,160);
  if(!position||!source||seen.has(key(position))||typeof r.currency!=='string'||/^[A-Z]{3}$/.exec(r.currency)?.[0]!==r.currency||r.currency==='RON'||!validDueDate(r.source_date)||r.source_date>b.observed_on||r.source_date.slice(0,7)!==b.observed_on.slice(0,7))fail('Referință unică, monedă străină și dată exactă a sursei din luna aleasă sunt obligatorii.');
  seen.add(key(position));const foreign=financeMinor(r.foreign_amount),prior=financeMinor(r.carrying_ron);
  const match=typeof r.rate==='string'&&/^(\d{1,8})(?:[.,](\d{1,4}))?$/.exec(r.rate);
  if(!match||match[0]!==r.rate||typeof r.multiplier!=='string'||/^\d{1,5}$/.exec(r.multiplier)?.[0]!==r.multiplier||Number(r.multiplier)<1)fail('Curs pozitiv cu maximum 4 zecimale; multiplicator întreg 1–99999.');
  const rate=Number(match[1])*10000+Number((match[2]||'').padEnd(4,'0')),multiplier=Number(r.multiplier);
  if(!rate)fail('Cursul trebuie să fie pozitiv.');
  // Foreign amount and RON amounts are both expressed in hundredths; use exact signed half-away rounding.
  const numerator=BigInt(Math.abs(foreign))*BigInt(rate),denominator=10000n*BigInt(multiplier);
  const absolute=(2n*numerator+denominator)/(2n*denominator);
  if(absolute>BigInt(MAX))fail('Rezultatul depășește limita.');
  const converted=(foreign<0?-1:1)*Number(absolute)||0,difference=converted-prior;
  if(Math.abs(difference)>MAX)fail('Diferența depășește limita.');
  totalPrior+=prior;totalConverted+=converted;totalDifference+=difference;
  out.push({position,currency:r.currency,foreign_minor:foreign,prior_ron_minor:prior,source_date:r.source_date,rate_text:r.rate,multiplier,source,converted_ron_minor:converted,difference_ron_minor:difference});
 }
 return {period:b.observed_on.slice(0,7),rows:out,summary:{prior_ron_minor:totalPrior,converted_ron_minor:totalConverted,difference_ron_minor:totalDifference}};
}
const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const scope='workspace_id=? AND client_id=? AND mode=? AND asset_id=?';
const selectCols='id,ordinal,observed_on,reference,payload,asset_revision,document_id,document_hash,document_updated_at,document_status,reversal_of,reason,created_at';
const documentGuard="d.id=? AND d.workspace_id=? AND d.client_id=? AND d.status IN ('approved','exported') AND "+documentDataValid('d');
export async function handleAssetCloseWork(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!==base)return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);if(await h.first(env,'SELECT 1 FROM team_members WHERE user_id=?',u.id))throw h.err(403,'Doar proprietarul cabinetului are acces.');
 const today=accountingDay(),m=req.method,q=url.searchParams;
 let b;if(m==='GET'){h.ok([...q.keys()].length===3&&['client','mode','asset'].every(k=>q.getAll(k).length===1),'Alege firma și modul.');b={client:q.get('client'),mode:q.get('mode'),asset:q.get('asset')};}
 else if(m==='POST'&&!url.search){await h.limit(req,env,'asset-close-'+u.workspace_id);b=await readBoundedJSON(req,h.err,48000);}else throw h.err(405,'Metodă nepermisă.');
 h.ok(uuid(b.client)&&ASSET_CLOSE_MODES.includes(b.mode)&&(b.mode==='asset-lifecycle'?(uuid(b.asset)||m==='GET'&&b.asset===''):b.asset===''),'Alege firma, modul și bunul corect.');
 await h.checkClient(env,u,b.client);
 const mode=b.mode,limit=mode==='asset-inventory'?INVENTORY_LIMIT:mode==='fx-close-evidence'?FX_LIMIT:LIMIT;
 const assets=mode==='fx-close-evidence'?[]:await h.all(env,'SELECT id,code,name,kind,acquired_date,location,revision,archived_at FROM work_assets WHERE workspace_id=? AND client_id=? ORDER BY archived_at IS NOT NULL,code_key LIMIT 101',u.workspace_id,b.client);
 if(assets.length>100)throw h.err(409,'Prea multe bunuri; nu se poate întocmi un inventar complet.');
 const asset=b.asset?assets.find(a=>a.id===b.asset):null;if(b.asset&&!asset)throw h.err(404,'Bun inexistent.');
 const args=[u.workspace_id,b.client,mode,b.asset],entryRows=mode==='asset-lifecycle'&&!asset?[]:await h.all(env,'SELECT '+selectCols+', CASE WHEN e.document_id IS NULL THEN NULL ELSE EXISTS(SELECT 1 FROM documents d WHERE d.id=e.document_id AND d.workspace_id=e.workspace_id AND d.client_id=e.client_id AND d.sha256=e.document_hash AND d.status=e.document_status AND d.updated_at=e.document_updated_at AND '+documentDataValid('d')+') END AS source_current FROM asset_close_events e WHERE '+scope+' ORDER BY ordinal LIMIT '+(limit+1),...args);
 if(entryRows.length>limit)throw h.err(409,'Limita istoricului a fost depășită.');const entries=entryRows.map(r=>({...r,payload:JSON.parse(r.payload)})),revision=entries.at(-1)?.id||'';
 const active=activeAssetClose(entries);
 if(m==='GET'){
  const documents=mode==='asset-lifecycle'&&!asset?[]:await h.all(env,'SELECT id,name FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.status IN (\'approved\',\'exported\') AND '+documentDataValid('d')+' ORDER BY created_at DESC,id LIMIT 101',u.workspace_id,b.client);
  const current=assets.filter(a=>!a.archived_at),currentMap=new Map(current.map(a=>[a.id,a.revision]));
  const history=entries.map(e=>({...e,register_changed:mode==='asset-inventory'?(e.payload.rows.length!==current.length||e.payload.rows.some(r=>currentMap.get(r.id)!==r.revision)):mode==='asset-lifecycle'?e.payload.asset?.revision!==asset?.revision:null}));
  return h.json({mode,today,assets,asset,entries:history,revision,limit,documents:documents.slice(0,100),documents_truncated:documents.length>100});
 }
 const common=['client','mode','asset','asset_revision','revision','action','confirm'];
 h.ok(b.confirm===true&&['record','reverse'].includes(b.action)&&(b.revision===''||uuid(b.revision))&&(mode!=='asset-lifecycle'?b.asset_revision===null:asset&&uuid(b.asset_revision)),'Confirmă operațiunea, firma și versiunea curentă.');
 if(b.revision!==revision||mode==='asset-lifecycle'&&(asset.archived_at||b.asset_revision!==asset.revision))throw h.err(409,'Bunul sau istoricul s-a modificat. Reîncarcă.');
 if(entries.length>=limit)throw h.err(409,'Limita de istoric a fost atinsă.');
 let target=null,reason=null,payload,date,reference,doc=null;
 if(b.action==='reverse'){
  reason=clean(b.reason,180);target=active.at(-1);
  h.ok(fields(b,[...common,'entry_id','reason'])&&reason&&target&&target.id===b.entry_id,'Corectează doar ultima înregistrare activă, cu motiv explicit.');
  ({payload,observed_on:date,reference}=target);
  if(target.document_id)doc={id:target.document_id,sha256:target.document_hash,updated_at:target.document_updated_at,status:target.document_status};
 }else{
  const keys=mode==='asset-lifecycle'?['operation','before_state','after_state','before_value','after_value']:['rows'];
  reference=clean(b.reference,160);date=b.observed_on;
  h.ok(fields(b,[...common,'reference','observed_on','document_id',...keys])&&reference&&validDueDate(date)&&date<=today,'Declară referința și data observată, nu în viitor.');
  if(mode==='asset-lifecycle'&&asset.acquired_date&&date<asset.acquired_date)throw h.err(400,'Data precede achiziția declarată.');
  if(mode==='asset-inventory'&&active.some(e=>e.observed_on===date)||mode==='fx-close-evidence'&&active.some(e=>e.payload.period===date.slice(0,7)))throw h.err(409,'Există deja o fișă activă pentru această dată/perioadă.');
  try{payload=mode==='asset-lifecycle'?lifecycleEvidence(b,asset,entries):mode==='asset-inventory'?inventoryEvidence(b.rows,assets):fxCloseEvidence(b);}catch(e){throw h.err(400,e.message);}
  if(b.document_id){h.ok(uuid(b.document_id),'Document nevalid.');doc=await h.first(env,'SELECT id,sha256,updated_at,status FROM documents d WHERE '+documentGuard,b.document_id,u.workspace_id,b.client);if(!doc)throw h.err(404,'Document verificat inexistent în aceeași firmă.');}
 }
 const id=h.uuid(),sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 // Atomic CAS on the immutable stream and actual asset population/source metadata.
 let guard='EXISTS(SELECT 1 FROM clients WHERE id=? AND workspace_id=?) AND '+session+' AND coalesce((SELECT id FROM asset_close_events WHERE '+scope+" ORDER BY ordinal DESC LIMIT 1),'')=?";
 const ga=[b.client,u.workspace_id,...sa,...args,revision];
 if(mode==='asset-lifecycle'){guard+=' AND EXISTS(SELECT 1 FROM work_assets WHERE id=? AND workspace_id=? AND client_id=? AND revision=? AND archived_at IS NULL)';ga.push(b.asset,u.workspace_id,b.client,asset.revision);}
 if(mode==='asset-inventory'&&!target){
  const pop=payload.rows.map(r=>({id:r.id,revision:r.revision}));
  guard+=" AND (SELECT count(*) FROM work_assets WHERE workspace_id=? AND client_id=? AND archived_at IS NULL)=? AND NOT EXISTS(SELECT 1 FROM work_assets a WHERE a.workspace_id=? AND a.client_id=? AND a.archived_at IS NULL AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE json_extract(j.value,'$.id')=a.id AND json_extract(j.value,'$.revision')=a.revision))";
  ga.push(u.workspace_id,b.client,pop.length,u.workspace_id,b.client,JSON.stringify(pop));
 }
 if(doc&&!target){guard+=' AND EXISTS(SELECT 1 FROM documents d WHERE '+documentGuard+' AND d.sha256=? AND d.status=? AND d.updated_at=?)';ga.push(doc.id,u.workspace_id,b.client,doc.sha256,doc.status,doc.updated_at);}
 const stmt=h.sql(env,'INSERT INTO asset_close_events(id,workspace_id,client_id,asset_id,mode,ordinal,observed_on,reference,payload,asset_revision,document_id,document_hash,document_updated_at,document_status,reversal_of,reason,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE '+guard,id,u.workspace_id,b.client,b.asset,mode,entries.length+1,date,reference,JSON.stringify(payload),asset?.revision??null,doc?.id??null,doc?.sha256??null,doc?.updated_at??null,doc?.status??null,target?.id??null,reason,u.id,...ga);
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,'asset_close.'+(target?'reversed':'recorded'),id);
 try{await env.DB.batch([stmt,audit]);}catch(e){if(/asset_close_guard|UNIQUE constraint failed: asset_close_events/.test(String(e.message)))throw h.err(409,'Istoricul ori sursa s-a modificat. Reîncarcă.');throw e;}
 if(!await h.first(env,'SELECT id FROM asset_close_events WHERE id=? AND '+scope,id,...args))throw h.err(409,'Sesiunea sau sursa s-a modificat. Reîncarcă.');
 return h.json({id,revision:id},201);
}
