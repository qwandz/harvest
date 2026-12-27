import {validDueDate} from './workflow.js';
const normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const first=(t,re)=>t.match(re)?.[1]?.trim()??'';
const euroAmount=x=>{
 let v=String(x??'').trim().replace(/\s/g,'');if(!/^\d[\d.,]*[.,]\d{2}$/.test(v))return null;
 let pos=Math.max(v.lastIndexOf('.'),v.lastIndexOf(','));let whole=v.slice(0,pos).replace(/[.,]/g,''),fraction=v.slice(pos+1);let n=Number(whole+'.'+fraction);return Number.isFinite(n)&&n<=1e9?n:null;
};
const numberField=(t,rx)=>{const v=first(t,rx);return v?Number(v.replace(',','.')):null};
export function extractZFields(text){
 const t=normalize(text),lines=t.split(/\r?\n/),zMatches=[...t.matchAll(/(?:^|\n)[ \t]*(?:NR\.?\s*(?:RAPORT\s*)?Z|RAPORT(?:\s+FISCAL)?\s+Z(?:\s+NR\.?)?|NR\.?\s+INCHIDERE)\s*[:#.]?\s*(\d{1,10})(?=\s|$)/g)].map(m=>m[1]);
 const dateGroups=[...t.matchAll(/\b(\d{1,2})[.\/-](\d{1,2})[.\/-](20\d{2})\b/g)].map(m=>m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0')).filter(validDueDate);
 const iso=[...t.matchAll(/\b20\d{2}-\d{2}-\d{2}\b/g)].map(m=>m[0]).filter(validDueDate);
 const dates=[...new Set([...dateGroups,...iso])],ids=[...new Set(zMatches.map(n=>n.replace(/^0+(?=\d)/,'')))];
 const amount=(rx)=>{const results=lines.map(l=>first(l,rx)).filter(Boolean).map(euroAmount).filter(v=>v!==null);const unique=[...new Set(results)];return unique.length===1?unique[0]:null};
 const val='([0-9][0-9 .]*[,.][0-9]{2})';
 const total=amount(new RegExp('^\\s*(?:TOTAL(?:\\s+(?:GENERAL|INCASAT|INCASARI|DE PLATA|VANZARI|CU TVA|OPERATIUNI))?|VALOARE TOTALA(?:\\s+ZILNICA)?\\s+INCASATA|INCASARI TOTALE)\\s*[:=]?\\s*'+val+'(?:\\s*(?:RON|LEI))?\\s*$'));
 const vat=amount(new RegExp('^\\s*(?:TOTAL\\s+TVA|TVA\\s+TOTAL|VALOARE TOTALA(?:\\s+ZILNICA)?\\s+TVA)\\s*[:=]?\\s*'+val+'(?:\\s*(?:RON|LEI))?\\s*$'));
 const cash=amount(new RegExp('^\\s*(?:NUMERAR|CASH|INCASARI NUMERAR)\\s*[:=]?\\s*'+val+'(?:\\s*(?:RON|LEI))?\\s*$'));
 const card=amount(new RegExp('^\\s*(?:CARD|POS|INCASARI CARD)\\s*[:=]?\\s*'+val+'(?:\\s*(?:RON|LEI))?\\s*$'));
 const other=amount(new RegExp('^\\s*(?:ALTE INCASARI|ALTE MIJLOACE DE PLATA)\\s*[:=]?\\s*'+val+'(?:\\s*(?:RON|LEI))?\\s*$'));
 const net=amount(new RegExp('^\\s*(?:TOTAL\\s+FARA\\s+TVA|BAZA IMPOZABILA|TOTAL NET)\\s*[:=]?\\s*'+val+'(?:\\s*(?:RON|LEI))?\\s*$'));
 const device=first(t,/(?:^|\n)\s*(?:SERIE FISCALA|SERIA FISCALA|SERIE MF|NR\.?\s*UNic(?:\s+DE IDENTIFICARE)?|NUI)\s*[:#]?\s*([A-Z0-9-]{5,32})(?=\s|$)/i);
 const isTaxi=/\b(?:TAXIMETR(?:IE|U|IST)|TAXI|PARCURS(?:UL)? TOTAL|KM CU CALATORI)\b/.test(t),isX=/\bRAPORT(?:\s+NEFISCAL)?\s+X\b/.test(t)&&!ids.length,multiple=ids.length>1;
 const km=numberField(t,/(?:^|\n)\s*(?:PARCURS(?:UL)? TOTAL(?: ZILNIC)?|KM TOTAL(?:I)?)\s*[:=]?\s*(\d{1,7}(?:[.,]\d{1,3})?)(?:\s*KM)?\s*(?=\n|$)/);
 const passengerKm=numberField(t,/(?:^|\n)\s*(?:PARCURS(?:UL)?(?: TOTAL)?(?: ZILNIC)? CU CALATORI|KM CU CALATORI|KM OCUPAT(?:I)?)\s*[:=]?\s*(\d{1,7}(?:[.,]\d{1,3})?)(?:\s*KM)?\s*(?=\n|$)/);
 const trips=numberField(t,/(?:^|\n)\s*(?:NR\.?\s*CURSE|NUMAR(?:UL)? CURSE|TOTAL CURSE)\s*[:=]?\s*(\d{1,6})\s*(?=\n|$)/);
 const flags=['OCR orientativ. Compară fiecare valoare cu originalul.'];
 if(multiple)flags.push('Mai multe numere Z detectate. Încarcă fiecare raport separat și solicită corectură.');
 if(isX)flags.push('Pare raport X (nefiscal), nu raport Z. Verifică tipul documentului.');
 if(dates.length>1)flags.push('Mai multe date detectate: selectează data raportului Z din original.');
 if(total===null)flags.push('Totalul nu a fost identificat fără ambiguitate.');
 if(!device)flags.push('Seria fiscală nu a fost identificată; completeaz-o din original, dacă este vizibilă.');
 if(isTaxi)flags.push('Taximetrie: defalcarea mijloacelor de plată poate lipsi din raport. Nu completa zero pentru date care nu sunt tipărite.');
 return {number:ids.length===1?zMatches[0]:'',date:dates.length===1?dates[0]:'',total:multiple||isX?null:total,vat,net,cash,card,other,device,zMode:isTaxi?'taxi':'standard',km,passengerKm,trips,flags,zWarning:multiple?'multiple':isX?'x':''};
}
export const zIdentity=d=>{
 const serial=normalize(d.device).replace(/\s/g,'');const number=String(d.number??'').trim().replace(/^0+(?=\d)/,'');
 return /^[A-Z0-9-]{5,32}$/.test(serial)&&/^\d{1,10}$/.test(number)?'Z|'+serial+'|'+number:null;
};
export function zSequenceWarnings(docs){
 const groups=new Map();for(const d of docs){if(!['approved','exported'].includes(d.status))continue;const data=d.data??{},key=zIdentity(data);if(!key||!validDueDate(data.date))continue;const [,serial,n]=key.split('|');if(!groups.has(serial))groups.set(serial,[]);groups.get(serial).push({n:Number(n),date:data.date});}
 const warnings=[];for(const [serial,rows] of groups){rows.sort((a,b)=>a.n-b.n);for(let i=1;i<rows.length;i++)if(rows[i].n-rows[i-1].n>1)warnings.push({serial,from:rows[i-1].n+1,to:rows[i].n-1});}return warnings;
}
