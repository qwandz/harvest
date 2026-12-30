import {REMAINDER_KINDS} from './bank-allocation.js';
import Papa from 'papaparse';
import {XMLParser,XMLValidator} from 'fast-xml-parser';
import {validDueDate} from './workflow.js';
import {cui} from './documents.js';
export const BANK_LIMIT=500, BANK_BYTES=500_000;
const list=x=>Array.isArray(x)?x:x==null?[]:[x];
const txt=x=>String(typeof x==='object'&&x!==null?x['#text']??'':x??'').trim();
const short=(x,max=300)=>txt(x).slice(0,max);
function fail(m){throw Error(m)}
export function bankDate(v){let s=txt(v),m=s.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4})$/);if(m)s=m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');if(!validDueDate(s))fail('Dată invalidă: '+s.slice(0,30));return s}
export function bankCents(value,decimal=','){
 let s=txt(value).replace(/[\u00a0\u202f ]/g,'');if(!s)return 0;
 const thousands=decimal===','?'\\.':',';const dec=decimal===','?',':'\\.';
 if(!['.',','].includes(decimal)||!new RegExp('^[+-]?(?:\\d+|\\d{1,3}(?:'+thousands+'\\d{3})+)(?:'+dec+'\\d{1,2})?$').test(s))fail('Sumă invalidă sau separator zecimal greșit: '+s.slice(0,35));
 s=s.split(decimal===','?'.':',').join('').replace(',','.');const cents=Math.round(Number(s)*100);
 if(!Number.isSafeInteger(cents)||Math.abs(cents)>100_000_000_000)fail('Sumă prea mare.');return cents;
}
function csvData(raw,delimiter=''){
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>BANK_BYTES)fail('Fișierul trebuie să aibă sub 500 KB.');
 if(!['',';',',','\t'].includes(delimiter))fail('Separator de coloane invalid.');
 let p=Papa.parse(raw.replace(/^\uFEFF/,''),{delimiter,skipEmptyLines:'greedy',dynamicTyping:false});
 if(p.errors.some(x=>x.code!=='UndetectableDelimiter')||p.data.length<2)fail('CSV invalid sau fără tranzacții. Verifică antetul și separatorul.');
 const headers=p.data[0].map(x=>short(x,120));if(headers.length<2||headers.length>80||p.data.length>BANK_LIMIT+1)fail('Maximum 500 tranzacții și 80 coloane per extras.');
 if(p.data.slice(1).some(r=>r.length!==headers.length))fail('Unele rânduri au alt număr de coloane decât antetul.');
 return {headers,data:p.data.slice(1)};
}
const norm=x=>txt(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function inspectBankCSV(raw,delimiter=''){
 const {headers}=csvData(raw,delimiter),h=headers.map(norm),find=(re)=>String(h.findIndex(x=>re.test(x)));
 const map={date:find(/^(data|data tranzactiei|data operatiunii|date|booking date|transaction date|data contabilizarii)$/),description:find(/^(descriere|detalii|explicatii|description|details|memo|detalii tranzactie|nume beneficiar)$/),amount:find(/^(suma|valoare|amount|transaction amount)$/),debit:find(/^(debit|plati|iesiri|suma debit|debit amount)$/),credit:find(/^(credit|incasari|intrari|suma credit|credit amount)$/),reference:find(/^(referinta|reference|id tranzactie|transaction id)$/),currency:find(/^(moneda|currency|valuta)$/)};
 return {headers,map};
}
export function parseBankCSV(raw,m){
 const {headers,data}=csvData(raw,m.delimiter??'');const index=k=>{const v=String(m[k]??'-1');if(!/^-?\d+$/.test(v)||Number(v)<-1||Number(v)>=headers.length)fail('Coloană nevalidă: '+k);return Number(v)};
 const date=index('date'),desc=index('description'),amount=index('amount'),debit=index('debit'),credit=index('credit'),ref=index('reference'),ccy=index('currency');
 if(date<0||desc<0||(!['signed','split'].includes(m.mode))||(m.mode==='signed'?amount<0:debit<0||credit<0))fail('Alege data, descrierea și coloanele de sume.');
 const used=[date,desc,...(m.mode==='signed'?[amount]:[debit,credit]),...(ref>=0?[ref]:[]),...(ccy>=0?[ccy]:[])];if(new Set(used).size!==used.length)fail('Alege coloane distincte.');
 return data.map((r,i)=>{try{
  if(ccy>=0&&txt(r[ccy]).toUpperCase()!=='RON')fail('Doar tranzacțiile RON sunt acceptate.');
  let cents;if(m.mode==='signed')cents=bankCents(r[amount],m.decimal);else {let d=bankCents(r[debit],m.decimal),c=bankCents(r[credit],m.decimal);if(d<0||c<0||d&&c)fail('Debit și credit trebuie să fie pozitive și exclusive.');cents=c-d;}
  if(!cents)fail('Suma nu poate fi zero.');const description=short(r[desc],500);if(!description)fail('Descriere lipsă.');
  return {date:bankDate(r[date]),description,reference:ref<0?'':short(r[ref],160),cents};
 }catch(e){fail('Rândul '+(i+2)+': '+e.message)}})
}
const xml=new XMLParser({removeNSPrefix:true,ignoreAttributes:false,parseTagValue:false,processEntities:false,trimValues:true});
export function parseBankCamt(raw){
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>BANK_BYTES||/<!DOCTYPE|<!ENTITY/i.test(raw)||XMLValidator.validate(raw)!==true)fail('XML bancar invalid.');
 const doc=xml.parse(raw)?.Document?.BkToCstmrStmt,statements=list(doc?.Stmt);
 if(statements.length!==1)fail('Alege un extras camt.053 pentru un singur cont.');
 const stmt=statements[0],account=txt(stmt.Acct?.Id?.IBAN),ccy=txt(stmt.Acct?.Ccy);
 if(!/^RO[A-Z0-9]{22}$/.test(account)||ccy!=='RON')fail('Este necesar un cont IBAN românesc în RON.');
 const entries=list(stmt.Ntry);if(!entries.length||entries.length>BANK_LIMIT)fail('Extrasul trebuie să conțină 1–500 tranzacții.');
 const rows=entries.map((n,i)=>{try{
  const details=list(n.NtryDtls).flatMap(d=>list(d.TxDtls));
  if(details.length>1||list(n.NtryDtls).some(d=>Number(d.Btch?.NbOfTxs||1)>1)||txt(n.RvslInd)==='true')fail('Intrare grupată sau stornată; folosește un extras CSV detaliat.');
  const status=txt(n.Sts?.Cd??n.Sts);if(status&&status!=='BOOK')fail('Intrarea nu este contabilizată.');
  const d=details[0]??{},a=n.Amt,side=txt(n.CdtDbtInd);if(a?.['@_Ccy']!=='RON'||!['CRDT','DBIT'].includes(side))fail('Valută sau sens invalid.');
  const v=bankCents(txt(a),'.');if(v<=0)fail('Sumă invalidă.');
  const description=short([...list(d.RmtInf?.Ustrd).map(txt),txt(n.AddtlNtryInf),txt(d.AddtlTxInf),txt(d.RltdPties?.Cdtr?.Pty?.Nm??d.RltdPties?.Cdtr?.Nm),txt(d.RltdPties?.Dbtr?.Pty?.Nm??d.RltdPties?.Dbtr?.Nm)].filter(Boolean).join(' · '),500)||'Tranzacție camt.053';
  return {date:bankDate(txt(n.BookgDt?.Dt??n.BookgDt?.DtTm).slice(0,10)),description,reference:short(n.AcctSvcrRef??d.Refs?.AcctSvcrRef??d.Refs?.EndToEndId??n.NtryRef,160),cents:side==='CRDT'?v:-v};
 }catch(e){fail('Tranzacția '+(i+1)+': '+e.message)}});return {account,rows};
}
export function matchBankInvoice(row,d,clientCui){
 if(d.currency!=='RON'||!validDueDate(d.date)||d.date>row.date||Date.parse(row.date)-Date.parse(d.date)>180*86400000)return false;
 const total=d.payable??d.total;if(typeof total!=='number'||total<=0||Math.round(total*100)!==Math.abs(row.cents))return false;
 const client=cui(clientCui),seller=cui(d.seller?.cui),buyer=cui(d.buyer?.cui);
 return seller!==buyer&&(row.cents>0?seller===client:buyer===client);
}
export function bankReferenceMatch(row,d){
 const key=norm(d.number);return key.length>=3&&(' '+norm(row.description+' '+row.reference)+' ').includes(' '+key+' ');
}
export function bankTotals(rows){return rows.reduce((a,r)=>{if(r.cents>0)a.credit+=r.cents;else a.debit-=r.cents;return a},{credit:0,debit:0})}
export function bankReviewCSV(rows,links={},allocations={},rests={}){
 const split=Object.keys(allocations).length>0,explained=Object.keys(rests).length>0,fields=['Data','Descriere','Referință','Încasări RON','Plăți RON','Factură confirmată (ID Harvest)'];
 if(split)fields.push('Alocări (ID Harvest : RON)','Total alocat înregistrat RON','Rămas nealocat RON (numai alocări actuale)','Stare alocare');
 if(explained)fields.push('Rest explicat');
 const data=rows.map((r,i)=>{
  const out=[r.date,r.description,r.reference,r.cents>0?(r.cents/100).toFixed(2):'',r.cents<0?(-r.cents/100).toFixed(2):'',links[i]??''];
  if(split){const a=allocations[i]||[],sum=a.reduce((n,x)=>n+x.amount_cents,0),stale=a.some(x=>x.stale);out.push(a.map(x=>x.document_id+' : '+(x.amount_cents/100).toFixed(2)+(x.stale?' (de reverificat)':'')).join(' | '),a.length?(sum/100).toFixed(2):'',a.length&&!stale?((Math.abs(r.cents)-sum)/100).toFixed(2):'',!a.length?'':stale?'DE REVERIFICAT':sum===Math.abs(r.cents)?'Integral alocat':'Parțial alocat')}
  if(explained){const x=rests[i];out.push(x?REMAINDER_KINDS[x.kind]+' : '+(x.amount_cents/100).toFixed(2)+' · '+x.note:'')}
  return out;
 });
 return '\uFEFF'+Papa.unparse({fields,data},{delimiter:';',escapeFormulae:true});
}
