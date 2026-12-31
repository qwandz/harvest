import {liveOwner} from './close-studio.js';
import {readBoundedJSON} from './request-limits.js';
import {validPeriod} from './workflow.js';
// Fiscal Code art. 68: (2) and (3) income, (4)-(7) expenses. Art. 69 (8): under a fixed norm only income is kept.
export const PFA_IN={income:'Venit din activitate',owner_in:'Aport al titularului',loan_in:'Credit sau împrumut primit',not_income:'Alte sume care nu sunt venit',transfer:'Transfer între casă și bancă',separate:'De verificat separat'};
export const PFA_OUT={expense:'Cheltuială deductibilă',limited:'Cheltuială deductibilă limitat',car:'Mașină folosită și personal (50%)',personal:'Retragere sau cheltuială personală',asset:'Mijloc fix (se amortizează)',loan_out:'Rată de credit',not_deductible:'Amendă sau altă sumă nedeductibilă',transfer:'Transfer între casă și bancă',separate:'De verificat separat (CAS, CASS, impozit)'};
export const PFA_FORMS=['pfa','ii','if','professional'];
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v),norm=v=>String(v??'').trim().replace(/\s+/g,' ').toUpperCase();
const plain=v=>norm(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
/** Overlapping statements repeat rows; equal rows inside one statement are separate payments. */
export function registerLines({period,cash,statements,links}){
 const lines=[],best=new Map(),docs=new Map();
 const linked=new Map(links.map(l=>[l.statement_id+'|'+l.row_index,l.document_id]));
 for(const s of statements){
  const here=new Map();
  s.rows.forEach((r,i)=>{if(String(r.date).slice(0,7)!==period||!Number.isSafeInteger(r.cents)||!r.cents)return;const k=JSON.stringify([norm(s.account),r.date,r.cents,norm(r.reference),norm(r.description)]);here.set(k,[...(here.get(k)||[]),{...r,account:s.account,doc:linked.get(s.id+'|'+i)||null}])});
  for(const [k,v] of here){if(v.length>(best.get(k)?.length||0))best.set(k,v);const d=docs.get(k)||new Set();for(const r of v)if(r.doc)d.add(r.doc);docs.set(k,d)}
 }
 for(const [k,rows] of best){const d=[...docs.get(k)];rows.forEach((r,i)=>lines.push({raw:'b|'+k+'|'+i,source:'bank',date:r.date,direction:r.cents>0?'in':'out',amount:Math.abs(r.cents),text:[r.description,r.reference].filter(Boolean).join(' · ').slice(0,200),document:d[i]||null,evidence:!!d[i]}))}
 // Card takings reach the register when the bank pays them, so the till's POS lines are not listed twice.
 for(const e of cash)if(e.kind!=='pos')lines.push({raw:'c|'+e.id,source:'cash',date:e.entry_date,direction:e.direction,amount:e.amount,text:[e.description,e.reference].filter(Boolean).join(' · '),document:null,evidence:!!e.reference&&e.kind==='cash',transfer:e.kind==='transfer'});
 return lines.sort((a,b)=>a.date.localeCompare(b.date)||a.raw.localeCompare(b.raw));
}
/** A hint only: nothing is counted until the accountant confirms it. */
export function suggest(l){
 const t=plain(l.text);if(l.transfer||/\b(RETRAGERE NUMERAR|DEPUNERE NUMERAR|ALIMENTARE CONT)\b/.test(t))return 'transfer';
 if(l.direction==='in')return /\bAPORT\b/.test(t)?'owner_in':/\b(CREDIT|IMPRUMUT)\b/.test(t)?'loan_in':l.evidence?'income':null;
 if(/\b(TITULAR|PERSONAL|UZ PROPRIU)\b/.test(t))return 'personal';if(/\b(AMENDA|PENALITATI|MAJORARI)\b/.test(t))return 'not_deductible';if(/\b(CAS|CASS|IMPOZIT)\b/.test(t))return 'separate';
 return /\bRATA\b/.test(t)&&/\bCREDIT\b/.test(t)?'loan_out':l.evidence?'expense':null;
}
export function registerTotals(lines,regime){
 const t={income:0,deductible:0,limited:0,car:0,car_half:0,personal:0,excluded_in:0,excluded_out:0,undecided:0,no_document:0,no_document_count:0};
 for(const l of lines){
  if(!l.category){t.undecided++;continue}const net=l.amount-l.vat;
  if(l.category==='income'){t.income+=net;continue}
  if(['expense','limited','car'].includes(l.category)&&!l.evidence){t.no_document+=net;t.no_document_count++;continue}
  if(l.category==='expense')t.deductible+=net;else if(l.category==='limited')t.limited+=net;else if(l.category==='car'){t.car+=net;t.car_half+=Math.floor(net/2)}
  else if(l.category==='personal')t.personal+=l.amount;else if(l.category!=='transfer')t[l.direction==='in'?'excluded_in':'excluded_out']+=l.amount;
 }
 // Under a fixed norm the expenses do not change the income, so no difference is offered.
 return {...t,difference:regime==='real'?t.income-t.deductible-t.car_half:null};
}
export async function handlePfaRegister(req,env,u,h){
 const url=new URL(req.url),base='/api/pfa-register',act=url.pathname===base?'':url.pathname.startsWith(base+'/')?url.pathname.slice(base.length+1):null;if(act===null)return null;await liveOwner(req,env,u,h);
 const read=async(client,period)=>{
  await h.checkClient(env,u,client);const s=[u.workspace_id,client],year=Number(period.slice(0,4));
  const form=(await h.first(env,'SELECT legal_form FROM client_profiles WHERE workspace_id=? AND client_id=?',...s))?.legal_form||'unknown';
  if(!PFA_FORMS.includes(form))return {client,period,form,eligible:false};
  const regime=await h.first(env,'SELECT version,regime,vat,created_at FROM pfa_regimes WHERE workspace_id=? AND client_id=? AND year=? ORDER BY version DESC LIMIT 1',...s,year),meta={client,period,form,eligible:true,year,regime:regime||null};
  if(!regime)return meta;
  const [cash,raw,links,docs]=await Promise.all([
   h.all(env,'SELECT e.id,e.entry_date,e.direction,e.amount,e.kind,e.description,e.reference FROM cash_work_entries e JOIN cash_workbooks b ON b.id=e.book_id WHERE b.workspace_id=? AND b.client_id=? AND b.period=? AND e.reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM cash_work_entries r WHERE r.reversal_of=e.id)',...s,period),
   h.all(env,'SELECT id,account,rows FROM bank_statements WHERE workspace_id=? AND client_id=? AND date_from<=? AND date_to>=? ORDER BY id LIMIT 61',...s,period+'-31',period+'-01'),
   h.all(env,'SELECT a.statement_id,a.row_index,min(a.document_id) AS document_id FROM bank_allocations a JOIN bank_statements b ON b.id=a.statement_id WHERE a.workspace_id=? AND a.client_id=? AND b.date_from<=? AND b.date_to>=? GROUP BY a.statement_id,a.row_index',...s,period+'-31',period+'-01'),
   h.all(env,"SELECT d.id,d.name,d.kind,json_extract(d.data,'$.number') AS number,json_extract(d.data,'$.date') AS date,json_extract(d.data,'$.total') AS total,json_extract(d.data,'$.currency') AS currency FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind IN ('invoice','receipt') AND d.status IN ('approved','exported') AND CASE WHEN json_valid(d.data) THEN substr(json_extract(d.data,'$.date'),1,7) END=? AND NOT EXISTS(SELECT 1 FROM bank_allocations a WHERE a.document_id=d.id) ORDER BY date,d.id LIMIT 201",...s,period)]);
  if(raw.length>60)throw h.err(413,'Prea multe extrase pentru această lună.');
  const statements=raw.map(x=>{try{return {...x,rows:JSON.parse(x.rows)}}catch{return {...x,rows:[]}}});
  const lines=registerLines({period,cash,statements,links});if(lines.length>800)throw h.err(413,'Peste 800 de operațiuni în lună. Împarte extrasele.');
  for(const l of lines)l.key=(l.source==='cash'?'c:':'b:')+(await h.sha(l.raw));
  const saved=new Map((await h.all(env,'SELECT line_key,version,category,vat_cents FROM (SELECT p.*,row_number() OVER(PARTITION BY line_key ORDER BY version DESC) AS n FROM pfa_lines p WHERE workspace_id=? AND client_id=? AND line_key IN (SELECT value FROM json_each(?))) WHERE n=1',...s,JSON.stringify(lines.map(l=>l.key)))).map(r=>[r.line_key,r]));
  const out=lines.map(({raw:_,transfer,...l})=>{const d=saved.get(l.key);return {...l,suggested:suggest({...l,transfer}),category:d?.category||null,vat:regime.vat?d?.vat_cents||0:0,version:d?.version||0}});
  const refs=new Set(cash.map(e=>norm(e.reference)).filter(Boolean));
  return {...meta,lines:out,totals:registerTotals(out,regime.regime),unpaid:docs.filter(d=>!refs.has(norm(d.number))).slice(0,200)};
 };
 if(req.method==='GET'&&!act){const c=url.searchParams.get('client'),p=url.searchParams.get('period');h.ok(uuid(c)&&validPeriod(p),'Alege firma și luna.');return h.json(await read(c,p))}
 if(req.method!=='POST'||!['regime','lines'].includes(act))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'pfa-register-'+u.workspace_id);const b=await readBoundedJSON(req,h.err,60_000);h.ok(uuid(b?.client)&&validPeriod(b.period)&&b.confirm===true,'Alege firma și luna.');
 const now=await read(b.client,b.period),guard=e=>{if(/pfa_guard|UNIQUE constraint|CHECK constraint/.test(String(e.message)))throw h.err(409,'Datele s-au schimbat între timp. Reîncarcă.');throw e};
 if(!now.eligible)throw h.err(409,'Registrul este pentru PFA, II, IF și cabinete profesionale. Verifică forma juridică în fișa firmei.');
 if(act==='regime'){
  h.ok(['real','norma'].includes(b.regime)&&typeof b.vat==='boolean'&&Number.isInteger(b.version),'Alege regimul.');h.ok(b.regime==='real'||now.form!=='professional','Profesiile liberale nu pot folosi norma de venit (art. 69 alin. 1).');
  try{await env.DB.batch([h.sql(env,'INSERT INTO pfa_regimes(workspace_id,client_id,year,version,regime,vat,actor) VALUES(?,?,?,?,?,?,?)',u.workspace_id,b.client,now.year,b.version+1,b.regime,b.vat?1:0,u.id),h.audit(env,u,'pfa.regime_saved',b.client,now.year+' · '+b.regime)])}catch(e){guard(e)}
  return h.json(await read(b.client,b.period),201);
 }
 if(!now.regime)throw h.err(409,'Confirmă întâi regimul firmei.');
 h.ok(Array.isArray(b.lines)&&b.lines.length>0&&b.lines.length<=200&&new Set(b.lines.map(l=>l?.key)).size===b.lines.length,'Alege între 1 și 200 de operațiuni.');
 const byKey=new Map(now.lines.map(l=>[l.key,l]));
 for(const l of b.lines){const x=byKey.get(l?.key);if(!x||l.version!==x.version)throw h.err(409,'O operațiune s-a schimbat între timp. Reîncarcă.');
  h.ok(Object.hasOwn(x.direction==='in'?PFA_IN:PFA_OUT,l.category),'Categorie nepotrivită pentru operațiune.');h.ok(Number.isSafeInteger(l.vat)&&l.vat>=0&&l.vat<x.amount&&(now.regime.vat||l.vat===0),'TVA nu poate depăși suma.')}
 try{await env.DB.batch([h.sql(env,"INSERT INTO pfa_lines(workspace_id,client_id,line_key,version,category,vat_cents,actor) SELECT ?,?,json_extract(value,'$.key'),json_extract(value,'$.version')+1,json_extract(value,'$.category'),json_extract(value,'$.vat'),? FROM json_each(?)",u.workspace_id,b.client,u.id,JSON.stringify(b.lines)),h.audit(env,u,'pfa.lines_saved',b.client,b.period+' · '+b.lines.length)])}catch(e){guard(e)}
 return h.json(await read(b.client,b.period),201);
}
