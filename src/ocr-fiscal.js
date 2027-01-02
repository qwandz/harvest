import {validDueDate} from './workflow.js';
const fold=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\u00a0|\u202f/g,' ');
const unique=a=>[...new Set(a.filter(v=>v!==null&&v!==''&&v!==undefined))];
const one=a=>unique(a).length===1?unique(a)[0]:null;
const MONEY='([−-]?\\d(?:[\\d .,]*\\d)?[,.]\\d{2})(?:[ \\t]*(?:RON|LEI|EUR|USD|GBP))?';
const DATE='(?:20\\d{2}-\\d{2}-\\d{2}|\\d{1,2}[.\\/-]\\d{1,2}[.\\/-]20\\d{2})';
const label=(s,pattern)=>s.match(new RegExp('^\\s*(?:'+pattern+')\\s*[:=]?\\s*(?:[._·…]{1,}\\s*)?'+MONEY+'\\s*$'))?.[1];
export function printedAmount(value){
 let v=String(value??'').trim().replace(/\u00a0|\u202f/g,' ').replace('−','-');if(!/^-?\d[\d .,]*[,.]\d{2}$/.test(v))return null;
 const negative=v.startsWith('-');if(negative)v=v.slice(1);const pos=v.length-3,decimal=v[pos],integer=v.slice(0,pos),frac=v.slice(pos+1);
 // Allow exactly grouped thousands, not fuzzy punctuation or rate/amount pairs.
 const group=decimal===','?'\\.':',';const grouping=new RegExp('^\\d{1,3}(?:'+group+'\\d{3})+$');
 if(!/^\d+$/.test(integer)&&!/^\d{1,3}(?: \d{3})+$/.test(integer)&&!grouping.test(integer))return null;
 const cents=Number(integer.replace(/[ .,]/g,'')+frac);if(!Number.isSafeInteger(cents)||cents>100_000_000_000)return null;
 return (negative?-cents:cents)/100;
}
function fiscalDate(v){if(/^20\d{2}-\d{2}-\d{2}$/.test(v))return validDueDate(v)?v:'';const m=v.match(/^(\d{1,2})[.\/-](\d{1,2})[.\/-](20\d{2})$/);if(!m)return '';const d=m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');return validDueDate(d)?d:''}
const datesIn=s=>[...s.matchAll(new RegExp('(?:^|[^0-9])('+DATE+')(?=$|[^0-9])','g'))].map(x=>fiscalDate(x[1])).filter(Boolean);
// Cash registers print the receipt number anywhere on a line, often without spaces. Part of a date, an amount or a
// misread number ("00O42", "00 42") is never a number.
// "NR. 1 1508": a speck was read as a digit, or a space fell inside the number. Neither half is the number.
const splitNumber=s=>/\b(?:BON|NR|NUMAR|FISCAL)\b[\s.:#-]*\d{1,12}\s+\d{1,5}(?=\s|$)/.test(s);
const receiptNumber=s=>s.match(/(?:^|[^A-Z0-9])(?:(?:NR|NUMAR)\.?\s*(?:BON(?: FISCAL)?|BF)|ID\s*BON|BON(?: FISCAL)?\s*NR\.?|BF)\s*[:.#-]*\s*(\d{1,12})(?=\s*(?:$|DATA\b|ORA\b|[,;|])|\s+(?!\d{1,5}(?:\s|$)|[A-Z0-9]?\s))/)?.[1]||'';
// 2026/12/30, or a two-digit year beside "DATA", the time or the receipt number. 24-12-26 can be read both ways, so it stays blank.
function receiptDate(s,numbered){
 const full=s.match(/(?:^|[^\d])(20\d{2})[\/.](\d{2})[\/.](\d{2})(?!\d)/);if(full)return fiscalDate(full.slice(1).join('-'));
 const m=s.match(/(?:^|[^\d.\/-])(\d{2})([.\/-])(\d{2})\2(\d{2})(?![\d.\/-])(\s*(?:ORA\s*[:.]?\s*)?\d{2}[:.-]\d{2})?/);if(!m||!(numbered||m[5]||/\bDATA\b/.test(s))||/\bEXP/.test(s))return '';
 const now=new Date().getFullYear()%100,recent=y=>y>=20&&y<=now+1;if(!recent(+m[4])||m[2]==='-'&&recent(+m[1]))return '';
 return fiscalDate(m[1]+'.'+m[3]+'.20'+m[4]);
}
const amountLabels={total:'TOTAL(?: GENERAL| FACTURA| CU TVA| VANZARI| INCASAT| LEI| RON| EUR| USD)?|VALOARE TOTALA(?: CU TVA)?|TOTAL FACTURA CURENTA|VALOARE FACTURA(?: CURENTA)?|FACTURA CURENTA',payable:'TOTAL DE PLATA|TOTAL PLATA|TOTAL DE ACHITAT|VALOARE DE PLATA|SUMA DE PLATA|DE PLATA|TOTAL DE INCASAT|SUMA DE ACHITAT',net:'TOTAL FARA TVA|TOTAL NET|VALOARE NETA|BAZA IMPOZABILA|BAZA FARA TVA|VALOARE FARA TVA|FACTURA FARA TVA',vat:'TOTAL TVA|TVA TOTAL|VALOARE TVA|TOTAL TAXA PE VALOAREA ADAUGATA|TVA FACTURA CURENTA',cash:'NUMERAR|CASH|INCASARI NUMERAR',card:'CARD|CARD BANCAR|POS|PLATA CARD|INCASARI CARD'};
const amountFields=Object.keys(amountLabels);
// OCR often confuses a printed I/L with 1 and V with U. Correct only
// exact, known fiscal label tokens, never identifiers or monetary digits.
function normalizeLabel(line){return line.replace(/^\s*[O0]\s+(?=TOTA[L1]\b)/,'').replace(/^TOTA1(?=\s|[:=]|$)/,'TOTAL').replace(/^TOTAL TUA(?=\s|[:=]|$)/,'TOTAL TVA');}
// On a receipt a zero inside a word is the letter O (B0N, 0RA) and an O among digits is a zero (3O/12/2O26).
// Specks beside a word and double spaces come from the paper, and a time can touch the year (26/10/202621:12).
const receiptLine=s=>s.replace(/[′’‘´`'"]+/g,' ').replace(/(^|\s)[.,·•]+(?=[A-Z])/g,'$1').replace(/(\D20\d{2})(\d{2}:\d{2})(?!\d)/g,'$1 $2').replace(/(\d) ([.,]\d{2})(?=$|\s*[A-Z]?$)/,'$1$2').replace(/\s+/g,' ').trim().replace(/[A-Z0]{3,}/g,(w,i)=>/\d/.test(s[i-1]||'')||/\d/.test(s[i+w.length]||'')||w.replace(/0/g,'').length<2?w:w.replace(/0/g,'O'))
 .replace(/(^|[\s:#=])([\dO]+(?:[.,:\/-][\dO]+)*)(?=$|[\s,;])/g,(all,before,token)=>/\d/.test(token)?before+token.replace(/O/g,'0'):all)
 .replace(/\bCODFISCAL\b/g,'COD FISCAL').replace(/\bBONFISCAL\b/g,'BON FISCAL').replace(/\bTOTALTVA/g,'TOTAL TVA').replace(/\bTOTAL(LEI|RON)\b/g,'TOTAL $1');
// "TOTAL TVA A 21% 88,47" or "TVA A 21% 88,47": the VAT of one rate. It is the whole VAT only when it is the only rate.
const RATE_VAT=new RegExp('^\\s*(?:TOTAL\\s+)?TVA\\s*([A-E])?\\s*[:=-]?\\s*(\\d{1,2}(?:[.,]\\d{1,2})?)\\s*%\\s*[:=]?\\s*'+MONEY+'\\s*$');
function checkedRoPrefix(value){
 const v=String(value).replace(/\s/g,'');if(!/^R0\d{2,10}$/.test(v))return v;
 const n=v.slice(2).padStart(10,'0');let sum=0;for(let i=0;i<9;i++)sum+=Number(n[i])*Number('753217532'[i]);
 const check=(sum*10)%11;return (check===10?0:check)===Number(n[9])?'RO'+v.slice(2):'';
}
function extractReceiptRows(raw,total){
 // A bounded two-line thermal receipt layout: printed product reference and
 // description, followed by quantity × unit price and printed gross. Never
 // claim a complete list when any item is unreadable or totals don't match.
 if(typeof total!=='number'||total<=0)return [];
 const rows=[];let item=null;
 for(const original of raw){
  const line=fold(original);
  if(/^TOTAL\b/.test(normalizeLabel(line)))break;
  const product=original.match(/(?:^|\s)(\d{2,5}\.\d{3,6})\s*-?\s+([^\n]{2,130})$/);
  if(product&&/[A-Za-zĂÂÎȘȚăâîșț]/.test(product[2])){if(item)return [];item={code:product[1],description:product[2].trim().slice(0,120)};continue;}
  if(!item)continue;
  const m=line.match(/(?:^|\s|#)(\d{1,6}(?:[.,]\d{1,3})?)\s*(BUC|KG|L|M|SET)\s*[X×]\s*(\d{1,9}[.,]\d{2})\s+(\d{1,9}[.,]\d{2})\s*([A-Z])?\s*(?:[0-9])?$/);
  if(!m)continue;const quantity=Number(m[1].replace(',','.')),unitPrice=printedAmount(m[3]),gross=printedAmount(m[4]);
  if(!(quantity>0)||unitPrice===null||gross===null||Math.round(quantity*Math.round(unitPrice*100))!==Math.round(gross*100))return [];
  rows.push({...item,quantity,unit:m[2],unitPrice,gross,taxCode:m[5]||''});item=null;if(rows.length>60)return [];
 }
 return !item&&rows.length&&rows.reduce((n,r)=>n+Math.round(r.gross*100),0)===Math.round(total*100)?rows:[];
}
const empty=()=>({number:'',date:'',due:'',currency:'',seller:{name:'',cui:''},buyer:{name:'',cui:''},total:null,payable:null,net:null,vat:null,cash:null,card:null,flags:[],blocked:[],multi:false,typeMismatch:false});
export function extractFiscalText(text,kind){
 const d=empty(),raw=String(text??'').slice(0,100000).split(/\r?\n/).map(x=>x.trim()).filter(Boolean),lines=raw.map(v=>{const line=fold(v);return normalizeLabel(kind==='receipt'?receiptLine(line):line)});
 const warnings=[],numbers=[],issued=[],due=[],allDates=[],candidates=Object.fromEntries(amountFields.map(k=>[k,[]])),sellers=[],buyers=[],sellerNames=[],buyerNames=[],looseCuis=[],rateVat=[];let role='',roleAge=0;
 let invoices=0,receipts=0;const dueRx=/^\s*(?:DATA SCADENTEI|DATA SCADENTA|SCADENTA|TERMEN DE PLATA|DATA LIMITA DE PLATA|A SE ACHITA PANA LA|ACHITATI PANA LA)\b/,dateRx=/^\s*(?:DATA EMITERII(?: FACTURII)?|DATA FACTURII|DATA FACTURA|DATA DOCUMENTULUI|DATA BONULUI|DATA EMITERE|DATA FISCALA|DATA)\b/;
 const numberRx=/^\s*(?:BON(?: FISCAL)?\s+NR\.?|NR\.?\s+(?:BON(?: FISCAL)?|DOCUMENT|FACTURA)|NUMAR(?:UL)?\s+(?:BON(?: FISCAL)?|DOCUMENT|FACTURA)|FACTURA\s+NR\.?)\s*[:#.]?\s*([A-Z0-9][A-Z0-9./_-]{0,30})(?=$|\s)/;
 for(let i=0;i<lines.length;i++){
  const line=lines[i],original=raw[i];
  if(/^FACTURA(?:\s+FISCALA)?(?:\s+NR\b|\s+SERIA\b|\s*$|\s*[:#])/.test(line))invoices++;
  if(/^BON FISCAL(?:\s+NR\b|\s*$|\s*[:#])/.test(line))receipts++;
  const nr=line.match(numberRx)?.[1];if(nr&&/[1-9]/.test(nr)&&!fiscalDate(nr)&&!(kind==='receipt'&&splitNumber(line)))numbers.push(nr);
  const serial=line.match(/^\s*(?:FACTURA\s+)?SERIA\s*[:#]?\s*([A-Z0-9_-]{1,14})\s+(?:NR\.?|NUMAR)\s*[:#.]?\s*(\d{1,20})(?=\s|$)/);if(serial)numbers.push(serial[1]+' '+serial[2]);
  const dates=datesIn(line);if(kind==='receipt'){const footer=line.match(/\bDATA\s*[:=]?\s*(\d{1,2})[.\/ -](\d{1,2})[.\/ -](20\d{2})(?=\D|$)/);if(footer){const iso=fiscalDate(footer[1]+'.'+footer[2]+'.'+footer[3]);if(iso){issued.push(iso);allDates.push(iso)}}const bf=line.match(/^\s*BF\s*[:.#-]?\s*(\d{1,12})(?:\s+DATA\b|\s*$)/);if(bf&&/[1-9]/.test(bf[1]))numbers.push(bf[1]);
   const printed=receiptNumber(line),day=receiptDate(line,!!printed);if(/[1-9]/.test(printed))numbers.push(printed);if(day){issued.push(day);allDates.push(day)}
  }if(kind==='invoice'){
   const issueLabel='DATA EMITERII(?: FACTURII)?|DATA FACTURII|DATA FACTURA|DATA DOCUMENTULUI|DATA EMITERE',dueLabel='DATA SCADENTEI|DATA SCADENTA|SCADENTA|TERMEN DE PLATA|DATA LIMITA DE PLATA|A SE ACHITA PANA LA|ACHITATI PANA LA';
   const explicit=(pattern)=>[...line.matchAll(new RegExp('(?:^|[^A-Z])(?:'+pattern+')\\s*[:=]?\\s*('+DATE+')(?=$|[^0-9])','g'))].map(x=>fiscalDate(x[1])).filter(Boolean);
   const issueDates=explicit(issueLabel),dueDates=explicit(dueLabel);
   const nextDate=()=>lines[i+1]?.match(new RegExp('^\\s*('+DATE+')\\s*$'))?.[1];
   allDates.push(...dates.filter(v=>!dueDates.includes(v)));
   if(issueDates.length)issued.push(...issueDates);else if(dateRx.test(line)&&!dueRx.test(line)&&!dueDates.length){issued.push(...dates);if(!dates.length&&nextDate())issued.push(fiscalDate(nextDate()));}
   if(dueDates.length)due.push(...dueDates);else if(dueRx.test(line)&&!issueDates.length){due.push(...dates);if(!dates.length&&nextDate())due.push(fiscalDate(nextDate()));}
  }else if(dueRx.test(line))due.push(...dates);else{allDates.push(...dates);if(dateRx.test(line))issued.push(...dates)}
  for(const [key,pattern] of Object.entries(amountLabels)){
   if(kind!=='invoice'&&key==='total'&&/^(?:TOTAL FACTURA CURENTA|VALOARE FACTURA(?: CURENTA)?|FACTURA CURENTA)\b/.test(line))continue;
   let v=label(line,pattern);
   // A clearly labelled amount can wrap onto the next line, but never borrow
   // a number from an unrelated item or a VAT percentage column.
   if(!v&&new RegExp('^\\s*(?:'+pattern+')\\s*[:=]?\\s*$').test(line)&&lines[i+1])v=lines[i+1].match(new RegExp('^\\s*'+MONEY+'\\s*$'))?.[1];
   if(v){const n=printedAmount(v);if(n!==null)candidates[key].push(n)}
  }
  const byRate=kind==='receipt'&&line.match(RATE_VAT);if(byRate){const n=printedAmount(byRate[3]);if(n!==null)rateVat.push([byRate[1]||'',Number(byRate[2].replace(',','.')),n])}
  const supplier=/^\s*(?:FURNIZOR|VANZATOR|EMITENT)\b/,buyer=/^\s*(?:CUMPARATOR|BENEFICIAR|CLIENT)\b/;
  if(supplier.test(line)&&/\b(?:CUMPARATOR|BENEFICIAR|CLIENT)\b/.test(line.replace(supplier,''))){role='';roleAge=0;continue} // two columns are ambiguous
  if(supplier.test(line)||buyer.test(line)){role=supplier.test(line)?'seller':'buyer';roleAge=0;const name=original.replace(/^[^:]+:\s*/,'').trim();if(original.includes(':')&&name&&!/^(?:CUI|CIF|C\.?F\.?|COD FISCAL|RO\s*\d|\d+)/i.test(fold(name))&&!/\b(?:CUI|CIF|C\.?F\.?|COD FISCAL)\b/.test(fold(name)))(role==='seller'?sellerNames:buyerNames).push(name.slice(0,120));}
  else if(++roleAge>5)role='';
  const legalName=/[A-Z].*\b(?:S\.?R\.?L\.?|S\.?A\.?|P\.?F\.?A\.?|I\.?I\.?|I\.?F\.?)$/.test(line)&&!/^\s*(?:CUI|CIF|C\.?F\.?|COD FISCAL|BON|FACTURA)\b/.test(line);
  if(legalName&&role==='seller')sellerNames.push(original.slice(0,120));else if(legalName&&role==='buyer')buyerNames.push(original.slice(0,120));else if(legalName&&kind==='receipt'&&i<7&&!receipts)sellerNames.push(original.slice(0,120));
  const ids=[...line.matchAll(/\b(?:CUI|CIF|C\.?F\.?|COD FISCAL)\s*(?:FURNIZOR|CLIENT|CUMPARATOR|BENEFICIAR)?\s*[:.]?\s*((?:RO|R0)\s*\d{2,10}|\d{2,10})(?!\d)/g)];
  if(ids.length===1){const id=checkedRoPrefix(ids[0][1]),isBuyer=/(?:CUI|CIF|C\.?F\.?|COD FISCAL)\s+(?:CLIENT|CUMPARATOR|BENEFICIAR)\b/.test(line)||buyer.test(line),isSeller=/(?:CUI|CIF|C\.?F\.?|COD FISCAL)\s+FURNIZOR\b/.test(line)||supplier.test(line);if(isBuyer||(!isSeller&&role==='buyer'))buyers.push(id);else if(isSeller||role==='seller')sellers.push(id);else looseCuis.push(id)}
 }
 const invoiceLayout=lines.some(l=>/^FACTURA CURENTA\b/.test(l))&&lines.some(l=>/^TOTAL DE ACHITAT\b/.test(l));
 const ids=unique(numbers),invoiceIssue=unique(issued),dates=unique(allDates);d.multi=ids.length>1||((invoices>1||receipts>1)&&ids.length!==1)||(invoices>0&&receipts>0);d.typeMismatch=(kind==='receipt'&&(invoices>0&&receipts===0||invoiceLayout))||(kind==='invoice'&&receipts>0&&invoices===0);
 const currency=unique(lines.flatMap(l=>{if(!/\b(?:TOTAL|DE PLATA|MONEDA|VALUTA|TVA|NET)\b/.test(l))return [];return [...l.matchAll(/\b(LEI|RON|EUR|USD|GBP)\b/g)].map(m=>m[1]==='LEI'?'RON':m[1])}));
 if(currency.length===1)d.currency=currency[0];if(currency.length>1)warnings.push('Mai multe monede detectate; confirmă moneda documentului.');
 d.number=ids.length===1?ids[0]:'';d.date=invoiceIssue.length===1?invoiceIssue[0]:invoiceIssue.length===0&&dates.length===1?dates[0]:'';d.due=one(due)||'';
 if(!d.date&&dates.length>1){warnings.push('Mai multe date detectate; alege data emiterii din original.');d.blocked.push('date');}
 if(unique(due).length>1){warnings.push('Scadențe diferite detectate; completează manual.');d.blocked.push('due');}
 d.seller={name:one(sellerNames)||'',cui:one(sellers.length?sellers:kind==='receipt'?looseCuis:[])||''};d.buyer={name:one(buyerNames)||'',cui:one(buyers)||''};
 if(!candidates.vat.length&&rateVat.length&&unique(rateVat.map(x=>x[1])).length===1)candidates.vat.push(...rateVat.map(x=>x[2]));
 for(const key of amountFields){d[key]=one(candidates[key]);if(unique(candidates[key]).length>1){warnings.push('Valori diferite pentru '+({total:'total',payable:'de plată',net:'bază',vat:'TVA',cash:'numerar',card:'card'}[key])+'. Verifică originalul.');d.blocked.push(key);}}
 // Only use a clearly printed payable as gross total when no separate total is
 // present; never let a larger balance due silently override a printed gross.
 if(d.total===null&&!candidates.total.length&&d.payable!==null&&!lines.some(l=>/\b(?:SOLD|RESTANTA|AVANS|PENALITATI)\b/.test(l)))d.total=d.payable;
 if(d.total!==null&&d.net!==null&&d.vat!==null&&Math.abs(Math.round(d.total*100)-Math.round(d.net*100)-Math.round(d.vat*100))>2){warnings.push('Baza, TVA și totalul citite nu se reconciliază. Completează valorile din original.');d.net=d.vat=d.total=null;d.blocked.push('total','net','vat');}
 // No Romanian rate, 24% included, makes VAT more than a fifth of the total. Such a pair was read from the wrong rows.
 if(d.total!==null&&d.vat!==null&&Math.abs(d.vat)>Math.abs(d.total)*(kind==='receipt'?.2:1)+.02){warnings.push('TVA citită este prea mare față de total. Completează valorile din original.');d.net=d.vat=d.total=null;d.blocked.push('total','net','vat');}
 if(kind==='receipt'&&typeof d.total==='number'&&d.total>0){
  const tenders=[d.cash,d.card].filter(x=>typeof x==='number');
  if(tenders.length&&Math.abs(Math.round(d.total*100)-tenders.reduce((n,v)=>n+Math.round(v*100),0))>2){
   warnings.push('Sumele de plată citite nu coincid cu totalul; verifică numerar/card în original.');if(d.cash!==null)d.blocked.push('cash');if(d.card!==null)d.blocked.push('card');d.cash=d.card=null;
  }
 }
 if(d.multi||d.typeMismatch){warnings.push(d.multi?'Posibil mai multe documente în aceeași imagine. Selectează un singur document și citește din nou.':'Tipul documentului pare diferit de cel ales. Verifică originalul.');for(const k of amountFields)d[k]=null;d.number=d.date=d.due='';d.seller={name:'',cui:''};d.buyer={name:'',cui:''};}
 if(currency.length>1){for(const k of amountFields)d[k]=null;d.blocked.push('currency',...amountFields);}
 if(d.total===null)warnings.push('Totalul nu a fost identificat fără ambiguitate.');
 if(kind==='receipt'&&!d.multi&&!d.typeMismatch){d.receiptItems=extractReceiptRows(raw,d.total);
 const taxRates=unique(lines.flatMap(l=>{const m=l.match(/^TVA\s+[A-Z]\s*[:=]?\s*(\d{1,2}(?:[.,]\d{1,2})?)\s*%/);return m?[Number(m[1].replace(',','.'))]:[]})).filter(n=>Number.isFinite(n)&&n>=0&&n<=100);d.receiptVatRate=taxRates.length===1?taxRates[0]:null;if(taxRates.length>1)warnings.push('Mai multe cote TVA tipărite; verifică distribuția TVA.');}
 d.flags=warnings;return d;
}
// Delimited, bounded independent OCR passes. The original photograph stays
// untouched; the server can check disagreements even after the upload.
const MARK='--- HARVEST OCR PASS ';
export function encodeOCRPasses(primary,alternate,extra=[]){
 const candidates=[primary,alternate,...extra].filter(p=>p?.text?.trim()).filter((p,i,all)=>all.findIndex(x=>x.text.trim()===p.text.trim())===i).slice(0,4);
 const limit=Math.min(45000,Math.floor(99000/Math.max(1,candidates.length)));
 const clip=s=>{const t=String(s??'').trim();if(t.length<=limit)return t;const bounded=t.slice(0,limit),last=bounded.lastIndexOf('\n');return last>=0?bounded.slice(0,last):'';};
 const conf=x=>Math.round(Math.max(0,Math.min(100,Number(x)||0)));
 return candidates.map((p,i)=>MARK+(i+1)+' '+conf(p.confidence)+' ---\n'+clip(p.text)).join('\n');
}
export function decodeOCRPasses(text){const t=String(text??'').replace(/\r\n/g,'\n'),rx=/(?:^|\n)--- HARVEST OCR PASS ([1-4]) (\d{1,3}) ---\n/g,m=[...t.matchAll(rx)];if(!m.length||m[0].index!==0||m[0][1]!=='1'||m.some((v,i)=>Number(v[1])!==i+1))return [{text:t,confidence:null}];return m.map((v,i)=>({text:t.slice(v.index+v[0].length,m[i+1]?.index??t.length),confidence:Math.min(100,Number(v[2]))}));}
// The OCR profile can be wrong. Suggest a form only from explicit printed
// document-type evidence, never from a merchant name or an amount alone.
export function detectFiscalKind(text){
 const types=new Set();let mixed=false;
 for(const p of decodeOCRPasses(text)){
  if(p.confidence!==null&&p.confidence<50)continue;
  const lines=fold(p.text).split(/\r?\n/).map(l=>l.trim()),has=rx=>lines.some(l=>rx.test(l));
  const invoice=has(/^FACTURA(?: FISCALA)?(?:\s+(?:NR\.?|NUMAR|SERIA)\b|\s*$|\s*[:#])/)
   ||has(/^(?:NR\.?|NUMAR(?:UL)?)\s+FACTURA\b/)
   ||has(/^(?:FACTURA CURENTA|VALOARE FACTURA CURENTA)\b/)&&has(/^(?:TOTAL DE (?:ACHITAT|PLATA)|DATA SCADENTA|SCADENTA)\b/);
  const receipt=has(/^BON FISCAL(?:\s+NR\b|\s*$|\s*[:#])/)||has(/^BF\s*[:.#-]?\s*\d{1,12}\s+DATA\b/);
  const z=has(/^RAPORT(?: FISCAL)?\s+Z(?:\b|$)/)||has(/^RAPORT\s+DE INCHIDERE Z\b/);
  if(invoice)types.add('invoice');if(receipt)types.add('receipt');if(z)types.add('z');
  if(extractFiscalText(p.text,invoice?'invoice':'receipt').multi)mixed=true;
 }
 return {kind:types.size===1&&!mixed?[...types][0]:null,mixed:mixed||types.size>1};
}
export function mergeFiscalPasses(passes,parse,kind){
 const results=passes.map(p=>({p,d:parse(p.text)})),valid=results.filter(x=>x.p.confidence===null||x.p.confidence>=50);const best=valid[0]?.d??empty();
 if(!valid.length)return {...best,flags:['Citire cu încredere scăzută; completează din original.']};
 const out={...best,blocked:[...new Set(valid.flatMap(x=>x.d.blocked||[]))],seller:{...best.seller},buyer:{...best.buyer},flags:[...best.flags]};
 const keys=['number','date','due','currency','total','payable','net','vat','cash','card','other','device','km','passengerKm','trips'];
 for(const key of keys){const values=unique(valid.map(x=>x.d[key]));if(values.length>1||valid.some(x=>x.d.blocked?.includes(key))){out[key]=['number','date','due','currency','device'].includes(key)?'':null;out.blocked.push(key);out.flags.push('Citirile OCR nu coincid pentru '+({number:'număr',date:'dată',due:'scadență',currency:'monedă',total:'total',payable:'sumă de plată',net:'bază',vat:'TVA',cash:'numerar',card:'card',other:'alte încasări',device:'serie fiscală',km:'kilometri',passengerKm:'kilometri cu călători',trips:'curse'}[key]||key)+'. Verifică originalul.');}else if(values.length===1&&(out[key]===null||out[key]===''||out[key]===undefined))out[key]=values[0];}
 for(const side of ['seller','buyer'])for(const key of ['name','cui']){const values=unique(valid.map(x=>x.d[side]?.[key]));if(values.length===1)out[side][key]=values[0];else if(values.length>1){out[side][key]='';out.flags.push('Date diferite pentru '+(side==='seller'?'furnizor':'client')+'. Verifică originalul.')}}
 // A strong multiple-document or wrong-kind signal is never overridden by an
 // apparently cleaner alternate pass. No totals are combined across such scans.
 if(valid.some(x=>x.d.multi||x.d.typeMismatch||x.d.zWarning)){for(const key of amountFields)out[key]=null;out.number=out.date='';out.seller={name:'',cui:''};out.buyer={name:'',cui:''};out.zWarning=valid.find(x=>x.d.zWarning)?.d.zWarning||out.zWarning;out.flags.push(...valid.flatMap(x=>x.d.flags));}
 if([out.total,out.net,out.vat].every(x=>typeof x==='number')&&Math.abs(Math.round(out.total*100)-Math.round(out.net*100)-Math.round(out.vat*100))>2){out.total=out.net=out.vat=null;out.flags.push('Valorile din citiri nu se reconciliază; verifică originalul.');}
 if(kind==='receipt'){
 const detail=valid.filter(x=>x.d.receiptItems?.length&&x.d.total===out.total);
 const sig=x=>JSON.stringify(x.d.receiptItems.map(r=>[r.quantity,r.unit,r.unitPrice,r.gross]));
 out.receiptItems=detail.length&&!valid.some(x=>x.d.multi||x.d.typeMismatch)&&unique(detail.map(sig)).length===1?[...detail].sort((a,b)=>(b.p.confidence??50)-(a.p.confidence??50))[0].d.receiptItems:[];
 const rates=unique(valid.map(x=>x.d.receiptVatRate));out.receiptVatRate=rates.length===1&&!valid.some(x=>x.d.multi||x.d.typeMismatch)?rates[0]:null;
 }
 if(kind==='z'&&valid.some(x=>x.d.zMode==='taxi'))out.zMode='taxi';
 return {...out,flags:unique(out.flags).filter(flag=>out.total===null||flag!=='Totalul nu a fost identificat fără ambiguitate.')};
}
