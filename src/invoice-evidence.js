import {privateCsvCell as safe} from './reviewed-invoice-csv.js';
import {validDueDate,validPeriod} from './workflow.js';
export const INVOICE_EVIDENCE_LIMIT=500;
export const INVOICE_EVIDENCE_LINE_LIMIT=10000;
const currencies=new Set(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN']);
const unsafe=/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/;
const txt=(v,max=240)=>typeof v==='string'&&v.trim()&&v.length<=max&&!unsafe.test(v)?v.trim():null;
const cui=v=>{const m=txt(v,40)?.match(/^(?:RO\s*)?(\d{2,10})$/i),n=m?.[1].replace(/^0+/,'');return /^\d{2,10}$/.test(n||'')?n:null};
const identity=(v,country)=>{
 const c=country==null||country===''?'':txt(country,2)?.toUpperCase(),id=txt(v,80);
 if(!id||c===undefined)return null;
 if(!c||c==='RO'){const n=cui(id);return n?'RO:'+n:null}
 return /^[A-Z]{2}$/.test(c)&&/^[A-Z0-9][A-Z0-9.-]{1,39}$/i.test(id)?c+':'+id.toUpperCase():null;
};
export const EVIDENCE_REASONS={date:'Dată factură lipsă sau invalidă (perioadă necunoscută)',number:'Număr lipsă sau nevalid',direction:'CUI propriu nu apare exact la o singură parte',counterparty:'Partener lipsă sau identificator neclar',duplicate:'Identitate factură duplicată',special:'Tip special, taxare inversă, TVA la încasare sau regim neconfirmat',credit:'Valori negative / notă de credit',currency:'Monedă lipsă sau neacceptată',missing:'Net, TVA sau total lipsă',precision:'Valoare cu precizie sau format neacceptat',mismatch:'Net + TVA nu coincide exact cu totalul',lines:'Linii lipsă, valori de linie neexacte sau net/TVA nereconciliate exact'};
export function evidenceCents(v){
 if(typeof v!=='number'&&typeof v!=='string')return null;
 const m=String(v).match(/^(\d{1,10})(?:[.,](\d{1,2}))?$/);if(!m||m[0]!==String(v))return null;
 return Number(m[1])*100+Number((m[2]||'').padEnd(2,'0'));
}
const negative=v=>(typeof v==='number'||typeof v==='string')&&/^\s*-\d/.test(String(v));
const marker=v=>v!=null&&![0,'0',false,'false',''].includes(v);
const duplicateKey=r=>{const seller=identity(r.seller_cui,r.seller_country),number=txt(r.number,160);return seller&&number&&validDueDate(r.issue_date)?JSON.stringify([seller,number.normalize('NFKC').toUpperCase(),r.issue_date]):null};
export function summarizeInvoiceEvidence(rows,clientCui,{rateEvidence=false}={}){
 const own=cui(clientCui);if(!own||!Array.isArray(rows)||rows.length>INVOICE_EVIDENCE_LIMIT)throw Error('CUI sau lot nevalid.');
 const duplicates=new Map(),sourceKeys=new Map();
 for(const r of rows){const k=duplicateKey(r);if(k)duplicates.set(k,(duplicates.get(k)||0)+1);const s=txt(r.duplicate_key,500);if(s)sourceKeys.set(s,(sourceKeys.get(s)||0)+1)}
 const included=[],excluded=[],totals=new Map();
 for(const r of rows){
  const seller=identity(r.seller_cui,r.seller_country),buyer=identity(r.buyer_cui,r.buyer_country),sell=seller==='RO:'+own,buy=buyer==='RO:'+own;
  const direction=sell!==buy?(sell?'sale':'purchase'):null,party=txt(sell?r.buyer_name:r.seller_name),party_id=sell?buyer:seller;
  const number=txt(r.number,160),date=validDueDate(r.issue_date)?r.issue_date:null,currency=currencies.has(r.currency)?r.currency:null;
  const net=evidenceCents(r.net),vat=evidenceCents(r.vat),gross=evidenceCents(r.total),reasons=[];
  if(!date)reasons.push('date');if(!number)reasons.push('number');if(!direction)reasons.push('direction');
  if(direction&&(!party||!party_id))reasons.push('counterparty');
  if(duplicates.get(duplicateKey(r))>1||sourceKeys.get(txt(r.duplicate_key,500))>1)reasons.push('duplicate');
  if(marker(r.credit_note)||String(r.invoice_type??'')==='381'||[r.net,r.vat,r.total].some(negative)||r.negative_lines===1)reasons.push('credit');
  if(r.special_type===1||r.reverse!=='no'||r.cash_vat!=='no'||r.invoice_type!=null&&String(r.invoice_type)!==''&&String(r.invoice_type)!=='380')reasons.push('special');
  if(!currency)reasons.push('currency');
  if([r.net,r.vat,r.total].some(v=>v==null||v===''))reasons.push('missing');
  if([r.net,r.vat,r.total].some(v=>v!=null&&v!==''&&!negative(v)&&evidenceCents(v)===null))reasons.push('precision');
  if(net!==null&&vat!==null&&gross!==null&&net+vat!==gross)reasons.push('mismatch');
  let lines=r.line_values;try{if(typeof lines==='string')lines=JSON.parse(lines)}catch{lines=null}
  if(!Array.isArray(lines)||lines.length<1||lines.length>200)reasons.push('lines');
  else{
   let sumNet=0,sumVat=0,exact=true;
   for(const l of lines){const ln=evidenceCents(l?.net),lv=evidenceCents(l?.vat);if(ln===null||lv===null){exact=false;break}sumNet+=ln;sumVat+=lv}
   if(!exact||!Number.isSafeInteger(sumNet)||!Number.isSafeInteger(sumVat)||sumNet!==net||sumVat!==vat)reasons.push('lines');
  }
  if(!['approved','exported'].includes(r.status))throw Error('Stare document neeligibilă.');
  const row={id:r.id,name:txt(r.name)||'Document',number,date,status:r.status,direction,party:direction?party:null,party_id:direction?party_id:null,currency,net_cents:net,vat_cents:vat,gross_cents:gross,reasons};
  if(rateEvidence)row.source_stamp=r.source_stamp??null;
  if(reasons.length){excluded.push(row);continue}
  if(rateEvidence)row.rate_lines=lines.map(l=>({net_cents:evidenceCents(l.net),vat_cents:evidenceCents(l.vat),rate:l.rate??null}));
  included.push(row);
  const k=direction+':'+currency,t=totals.get(k)||{direction,currency,count:0,net_cents:0,vat_cents:0,gross_cents:0};
  t.count++;t.net_cents+=net;t.vat_cents+=vat;t.gross_cents+=gross;
  if(![t.net_cents,t.vat_cents,t.gross_cents].every(Number.isSafeInteger))throw Error('Total prea mare.');totals.set(k,t);
 }
 return {included,excluded,totals:[...totals.values()].sort((a,b)=>a.direction.localeCompare(b.direction)||a.currency.localeCompare(b.currency)),partial:excluded.length>0};
}
export const evidenceMoney=n=>n==null?'':Math.floor(n/100)+'.'+String(n%100).padStart(2,'0');
export const evidenceDirection=v=>v==='purchase'?'Cumpărare':v==='sale'?'Vânzare':'Neclasificat';

export function invoiceEvidenceCSV(r){
 if(r.over_limit)throw Error('Lista depășește limita.');
 return '\uFEFF'+[['Evidență internă, nu registru fiscal','Firmă','Perioadă','Data de la','Data până la','Stare rând','ID document','Document','Număr','Data facturii','Stare document','Sens','Partener','Identificator partener','Monedă','Net înscris','TVA înscris','Total înscris','Motive excludere'],...[...r.included,...r.excluded].map(x=>['Doar documente aprobate/exportate',r.client.name,r.period,r.from,r.to,x.reasons.length?'Exclus':'Inclus în subtotal',x.id,x.name,x.number,x.date,x.status,evidenceDirection(x.direction),x.party,x.party_id,x.currency,...[x.net_cents,x.vat_cents,x.gross_cents].map(evidenceMoney),x.reasons.map(y=>EVIDENCE_REASONS[y]).join('; ')])].map(row=>row.map(safe).join(';')).join('\r\n')+'\r\n';
}
const str=(path,as,max)=>"CASE WHEN json_type(j,'"+path+"')='text' THEN substr(json_extract(j,'"+path+"'),1,"+(max+1)+") WHEN json_type(j,'"+path+"') IS NOT NULL AND json_type(j,'"+path+"')<>'null' THEN "+(as.endsWith('_country')?"'[invalid]'":"NULL")+" END AS "+as;
const amount=(path,as)=>"CASE WHEN json_type(j,'"+path+"') IN ('integer','real') THEN json_extract(j,'"+path+"') WHEN json_type(j,'"+path+"')='text' THEN substr(json_extract(j,'"+path+"'),1,40) WHEN json_type(j,'"+path+"') IS NOT NULL AND json_type(j,'"+path+"')<>'null' THEN '[invalid]' END AS "+as;
export async function handleInvoiceEvidence(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/invoice-evidence')return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams,client=q.get('client'),period=q.get('period'),from=q.get('from'),to=q.get('to');
 h.ok([...q.keys()].length===4&&[...q.keys()].every(k=>['client','period','from','to'].includes(k)&&q.getAll(k).length===1)&&typeof client==='string'&&/^[a-f0-9-]{36}$/.test(client)&&validPeriod(period)&&validDueDate(from)&&validDueDate(to)&&from<=to&&from.startsWith(period+'-')&&to.startsWith(period+'-'),'Alege firma și intervalul dintr-o singură lună.');
 const c=await h.checkClient(env,u,client);
 return h.json(await scopedInvoiceEvidence(env,u,h,c,from,to,period));
}
// Reused for the selected declaration report-period evidence; caller owns scope/period validation.
export async function scopedInvoiceEvidence(env,u,h,c,from,to,period,{rateEvidence=false}={}){
 const valid="typeof(issue_date)='text' AND issue_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(issue_date,'+0 days')=issue_date";
 const lineArray="CASE WHEN json_type(j,'$.lines')='array' THEN json_extract(j,'$.lines') ELSE '[]' END";
 const lineCount="json_array_length("+lineArray+")";
 const cols=[str('$.number','number',160),str('$.seller.cui','seller_cui',80),str('$.seller.name','seller_name',240),str('$.seller.country','seller_country',2),str('$.buyer.cui','buyer_cui',80),str('$.buyer.name','buyer_name',240),str('$.buyer.country','buyer_country',2),str('$.currency','currency',3),amount('$.net','net'),amount('$.vat','vat'),amount('$.total','total'),str('$.reverse','reverse',3),str('$.cashVAT','cash_vat',3),
 "CASE WHEN json_type(j,'$.creditNote') IN ('null','false') OR json_type(j,'$.creditNote') IS NULL THEN 0 WHEN json_type(j,'$.creditNote') IN ('integer','real','text') AND json_extract(j,'$.creditNote') IN (0,'0','false','') THEN 0 ELSE 1 END AS credit_note",
 "CASE WHEN json_type(j,'$.invoiceTypeCode') IN ('integer','text') THEN substr(json_extract(j,'$.invoiceTypeCode'),1,10) WHEN json_type(j,'$.invoiceTypeCode') IS NOT NULL AND json_type(j,'$.invoiceTypeCode')<>'null' THEN '[invalid]' END AS invoice_type",
 "CASE WHEN instr(coalesce(json_extract(j,'$.flags'),''),'Tip factură special')>0 OR instr(coalesce(json_extract(j,'$.flags'),''),'Ajustări la nivel de document')>0 THEN 1 ELSE 0 END AS special_type",
 "EXISTS(SELECT 1 FROM json_each("+lineArray+") x WHERE CASE WHEN x.type='object' THEN cast(json_extract(x.value,'$.net') AS REAL)<0 OR cast(json_extract(x.value,'$.vat') AS REAL)<0 ELSE 0 END) AS negative_lines",
 "CASE WHEN "+lineCount+" BETWEEN 1 AND 200 THEN (SELECT json_group_array(json_object('net',CASE WHEN x.type='object' THEN CASE WHEN json_type(x.value,'$.net') IN ('integer','real','text') THEN substr(json_extract(x.value,'$.net'),1,40) END END,'vat',CASE WHEN x.type='object' THEN CASE WHEN json_type(x.value,'$.vat') IN ('integer','real','text') THEN substr(json_extract(x.value,'$.vat'),1,40) END END"+(rateEvidence?",'rate',CASE WHEN x.type='object' AND json_type(x.value,'$.vatRate') IN ('integer','real','text') THEN substr(json_extract(x.value,'$.vatRate'),1,20) END":"")+")) FROM json_each("+lineArray+") x) END AS line_values",...(rateEvidence?["source_stamp"]:[])].join(',');
 // Bounded scalar fields only. Undatable invoices remain visible exceptions.
 const query="WITH approved AS (SELECT id,substr(name,1,241) AS name,status,substr(duplicate_key,1,501) AS duplicate_key,"+(rateEvidence?"json_array(updated_at,sha256,source,intake_period) AS source_stamp,":"")+"CASE WHEN json_valid(data) THEN CASE WHEN json_type(data)='object' THEN data ELSE '{}' END ELSE '{}' END AS j FROM documents WHERE workspace_id=? AND client_id=? AND kind='invoice' AND status IN ('approved','exported')), dated AS (SELECT *,json_extract(j,'$.date') AS issue_date FROM approved), matched AS (SELECT * FROM dated WHERE coalesce(("+valid+"),0)=0 OR issue_date BETWEEN ? AND ?), counts AS (SELECT count(*) AS matched,coalesce(sum(coalesce(("+valid+"),0)=0),0) AS invalid_dates,coalesce(sum("+lineCount+"),0) AS matched_lines FROM matched), visible AS (SELECT id,name,status,duplicate_key,CASE WHEN ("+valid+") THEN issue_date END AS issue_date,"+cols+" FROM matched WHERE (SELECT matched FROM counts)<="+INVOICE_EVIDENCE_LIMIT+" AND (SELECT matched_lines FROM counts)<="+INVOICE_EVIDENCE_LINE_LIMIT+" ORDER BY issue_date,id LIMIT "+INVOICE_EVIDENCE_LIMIT+") SELECT counts.*,visible.* FROM counts LEFT JOIN visible ON 1=1 ORDER BY visible.issue_date,visible.id";
 const rows=await h.all(env,query,u.workspace_id,c.id,from,to);
 const {matched,invalid_dates,matched_lines}=rows[0],meta={client:{id:c.id,name:c.name,cui:c.cui},period,from,to,matched,invalid_dates,source_limit:INVOICE_EVIDENCE_LIMIT,matched_lines,line_limit:INVOICE_EVIDENCE_LINE_LIMIT};
 if(matched>INVOICE_EVIDENCE_LIMIT||matched_lines>INVOICE_EVIDENCE_LINE_LIMIT)return {...meta,over_limit:true,partial:true,included:[],excluded:[],totals:[]};
 return {...meta,over_limit:false,...summarizeInvoiceEvidence(rows.filter(r=>r.id),c.cui,{rateEvidence})};
}
