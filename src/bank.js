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
const DATE_HEAD=/^(data|data tranzactiei|data tranzactie|data operatiunii|data operatiune|data inregistrarii|data procesarii|date|booking date|transaction date|data contabilizarii)$/,MONEY_HEAD=/^(suma|suma ron|valoare|amount|transaction amount|debit|credit|plati|incasari|iesiri|intrari|suma debit|suma credit|debit amount|credit amount)$/;
/** Banks print the account and period above the table and totals below it. Only lines that are clearly not transactions are set aside. */
function tableOnly(rows){
 const head=rows.slice(0,40).findIndex(r=>{const h=r.map(norm);return h.some(x=>DATE_HEAD.test(x))&&h.some(x=>MONEY_HEAD.test(x))}),top=Math.max(0,head),body=rows.slice(top);
 while(head>=0&&body.length>2&&/^(total|totaluri|rulaj|sold|sold final|sold initial)\b/.test(norm(body.at(-1).find(x=>norm(x))||'')))body.pop();
 return {above:rows.slice(0,top),rows:body};
}
export function validIban(v){const a=txt(v).toUpperCase().replace(/ /g,'');if(!/^RO\d{2}[A-Z]{4}[A-Z0-9]{16}$/.test(a))return false;let mod=0;for(const ch of a.slice(4)+a.slice(0,4))for(const x of /[A-Z]/.test(ch)?String(ch.charCodeAt(0)-55):ch)mod=(mod*10+Number(x))%97;return mod===1}
/** The printed balance must move by exactly the transactions between two printed values, oldest or newest first. */
function checkBalances(rows,known){
 const at=known.map((v,i)=>v===null?-1:i).filter(i=>i>=0);if(at.length<2)return false;
 const broken=newest=>at.slice(1).find((j,n)=>{const i=at[n],sum=rows.slice(newest?i:i+1,newest?j:j+1).reduce((a,r)=>a+r.cents,0);return (newest?known[i]-known[j]:known[j]-known[i])!==sum});
 const a=broken(false);if(a===undefined||broken(true)===undefined)return true;
 fail('Soldul tipărit nu se potrivește cu tranzacțiile la rândul '+(a+2)+' al tabelului. Verifică sensul sumelor sau dacă lipsesc rânduri.');
}
function csvData(raw,delimiter=''){
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>BANK_BYTES)fail('Fișierul trebuie să aibă sub 500 KB.');
 if(!['',';',',','\t'].includes(delimiter))fail('Separator de coloane invalid.');
 let p=Papa.parse(raw.replace(/^\uFEFF/,''),{delimiter,skipEmptyLines:'greedy',dynamicTyping:false});
 if(p.errors.some(x=>x.code!=='UndetectableDelimiter')||p.data.length<2)fail('CSV invalid sau fără tranzacții. Verifică antetul și separatorul.');
 const {above,rows:table}=tableOnly(p.data);if(table.length<2)fail('CSV fără tranzacții sub antet.');
 const headers=table[0].map(x=>short(x,120));if(headers.length<2||headers.length>80||table.length>BANK_LIMIT+1)fail('Maximum 500 tranzacții și 80 coloane per extras.');
 if(table.slice(1).some(r=>r.length!==headers.length))fail('Unele rânduri au alt număr de coloane decât antetul.');
 return {headers,data:table.slice(1),above};
}
const norm=x=>txt(x).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
export function inspectBankCSV(raw,delimiter=''){
 const {headers,above}=csvData(raw,delimiter),h=headers.map(norm),find=(re)=>String(h.findIndex(x=>re.test(x)));
 const map={date:find(DATE_HEAD),description:find(/^(descriere|detalii|explicatii|description|details|memo|detalii tranzactie|nume beneficiar)$/),amount:find(/^(suma|suma ron|valoare|amount|transaction amount)$/),debit:find(/^(debit|plati|iesiri|suma debit|debit amount)$/),credit:find(/^(credit|incasari|intrari|suma credit|credit amount)$/),balance:find(/^(sold|sold contabil|sold final|balance|running balance)$/),reference:find(/^(referinta|referinta tranzactiei|numar referinta|reference|id tranzactie|transaction id)$/),currency:find(/^(moneda|currency|valuta)$/)};
 const ibans=[...new Set((above.flat().join(' ').toUpperCase().match(/\bRO\d{2} ?[A-Z]{4}(?: ?[A-Z0-9]{4}){4}\b/g)||[]).map(x=>x.replace(/ /g,'')).filter(validIban))];
 return {headers,map,account:ibans.length===1?ibans[0]:'',skipped:above.length};
}
export function parseBankCSV(raw,m){
 const {headers,data}=csvData(raw,m.delimiter??'');const index=k=>{const v=String(m[k]??'-1');if(!/^-?\d+$/.test(v)||Number(v)<-1||Number(v)>=headers.length)fail('Coloană nevalidă: '+k);return Number(v)};
 const date=index('date'),desc=index('description'),amount=index('amount'),debit=index('debit'),credit=index('credit'),ref=index('reference'),ccy=index('currency'),bal=index('balance');
 if(date<0||desc<0||(!['signed','split'].includes(m.mode))||(m.mode==='signed'?amount<0:debit<0||credit<0))fail('Alege data, descrierea și coloanele de sume.');
 const used=[date,desc,...(m.mode==='signed'?[amount]:[debit,credit]),...(ref>=0?[ref]:[]),...(ccy>=0?[ccy]:[]),...(bal>=0?[bal]:[])];if(new Set(used).size!==used.length)fail('Alege coloane distincte.');
 const rows=data.map((r,i)=>{try{
  if(ccy>=0&&txt(r[ccy]).toUpperCase()!=='RON')fail('Doar tranzacțiile RON sunt acceptate.');
  let cents;if(m.mode==='signed')cents=bankCents(r[amount],m.decimal);else {let d=bankCents(r[debit],m.decimal),c=bankCents(r[credit],m.decimal);if(d<0||c<0||d&&c)fail('Debit și credit trebuie să fie pozitive și exclusive.');cents=c-d;}
  if(!cents)fail('Suma nu poate fi zero.');const description=short(r[desc],500);if(!description)fail('Descriere lipsă.');
  return {date:bankDate(r[date]),description,reference:ref<0?'':short(r[ref],160),cents};
 }catch(e){fail('Rândul '+(i+2)+': '+e.message)}});
 if(bal>=0)checkBalances(rows,data.map((r,i)=>{try{return txt(r[bal])?bankCents(r[bal],m.decimal):null}catch(e){fail('Sold, rândul '+(i+2)+': '+e.message)}}));
 return rows;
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
 }catch(e){fail('Tranzacția '+(i+1)+': '+e.message)}});
 const balance=code=>{const found=list(stmt.Bal).filter(b=>txt(b.Tp?.CdOrPrtry?.Cd)===code);if(!found.length)return null;if(found.length>1||found[0].Amt?.['@_Ccy']!=='RON'||!['CRDT','DBIT'].includes(txt(found[0].CdtDbtInd)))fail('Solduri camt.053 neclare.');return bankCents(txt(found[0].Amt),'.')*(txt(found[0].CdtDbtInd)==='CRDT'?1:-1)};
 const opening=balance('OPBD')??balance('PRCD'),closing=balance('CLBD'),checked=opening!==null&&closing!==null;
 if(checked&&opening+rows.reduce((n,r)=>n+r.cents,0)!==closing)fail('Soldul inițial plus tranzacțiile nu dă soldul final. Extrasul este incomplet.');
 return {account,rows,opening,closing,checked};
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
