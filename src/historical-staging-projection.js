// Local only. Builds opt-in staging candidates from the current, explicitly
// confirmed migration schema; never writes, posts or infers accounting status.
import {previewMigration,literalAmountMinor,MIGRATION_RELATION_LABELS} from './harvest-migration-model.js';
import {normalizeClientCui} from './client-import.js';

const kinds=new Set(['expense','invoice','payment']);
const currencies=new Set(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN']);
const unsafe=/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/;
const exact=(v,max)=>typeof v==='string'&&v.trim()&&v.length<=max&&!unsafe.test(v)?v:null;
const cellText=(cell,max)=>cell?.type==='text'?exact(cell.value,max):null;
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/i.test(v)?v.toLowerCase():null;
const keyOf=(...parts)=>JSON.stringify(parts);
const count=(m,k)=>m.set(k,(m.get(k)||0)+1);
const isRecord=r=>Number.isSafeInteger(r)&&r>0&&r<=100000000;
const isClientId=v=>typeof v==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(v);
const lineageKey=(t,r)=>hash(t?.file_sha256)&&typeof t?.name==='string'&&isRecord(r)?keyOf(hash(t.file_sha256),t.name,r):null;
const sourceLocator=(t,r)=>({file_name:exact(t?.file_name,160),file_sha256:hash(t?.file_sha256),table_name:exact(t?.name,100),record:r});
const validLocator=l=>!!(l.file_name&&!/[\\/]/.test(l.file_name)&&l.file_sha256&&l.table_name&&isRecord(l.record));
const validDate=v=>{
 if(typeof v!=='string'||!/^20\d\d-\d\d-\d\d$/.test(v))return false;
 const d=new Date(v+'T00:00:00Z');
 return Number.isFinite(d.getTime())&&d.toISOString().slice(0,10)===v;
};
const bucharestToday=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const relationIssue=(label,relation)=>label+': '+(MIGRATION_RELATION_LABELS[relation?.status]||'Legătură neconfirmată')+'.';

// The supplied preview is an explicit UI gate. Recompute from the current
// confirmed local inputs instead of trusting a stale projected row or target.
export function buildHistoricalCandidates(tables,configs,projection,existingClients=[],today=bucharestToday()){
 if(!projection)return {groups:[],blocked:[]};
 const current=previewMigration(tables,configs,existingClients);
 const rawById=new Map(tables.map(t=>[t.id,t]));
 const projectedRows=new Map(),lineages=new Map(),ownerCuis=new Map(),clientsByCui=new Map();
 for(const t of tables)for(const r of t.rows){const k=lineageKey(t,r.record);if(k)count(lineages,k);}
 for(const t of current.tables)for(const r of t.rows){
  const k=keyOf(t.id,r.record);projectedRows.set(k,{t,r});
  if(t.role==='cabinet_client'&&r.fields.cui?.type==='text'){
   const cui=normalizeClientCui(r.fields.cui.value);if(cui)count(ownerCuis,cui);
  }
 }
 for(const c of existingClients){
  const cui=normalizeClientCui(c?.cui);if(!cui)continue;
  if(!clientsByCui.has(cui))clientsByCui.set(cui,[]);
  clientsByCui.get(cui).push(c);
 }
 const validOwnerCache=new Map();
 function resolveOwner(rel,ownerRef){
  if(rel?.status!=='resolved')return {issues:[relationIssue('Firma administrată',rel)]};
  const k=keyOf(rel.target_table_id,rel.target_row_index);
  if(!validOwnerCache.has(k)){
   const p=projectedRows.get(k),issues=[];
   if(!p||p.t.role!=='cabinet_client'||!p.t.confirmed||!p.t.valid){
    validOwnerCache.set(k,{issues:['Firma țintă nu este un rând confirmat de cabinet.']});
   }else{
    const source_id=cellText(p.r.fields.id,160),source_name=cellText(p.r.fields.name,240),raw=rawById.get(p.t.id);
    const cui=p.r.fields.cui?.type==='text'?normalizeClientCui(p.r.fields.cui.value):null;
    const locator=sourceLocator(raw,p.r.record),lk=lineageKey(raw,p.r.record),matches=cui?clientsByCui.get(cui)||[]:[];
    if(!source_id||p.r.issues.length)issues.push('ID firmă sursă nevalid sau ambiguu.');
    if(!source_name)issues.push('Denumirea firmei sursă trebuie să fie text exact utilizabil.');
    if(!cui)issues.push('CUI sursă trebuie să fie text exact valid (nu număr interpretat).');
    if(cui&&ownerCuis.get(cui)!==1)issues.push('CUI firmă sursă duplicat în lotul confirmat.');
    if(!validLocator(locator))issues.push('Lipsește localizatorul exact al firmei sursă (fișier, SHA-256, tabel, înregistrare).');
    if(lk&&lineages.get(lk)>1)issues.push('Localizator firmă sursă duplicat în lot.');
    if(cui&&matches.length!==1)issues.push(matches.length?'CUI ambiguu: mai multe firme existente în cabinet.':'CUI nu corespunde unei firme existente în cabinet.');
    const client=matches.length===1?matches[0]:null;
    if(client&&!isClientId(client.id))issues.push('ID destinație nevalid.');
    validOwnerCache.set(k,{key:k,owner:{source_id,...locator,cui},source_name,client,issues});
   }
  }
  const resolved=validOwnerCache.get(k);
  if(resolved.owner&&ownerRef!==resolved.owner.source_id)return {...resolved,issues:[...resolved.issues,'Referința firmei nu coincide exact cu ID-ul firmei țintă.']};
  return resolved;
 }
 const rows=[],identityCounts=new Map(),rowByKey=new Map();
 for(const t of current.tables){
  if(!kinds.has(t.role))continue;
  const raw=rawById.get(t.id);
  if(!t.confirmed||!t.valid){
   for(const r of raw.rows)rows.push({key:keyOf(t.id,r.record),table_id:t.id,index:r.record,kind:t.role,source_id:null,file_name:raw.file_name,table_name:raw.name,issues:['Rolul și maparea tabelului trebuie confirmate și valide.'],eligible:false,payload:null});
   continue;
  }
  for(const r of t.rows){
   const f=r.fields,rels=r.relationships,k=keyOf(t.id,r.record),issues=[...r.issues];
   const source_id=cellText(f.id,160),owner_ref=cellText(f.client_ref,160),source_date=cellText(f.date,10),amount_text=cellText(f.amount,14),currency=cellText(f.currency,3);
   const locator=sourceLocator(raw,r.record),lk=lineageKey(raw,r.record);
   const resolved=resolveOwner(rels.client_ref,owner_ref);issues.push(...resolved.issues);
   if(!source_id)issues.push('ID sursă obligatoriu, text exact (maximum 160 de caractere).');
   if(!owner_ref)issues.push('Referința firmei obligatorie, text exact (maximum 160 de caractere).');
   if(!validLocator(locator))issues.push('Lipsește localizatorul exact al rândului (fișier, SHA-256, tabel, înregistrare).');
   if(lk&&lineages.get(lk)>1)issues.push('Localizator sursă duplicat (SHA-256, tabel, înregistrare).');
   if(!validDate(source_date)||!validDate(today)||source_date>today)issues.push('Data sursă trebuie să fie text calendaristic YYYY-MM-DD (20xx), fără dată viitoare.');
   if(!amount_text||literalAmountMinor(f.amount)===null)issues.push('Valoarea sursă trebuie să fie text zecimal literal exact (maximum 10 cifre întregi și 2 zecimale).');
   if(!currencies.has(currency))issues.push('Moneda sursă trebuie să fie un cod text explicit acceptat.');
   // A selected but unresolved optional third-party link is not silently ignored.
   if((Number.isInteger(configs[t.id]?.mapping?.counterparty_ref)||configs[t.id]?.targets?.counterparty_ref)&&rels.counterparty_ref?.status!=='resolved')issues.push(relationIssue('Partener terț',rels.counterparty_ref));
   const referenceCell=t.role==='invoice'?f.number:f.reference;
   let reference=null;
   if(referenceCell&&referenceCell.type!=='blank'&&!(referenceCell.type==='text'&&referenceCell.value==='')){
    reference=cellText(referenceCell,160);if(!reference)issues.push('Referință document nevalidă; trebuie să fie text exact (maximum 160 de caractere).');
   }
   const invoice_ref=t.role==='payment'?cellText(f.invoice_ref,160):null;
   if(t.role==='payment'&&(!invoice_ref||rels.invoice_ref?.status!=='resolved'))issues.push('Plata necesită o factură țintă rezolvată independent, prin text exact.');
   const draft={kind:t.role,source_id,owner_ref,...locator,source_date,amount_text,currency,...(reference?{reference}:{}),...(t.role==='payment'?{invoice_ref}:{})};
   const identity=resolved.client&&source_id?keyOf(resolved.client.id,t.role,source_id):null;
   if(identity)count(identityCounts,identity);
   const row={key:k,table_id:t.id,index:r.record,kind:t.role,source_id,file_name:raw.file_name,table_name:raw.name,source_date,amount_text,currency,issues,eligible:false,payload:null};
   const invoiceTarget=t.role==='payment'&&rels.invoice_ref?.status==='resolved'?keyOf(rels.invoice_ref.target_table_id,rels.invoice_ref.target_row_index):null;
   if(invoiceTarget)row.invoice_key=invoiceTarget;
   const candidate={row,draft,resolved,identity,invoiceTarget};
   rows.push(candidate);rowByKey.set(k,candidate);
  }
 }
 // Count before deciding eligibility: even a malformed duplicate cannot make
 // another occurrence of the same source identity safe to stage.
 for(const c of rows){
  if(!c.row)continue;
  if(c.identity&&identityCounts.get(c.identity)>1)c.row.issues.push('ID sursă duplicat în lot pentru aceeași firmă destinație și același tip.');
  c.row.issues=[...new Set(c.row.issues)];
 }
 for(const c of rows){
  if(!c.row||c.row.kind!=='payment'||!c.invoiceTarget)continue;
  const invoice=rowByKey.get(c.invoiceTarget);
  if(!invoice||invoice.row.kind!=='invoice'||invoice.row.issues.length||invoice.resolved.key!==c.resolved.key||invoice.draft.source_id!==c.draft.invoice_ref||invoice.draft.owner_ref!==c.draft.owner_ref)
   c.row.issues.push('Factura țintă exactă nu este un candidat eligibil al aceleiași firme sursă.');
 }
 const groups=new Map(),blocked=[];
 for(const c of rows){
  if(!c.row){blocked.push(c);continue;}
  const {row,resolved,draft}=c;
  row.eligible=row.issues.length===0;
  if(row.eligible)row.payload=draft;
  if(resolved.issues.length){blocked.push(row);continue;}
  if(!groups.has(resolved.key)){
   groups.set(resolved.key,{key:resolved.key,owner:resolved.owner,client_id:resolved.client.id,client_name:resolved.client.name,client_cui:normalizeClientCui(resolved.client.cui),source_name:resolved.source_name,rows:[]});
  }
  groups.get(resolved.key).rows.push(row);
 }
 return {groups:[...groups.values()],blocked};
}
