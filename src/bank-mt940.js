// Conservative single final MT940 statement subset, based on ING Business
// MT940 format guide pp. 4–8 and BCR MT format guide pp. 6–7.
// Reject multi-account, intermediate, reversal and ambiguous formats.
import {validDueDate} from './workflow.js';
const MAX_BYTES=500000,MAX_ROWS=500,MAX_AMOUNT=100000000000;
const fail=m=>{throw Error(m)};
function day(s){
 if(!/^\d{6}$/.test(s))fail('Dată MT940 invalidă.');
 const d='20'+s.slice(0,2)+'-'+s.slice(2,4)+'-'+s.slice(4,6);
 if(!validDueDate(d))fail('Dată MT940 invalidă.');return d;
}
function amount(s,max=MAX_AMOUNT){
 const m=s.match(/^(\d{1,13}),(\d{0,2})$/);
 if(!m)fail('Suma MT940 trebuie să folosească virgula zecimală, fără grupare.');
 const cents=Number(m[1])*100+Number(m[2].padEnd(2,'0'));if(!Number.isSafeInteger(cents)||cents>max)fail('Suma MT940 depășește limita.');
 return cents;
}
function balance(v){
 const m=v.match(/^([CD])(\d{6})(RON)(\d{1,13},\d{0,2})$/);
 if(!m)fail('Soldul trebuie să aibă dată, semn C/D și monedă RON.');
 return {date:day(m[2]),cents:(m[1]==='C'?1:-1)*amount(m[4],999999999999999)};
}
function iban(raw){
 const v=raw.trim().toUpperCase(),m=v.match(/^(?:[A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?\/)?(RO\d{2}[A-Z]{4}[A-Z0-9]{16})$/);
 if(!m)fail('Câmpul de cont trebuie să conțină un singur IBAN românesc explicit.');
 const a=m[1];let mod=0;for(const ch of a.slice(4)+a.slice(0,4)){const n=/[A-Z]/.test(ch)?String(ch.charCodeAt(0)-55):ch;for(const x of n)mod=(mod*10+Number(x))%97}
 if(mod!==1)fail('IBAN MT940 invalid (cifră de control).');return a;
}
function fields(raw){
 if(typeof raw!=='string'||new TextEncoder().encode(raw).length>MAX_BYTES||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufffd]/.test(raw))fail('Fișier MT940 invalid sau prea mare.');
 const lines=raw.replace(/^\uFEFF/,'').trim().split(/\r\n|\n|\r/),out=[];
 for(const line of lines){
  if(!line.trim())continue;
  const m=line.match(/^:([0-9]{2}[A-Z]?):(.*)$/);
  if(m)out.push({tag:m[1],value:m[2].trim(),extra:[]});
  else {const prior=out.at(-1);if(!prior||!['61','86'].includes(prior.tag)||line.startsWith(':')||line.length>200||/^[{}-]+$/.test(line.trim()))fail('Antet / continuare MT940 nesuportată. Exportă extrasul text final fără anvelopă SWIFT.');prior.extra.push(line.trim());if(prior.extra.length>6)fail('Prea multe linii de detalii MT940.');}
  if(out.length>MAX_ROWS*2+12)fail('Extrasul depășește 500 tranzacții.');
 }
 return out;
}
function booking(value,entry,open,close){
 if(!entry){if(value<open||value>close)fail('Data de valoare fără dată contabilizare nu este în perioada extrasului.');return value}
 const candidates=[];for(let y=Number(open.slice(0,4));y<=Number(close.slice(0,4));y++){const date=y+'-'+entry.slice(0,2)+'-'+entry.slice(2);if(validDueDate(date)&&date>=open&&date<=close)candidates.push(date)}
 if(candidates.length!==1)fail('Data contabilizării MT940 este ambiguă sau în afara extrasului.');
 if(Math.abs(Date.parse(candidates[0])-Date.parse(value))>366*86400000)fail('Data de valoare și data contabilizării sunt prea îndepărtate.');return candidates[0];
}
export function parseBankMT940(raw){
 const f=fields(raw),tags=f.map(x=>x.tag);
 if(tags[0]!=='20'||tags[1]!=='25'||tags[2]!=='28C'||tags[3]!=='60F'||tags.filter(t=>t==='62F').length!==1)fail('Este necesar un extras MT940 final complet, pentru un singur cont.');
 if(!/^[^\s].{0,15}$/.test(f[0].value)||!/^\d{1,5}(?:\/\d{1,5})?$/.test(f[2].value))fail('Referința sau numărul extrasului MT940 este invalid.');
 const seq=f[2].value.split('/');if(seq.length>1&&Number(seq[1])!==1)fail('Extras MT940 paginat; exportă un extras final complet.');
 const account=iban(f[1].value),start=balance(f[3].value),endIndex=tags.indexOf('62F'),end=balance(f[endIndex].value);
 if(endIndex<4||end.date<start.date||(Date.parse(end.date)-Date.parse(start.date))/86400000>366)fail('Perioada extrasului MT940 este invalidă sau prea lungă.');
 let tail=f.slice(endIndex+1);if(tail[0]?.tag==='64'){balance(tail[0].value);tail=tail.slice(1)}
 if(tail.length>1||tail.some(x=>x.tag!=='86'))fail('Extras multiplu, sold intermediar sau câmp MT940 nesuportat.');
 const rows=[],fingerprintRows=[];
 for(let i=4;i<endIndex;i++){
  const field=f[i];if(field.tag!=='61')fail('Câmp MT940 neașteptat înaintea soldului final.');
  const m=field.value.match(/^(\d{6})(\d{4})?([CD])([A-Z])?(\d{1,13},\d{0,2})([A-Z][A-Z0-9]{3})(.+)$/);
  if(!m)fail('Tranzacție MT940 invalidă sau stornată. Sunt acceptate numai sensurile C/D.');
  if(m[4]&&m[4]!=='N')fail('Codul de monedă al tranzacției nu este RON.');
  const valueDate=day(m[1]),date=booking(valueDate,m[2],start.date,end.date),cents=amount(m[5])*(m[3]==='C'?1:-1);
  if(!cents)fail('Tranzacție MT940 cu valoare zero.');
  const refs=m[7].split('//');if(refs.length>2||refs.some(x=>!x.trim()||x.trim().length>16))fail('Referință MT940 invalidă sau format suplimentar nesuportat.');
  const owner=refs[0].trim(),bank=refs[1]?.trim()||'',extra=[...field.extra];
  if(f[i+1]?.tag==='86'&&i+1<endIndex){const detail=f[++i];extra.push(detail.value,...detail.extra)}
  const description=extra.join(' ').replace(/\s+/g,' ').trim()||'Tranzacție MT940 '+m[6];
  if(description.length>500)fail('Descriere MT940 prea lungă.');
  rows.push({date,description,reference:[owner,bank].filter(Boolean).join(' / '),cents});
  fingerprintRows.push([date,valueDate,cents,m[6],owner,bank]);
  if(rows.length>MAX_ROWS)fail('Maximum 500 tranzacții per extras.');
 }
 if(!rows.length)fail('Extrasul nu conține tranzacții.');
 const delta=rows.reduce((n,r)=>n+r.cents,0);
 if(start.cents+delta!==end.cents)fail('Soldul inițial și tranzacțiile nu se reconciliază exact cu soldul final. Importul a fost refuzat.');
 const statement_key=end.date+':'+String(Number(seq[0]));
 return {account,rows,opening:start,closing:end,statement_key,fingerprint:JSON.stringify(fingerprintRows.map(r=>JSON.stringify(r)).sort())};
}
