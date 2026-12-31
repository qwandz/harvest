import {ZONES,deadlineText,sheetFresh} from './grant-calls.js';
import {accountingDay} from './workflow.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
/** Card facts: what the source published, completed by the sheet. An old sheet stays visible, marked for a new reading. */
export function callFacts(item,sheet){
 const s=sheet||{};return {known:!!sheet,fresh:sheetFresh(sheet),deadline:deadlineText(sheet),facts:[
  ['Autoritate',s.authority||item.sourceTitle],['Ghid și versiune',s.guide_version],['Corrigenda',s.corrigenda],['Regiune / arie',s.region||item.region],['CAEN',s.caen],['Cofinanțare',s.cofinancing],['Solicitanți',item.applicants],['Buget publicat',item.amount]
 ].map(([k,v])=>[k,v||'De verificat în ghid']),guide:s.guide_url||'',note:sheet?(sheetFresh(sheet)?'Ghid citit la ':'De reconfirmat · ghid citit la ')+s.checked_on.split('-').reverse().join('.')+' de '+s.author:'Ghidul nu a fost citit încă în cabinet'};
}
export function mountCallSheet(root,item,{sheet,post,notify,done}){
 const f=make('form',undefined,'law-sheet'),i={},error=make('p',undefined,'error'),go=make('button','Salvează fișa','btn');error.setAttribute('role','alert');
 const add=(name,label,type='text',max=300,required=false)=>{const l=make('label',label,'field'),x=make('input');x.type=type;if(type==='text')x.maxLength=max;x.required=required;x.value=sheet?.[name]||'';i[name]=x;l.append(x);return l};
 const zone=make('label','Fusul orar din ghid','field'),z=make('select');for(const [k,v] of Object.entries(ZONES)){const o=make('option',v);o.value=k;z.append(o)}z.value=sheet?.timezone||'Europe/Bucharest';zone.append(z);
 const ok=make('label',undefined,'flex'),tick=make('input');tick.type='checkbox';tick.required=true;ok.append(tick,'Am citit ghidul, nu doar anunțul');
 f.append(make('p',item.title),add('authority','Autoritatea care finanțează','text',200,true),add('guide_url','Linkul ghidului','url',600,true),add('guide_version','Versiunea sau data ghidului','text',200,true),add('corrigenda','Corrigenda, opțional'),add('region','Regiunea, opțional'),add('caen','Coduri CAEN eligibile, opțional'),add('cofinancing','Cofinanțarea firmei, opțional'),add('deadline','Termenul de depunere, cu oră','datetime-local'),zone,add('checked_on','Data la care ai citit ghidul','date',10,true),ok,error,go);
 i.authority.value||=item.sourceTitle||'';i.region.value||=item.region||'';i.checked_on.value=i.checked_on.max=accountingDay();root.append(f);
 f.onsubmit=async e=>{e.preventDefault();go.disabled=true;error.textContent='';try{await post('/grant-calls',{...Object.fromEntries(Object.entries(i).map(([k,x])=>[k,x.value])),timezone:z.value,url:item.url,title:item.title,version:sheet?.version||0,confirm:tick.checked});notify('Fișa apelului este salvată.');done()}catch(x){if(root.isConnected){error.textContent=x.message;go.disabled=false}}};
}
