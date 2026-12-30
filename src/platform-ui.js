import {rulesPanel} from './fiscal-rules-ui.js';
// Operator panel and the pilot cabinet's request for real provider access.
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const button=(text,action,cls='btn secondary small')=>{const n=make('button',text,cls);n.type='button';n.onclick=action;return n};
const pill=(text,tone)=>{const n=make('span',text,'connection-status');n.dataset.tone=tone;return n};
const number=new Intl.NumberFormat('ro-RO',{maximumFractionDigits:1});
export const usageText=(amount,unit)=>unit==='bytes'?number.format(amount/1048576)+' MB':number.format(amount);
const panel=(root,title,sub)=>{const el=make('section',undefined,'panel platform-panel');el.append(make('h2',title));if(sub)el.append(make('p',sub,'muted'));root.append(el);return el};
const table=(heads,rows,caption)=>{
 const wrap=make('div',undefined,'platform-table'),t=make('table');t.append(make('caption',caption,'sr-only'));const hr=make('tr');for(const h of heads){const th=make('th',h);th.scope='col';hr.append(th)}const head=make('thead');head.append(hr);
 const body=make('tbody');for(const row of rows){const tr=make('tr');row.forEach((cell,i)=>{const td=make('td');td.dataset.label=heads[i];td.append(cell instanceof Node?cell:document.createTextNode(String(cell??'—')));tr.append(td)});body.append(tr)}
 t.append(head,body);wrap.append(t);return wrap;
};
export function mountPlatformPanel(root,{api,post,notify}){
 let alive=true,busy=false;const live=()=>alive&&root.isConnected;
 async function act(fn){if(busy)return;busy=true;try{await fn();if(live())await load()}catch(e){if(live())notify(e.message)}finally{busy=false}}
 function paint(d){
  root.replaceChildren();root.className='platform-screen';
  const top=make('header');top.append(make('h1','Starea platformei'),make('p','Versiunea publicată, cabinetele și consumul. Documentele și clienții altor cabinete nu sunt vizibili aici.','muted'),button('Reîncarcă',()=>void act(async()=>{})));root.append(top);
  const release=panel(root,'Versiune și servicii'),list=make('dl',undefined,'wizard-kv');
  const migration=d.migration.current===null?pill('Migrare necunoscută','pending'):d.migration.current?pill('La zi · '+d.migration.applied,'good'):pill('Aplicată '+d.migration.applied+' · așteptată '+d.migration.expected,'failed');
  for(const [k,v] of [['Versiune',d.release.revision?.slice(0,12)||'necunoscută'],['Rulare teste',d.release.tested_run||'necunoscută'],['Bază de date',migration]]){const dd=make('dd');dd.append(v);list.append(make('dt',k),dd)}
  const services=make('div',undefined,'flex');for(const s of d.services)services.append(pill(s.name+(s.on?' · activ':' · inactiv'),s.on?'good':'neutral'));release.append(list,services);
  const cabinets=panel(root,'Cabinete','Accesul real permite ANAF, SAGA și documente fiscale reale. Aprobă numai cabinete cunoscute.');
  cabinets.append(table(['Cabinet','Acces','Firme','Documente','ANAF','Acțiune'],d.cabinets.map(c=>{
   const pilot=c.access_mode==='pilot',main=c.id==='harvest-owner';
   const action=main||c.access_mode==='commercial'?'—':button(pilot?'Aprobă accesul real':'Revino la pilot',()=>{if(!window.confirm(pilot?'Aprobi conexiuni și documente reale pentru „'+c.name+'”?':'Oprești conexiunile reale pentru „'+c.name+'”? Autorizarea ANAF salvată se șterge.'))return;void act(async()=>{await post('/platform/access',{workspace_id:c.id,mode:pilot?'private':'pilot',confirm:true});notify('Accesul a fost actualizat.')})},pilot&&c.request==='pending'?'btn small':'btn secondary small');
   return [c.name,pill(pilot?(c.request==='pending'?'A cerut acces':'Pilot'):'Acces real',pilot?(c.request==='pending'?'pending':'neutral'):'good'),c.firms,c.documents,c.anaf_connected?'Autorizat':'—',action];
  }),'Cabinetele platformei'));
  const usage=panel(root,'Consum luna aceasta','Pragul avertizează la 80%. Nu oprește automat munca nimănui.');
  usage.append(table(['Resursă','Consum','Prag lunar','Stare','Alternativă la depășire','Modifică'],d.usage.map(x=>{
   const edit=button('Setează pragul',()=>{const factor=x.unit==='bytes'?1048576:1,raw=window.prompt('Prag lunar pentru „'+x.label+'”'+(x.unit==='bytes'?' (MB)':'')+'. Lasă gol pentru a-l elimina.',x.limit?String(Math.round(x.limit/factor)):'');if(raw===null)return;const value=raw.trim();if(value&&!/^[1-9]\d{0,9}$/.test(value)){notify('Introdu un număr întreg pozitiv.');return}void act(()=>post('/platform/limit',{metric:x.metric,limit:value?Number(value)*factor:null,confirm:true}))});
   const state={unset:['Fără prag','neutral'],ok:['În limită','good'],near:['Aproape de prag','pending'],over:['Peste prag','failed']}[x.state];
   return [x.label,usageText(x.amount,x.unit),x.limit?usageText(x.limit,x.unit):'—',pill(...state),x.fallback,edit];
  }),'Consumul platformei'));
  const when=x=>x?new Date(x*1000).toLocaleString('ro-RO',{timeZone:'Europe/Bucharest',dateStyle:'short',timeStyle:'short'}):'niciodată';
  const jobs=panel(root,'Rulări programate','O dată pe zi, numai surse publice. Nu se trimit date despre cabinete sau clienți.');
  const outcomes={never:['Nu a rulat','neutral'],running:['În curs','pending'],ok:['Reușit','good'],partial:['Parțial','pending'],failed:['Nereușit','failed']};
  jobs.append(table(['Rulare','Rezultat','Ultima încercare','Ultima reușită','Detalii','Acțiune'],d.jobs.map(j=>[{news:'Noutăți fiscale',forms:'Versiuni formulare ANAF'}[j.name],pill(...outcomes[j.outcome]),when(j.started_at),when(j.success_at),j.detail||'—',button(j.enabled?'Oprește':'Pornește',()=>void act(()=>post('/platform/jobs',{name:j.name,enabled:!j.enabled,confirm:true})))]),'Rulări programate'));
  if(d.changed.length)jobs.append(make('h3','Fișiere ANAF modificate'),make('p','Compară fișierul nou cu regulile din Harvest înainte de confirmare. Confirmarea repornește XML-ul candidat pentru formular.'),table(['Formular','Fișier','Observat','Acțiune'],d.changed.map(x=>{const a=make('a',x.label);a.href=x.url;a.target='_blank';a.rel='noopener noreferrer';return [x.code,a,x.changed_at,button('Am revizuit',()=>{if(window.confirm('Confirmi că ai comparat '+x.label+' cu regulile actuale?'))void act(()=>post('/platform/form-reviewed',{url:x.url,observed:x.observed,confirm:true}))})]}),'Fișiere modificate'));
  rulesPanel(panel(root,'Reguli fiscale','O versiune se retrage, nu se modifică. Cabinetele primesc lista firmelor și perioadelor afectate.'),d.rules,{act,post,table,button});
  const errors=panel(root,'Erori recente','Codul apare și pe ecranul utilizatorului. Nu păstrăm mesajul, datele sau persoana.');
  errors.append(d.errors.length?table(['Cod','Moment (UTC)','Operațiune','Tip'],d.errors.map(e=>[e.code,e.created_at,e.method+' '+e.route,e.kind]),'Erori recente'):make('p','Nicio eroare neașteptată înregistrată.'));
 }
 async function load(){const [d,j]=await Promise.all([api('/platform'),api('/platform/jobs')]);if(live())paint({...d,...j})}
 root.replaceChildren(make('p','Se încarcă…'));void load().catch(e=>{if(live()){const p=make('p',e.message,'error');p.setAttribute('role','alert');root.replaceChildren(p)}});
 return ()=>{alive=false;root.replaceChildren()};
}
export function mountAccessRequest(root,{api,post,notify}){
 let alive=true;const live=()=>alive&&root.isConnected;root.className='panel access-request';
 function paint(request){
  root.replaceChildren(make('h3','Activează conexiunile reale'));
  if(request?.state==='pending'){root.append(pill('Solicitare trimisă','pending'),make('p','Administratorul Harvest verifică cabinetul. După aprobare, reîncarcă pagina și continuă aici cu ANAF și SAGA.'));return}
  if(request?.state==='declined')root.append(make('p','Accesul real este oprit pentru acest cabinet. Poți trimite o solicitare nouă.'));
  root.append(make('p','Contul nou pornește în modul de probă, fără ANAF, SAGA sau documente fiscale reale. Cere accesul real când ești gata să lucrezi cu firmele tale.'));
  const go=button('Solicită acces real',async()=>{go.disabled=true;try{const r=await post('/access-request',{confirm:true});if(live()){paint(r.request);notify('Solicitarea a fost trimisă.')}}catch(e){if(live()){go.disabled=false;notify(e.message)}}},'btn');root.append(go);
 }
 void api('/access-request').then(r=>{if(!live())return;if(r.pilot)paint(r.request);else root.replaceChildren(make('p','Accesul real a fost aprobat. Reîncarcă pagina pentru a continua.'))}).catch(e=>{if(live())root.replaceChildren(make('p',e.message,'error'))});
 return ()=>{alive=false;root.replaceChildren()};
}
