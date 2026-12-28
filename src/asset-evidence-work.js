import {validDueDate,accountingDay} from './workflow.js';
import {readBoundedJSON} from './request-limits.js';
import {documentDataValid} from './document-integrity.js';
const MAX=500;
const modes=new Set(['custody','vehicle']);
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const text=(v,n)=>typeof v==='string'&&v.trim()&&v.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(v)?v.trim():null;
const km=v=>typeof v==='string'&&/^\d{1,7}$/.test(v)?Number(v):null;
export function litersMilli(v){
 if(v===''||v==null)return null;
 if(typeof v!=='string')throw Error('Litri: folosește maximum trei zecimale.');
 const m=v.match(/^(\d{1,6})(?:[.,](\d{1,3}))?$/);if(!m)throw Error('Litri: folosește maximum trei zecimale.');
 return Number(m[1])*1000+Number((m[2]||'').padEnd(3,'0'));
}
export const activeAssetEvidence=rows=>{const reversed=new Set(rows.filter(r=>r.reversal_of).map(r=>r.reversal_of));return rows.filter(r=>!r.reversal_of&&!reversed.has(r.id))};
export function summarizeAssetEvidence(rows,mode){
 const active=activeAssetEvidence(rows);
 if(mode==='custody'){const last=active.at(-1);return {active_count:active.length,location:last?.to_location??null,custody:last?.to_custody??null,date:last?.observed_on??null}}
 const sorted=active.slice().sort((a,b)=>a.start_km-b.start_km||a.end_km-b.end_km);
 let distance_km=0,liters_milli=0,unknown_fuel=0,gaps=0;
 for(let i=0;i<sorted.length;i++){const a=sorted[i];distance_km+=a.end_km-a.start_km;if(a.liters_milli===null)unknown_fuel++;else liters_milli+=a.liters_milli;if(i&&sorted[i-1].end_km!==a.start_km)gaps++}
 // hundredths of litres / 100 km, rounded half-up using exact integer arithmetic.
 const rate=distance_km>0&&!unknown_fuel&&!gaps?Number((BigInt(liters_milli)*20n+BigInt(distance_km))/(2n*BigInt(distance_km))):null;
 return {active_count:active.length,distance_km,liters_milli,unknown_fuel,gaps,rate_hundredths:rate};
}
export function validateAssetObservation(b,mode,today,rows){
 const date=b.observed_on,ref=text(b.reference,120);
 if(!validDueDate(date)||date>today||!ref)throw Error('Alege data observată (nu în viitor) și referința.');
 const active=activeAssetEvidence(rows),base={observed_on:date,reference:ref,document_id:b.document_id||null,from_location:null,from_custody:null,to_location:null,to_custody:null,start_km:null,end_km:null,liters_milli:null};
 if(base.document_id&&!uuid(base.document_id))throw Error('Document sursă nevalid.');
 if(mode==='custody'){
  const from_location=text(b.from_location,100),from_custody=text(b.from_custody,100),to_location=text(b.to_location,100),to_custody=text(b.to_custody,100);
  if(!from_location||!from_custody||!to_location||!to_custody||from_location===to_location&&from_custody===to_custody)throw Error('Declară locul și responsabilitatea înainte și după, cu o diferență efectivă.');
  const last=active.at(-1);if(last&&(date<last.observed_on||from_location!==last.to_location||from_custody!==last.to_custody))throw Error('Starea anterioară trebuie să coincidă cu ultima predare activă; data nu poate fi anterioară.');
  return {...base,from_location,from_custody,to_location,to_custody};
 }
 if(mode!=='vehicle')throw Error('Mod nevalid.');
 const start_km=km(b.start_km),end_km=km(b.end_km);if(start_km===null||end_km===null||end_km<=start_km)throw Error('Kilometraj întreg, cu final mai mare decât începutul.');
 const liters_milli=litersMilli(b.liters);
 for(const a of active){
  if(start_km<a.end_km&&end_km>a.start_km)throw Error('Interval de kilometraj suprapus cu o observație activă.');
  if(date<a.observed_on&&end_km>a.start_km||date>a.observed_on&&start_km<a.end_km)throw Error('Data și ordinea kilometrajului nu sunt compatibile.');
 }
 return {...base,start_km,end_km,liters_milli};
}
const fields=(b,allowed)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>allowed.includes(k));
const cols='id,workspace_id,client_id,asset_id,mode,ordinal,observed_on,from_location,from_custody,to_location,to_custody,start_km,end_km,liters_milli,reference,document_id,reversal_of,reason,created_by';
const scope='workspace_id=? AND client_id=? AND asset_id=? AND mode=?';
export async function handleAssetEvidenceWork(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/asset-evidence-work')return null;
 h.accountant(u);const today=accountingDay();
 const q=url.searchParams,m=req.method;
 let b;
 if(m==='GET'){
  h.ok([...q.keys()].length===3&&['client','asset','mode'].every(k=>q.getAll(k).length===1),'Alege firma, bunul și modul.');
  b={client:q.get('client'),asset:q.get('asset'),mode:q.get('mode')};
 }else if(m==='POST'&&!url.search){
  await h.limit(req,env,'asset-evidence-'+u.workspace_id);
  b=await readBoundedJSON(req,h.err,8192);
 }else throw h.err(405,'Metodă nepermisă.');
 h.ok(uuid(b?.client)&&modes.has(b.mode)&&(b.asset===''&&m==='GET'||uuid(b.asset)),'Alege firma, bunul și modul.');
 await h.checkClient(env,u,b.client);
 const assets=await h.all(env,'SELECT id,code,name,kind,location,plate,revision,archived_at FROM work_assets WHERE workspace_id=? AND client_id=? ORDER BY archived_at IS NOT NULL,code_key LIMIT 101',u.workspace_id,b.client);
 if(assets.length>100)throw h.err(409,'Prea multe bunuri pentru selecția curentă.');
 const eligible=assets.filter(a=>b.mode==='custody'||a.kind==='vehicle'),asset=b.asset&&eligible.find(a=>a.id===b.asset);
 if(b.asset&&!asset)throw h.err(404,'Bun inexistent în selecție.');
 const args=[u.workspace_id,b.client,b.asset,b.mode];
 const entries=asset?await h.all(env,'SELECT e.*,CASE WHEN e.document_id IS NULL THEN NULL ELSE EXISTS(SELECT 1 FROM documents d WHERE d.id=e.document_id AND d.workspace_id=e.workspace_id AND d.client_id=e.client_id AND d.status IN (\'approved\',\'exported\') AND '+documentDataValid('d')+') END AS source_available FROM asset_evidence_events e WHERE e.workspace_id=? AND e.client_id=? AND e.asset_id=? AND e.mode=? ORDER BY ordinal LIMIT 501',...args):[];
 if(entries.length>MAX)throw h.err(409,'Prea multe observații.');
 const revision=entries.at(-1)?.id||'';
 if(m==='GET'){
  const documents=asset?await h.all(env,'SELECT d.id,d.name FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.status IN (\'approved\',\'exported\') AND '+documentDataValid('d')+' ORDER BY d.created_at DESC,d.id LIMIT 101',u.workspace_id,b.client):[];
  return h.json({today,mode:b.mode,assets:eligible,asset:asset||null,revision,entries,summary:summarizeAssetEvidence(entries,b.mode),documents:documents.slice(0,100),documents_truncated:documents.length>100,limit:MAX});
 }
 h.ok(asset&&b.confirm===true&&uuid(b.asset_revision)&&(b.revision===''||uuid(b.revision))&&['record','reverse'].includes(b.action),'Confirmă operațiunea și actualizează bunul.');
 if(asset.archived_at||asset.revision!==b.asset_revision||revision!==b.revision||entries.length>=MAX)throw h.err(409,'Bunul sau istoricul s-a modificat ori s-a atins limita. Reîncarcă.');
 const common=['client','asset','mode','asset_revision','revision','action','confirm'];
 let v,target=null,reason=null;
 if(b.action==='record'){
  const allowed=[...common,'observed_on','reference','document_id',...(b.mode==='custody'?['from_location','from_custody','to_location','to_custody']:['start_km','end_km','liters'])];
  h.ok(fields(b,allowed),'Câmpuri neacceptate.');
  try{v=validateAssetObservation(b,b.mode,today,entries)}catch(e){throw h.err(400,e.message)}
  if(v.document_id&&!await h.first(env,'SELECT id FROM documents d WHERE d.id=? AND d.workspace_id=? AND d.client_id=? AND d.status IN (\'approved\',\'exported\') AND '+documentDataValid('d'),v.document_id,u.workspace_id,b.client))throw h.err(400,'Alege un document verificat din aceeași firmă.');
 }else{
  h.ok(fields(b,[...common,'entry_id','reason'])&&uuid(b.entry_id)&&(reason=text(b.reason,180)),'Alege observația și motivul de corecție.');
  const active=activeAssetEvidence(entries);target=active.find(e=>e.id===b.entry_id);
  if(!target||b.mode==='custody'&&active.at(-1)?.id!==target.id)throw h.err(409,'Corectează numai ultima predare activă; observația de vehicul trebuie să fie activă.');
  v=target;
 }
 const id=h.uuid(),session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
 const guard="a.id=? AND a.workspace_id=? AND a.client_id=? AND a.revision=? AND a.archived_at IS NULL AND (?='custody' OR a.kind='vehicle') AND "+session+" AND coalesce((SELECT e.id FROM asset_evidence_events e WHERE e.workspace_id=? AND e.client_id=? AND e.asset_id=? AND e.mode=? ORDER BY e.ordinal DESC LIMIT 1),'')=?";
 const sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 // Check source again atomically; reversals retain historical references even if source is no longer available.
 const docGuard=v.document_id&&!target?' AND EXISTS(SELECT 1 FROM documents d WHERE d.id=? AND d.workspace_id=a.workspace_id AND d.client_id=a.client_id AND d.status IN (\'approved\',\'exported\') AND '+documentDataValid('d')+')':'';
 const stmt=h.sql(env,'INSERT INTO asset_evidence_events('+cols+') SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? FROM work_assets a WHERE '+guard+docGuard,id,u.workspace_id,b.client,b.asset,b.mode,entries.length+1,v.observed_on,v.from_location,v.from_custody,v.to_location,v.to_custody,v.start_km,v.end_km,v.liters_milli,v.reference,v.document_id,target?.id||null,reason,u.id,b.asset,u.workspace_id,b.client,b.asset_revision,b.mode,...sa,...args,revision,...(docGuard?[v.document_id]:[]));
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,'asset.evidence_'+(target?'reversed':'recorded'),id);
 try{await env.DB.batch([stmt,audit])}catch(e){if(/UNIQUE constraint failed: asset_evidence_events/.test(e.message))throw h.err(409,'Istoricul s-a modificat. Reîncarcă.');throw e}
 if(!await h.first(env,'SELECT id FROM asset_evidence_events WHERE id=? AND '+scope,id,...args))throw h.err(409,'Sesiunea, bunul sau referința s-au modificat. Reîncarcă.');
 return h.json({id,revision:id},201);
}
