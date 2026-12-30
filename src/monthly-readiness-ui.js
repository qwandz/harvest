import {READINESS_STATUS,readinessRows,fiscalAnswer} from './monthly-readiness.js';
import {csvCell} from './reviewed-invoice-csv.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const nr=x=>Number.isSafeInteger(x)&&x>=0?String(x):'—';
const labels={all:'Toate firmele',...READINESS_STATUS};
const fold=v=>String(v??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
export function filterReadiness(rows,status='all',query=''){
 const q=fold(query.trim());return rows.filter(r=>(status==='all'||r.priority===status)&&(!q||fold(r.name).includes(q)||fold(r.cui).includes(q)));
}
const columns=[
 ['Firmă',r=>r.name],['CUI',r=>r.cui],['Prioritate internă',r=>READINESS_STATUS[r.priority]],['Confirmare client',r=>r.packet_status==='submitted'?'Confirmat':'Neconfirmat'],
 ['Documente',r=>r.docs_total],['Verificate',r=>r.verified],['De verificat',r=>r.review],['Corecturi',r=>r.corrections],['Date indisponibile',r=>r.invalid],
 ['Sarcini active',r=>r.task_open],['Sarcini finalizate',r=>r.task_done],['Sarcini întârziate',r=>r.task_overdue],['Solicitări deschise',r=>r.task_waiting],
 ['Situația declarațiilor',r=>fiscalAnswer(r)[1]],['Fișe declarații',r=>r.decl_total],['Declarații de urmărit',r=>r.decl_open],['Recipise așteptate',r=>r.decl_awaiting],['Corecturi declarații',r=>r.decl_rejected],['Dovezi indisponibile',r=>r.decl_evidence_issue],['Termene declarații depășite',r=>r.decl_overdue],['Următorul termen salvat',r=>r.next_date||'']
];
export function readinessCSV(rows,period){
 return '\ufeff'+[['Luna de lucru',...columns.map(c=>c[0])],...rows.map(r=>[period,...columns.map(c=>c[1](r))])].map(row=>row.map(csvCell).join(';')).join('\r\n')+'\r\n';
}
export function readinessIssues(r){
 const list=[];
 for(const [key,label] of Object.entries({corrections:'acte de corectat',invalid:'acte cu date indisponibile',review:'acte de verificat',task_overdue:'sarcini restante',task_waiting:'solicitări deschise',task_submitted:'răspunsuri de verificat',decl_rejected:'declarații respinse',decl_evidence_issue:'dovezi indisponibile',decl_overdue:'declarații restante',decl_awaiting:'recipise așteptate'}))
  if(r[key])list.push(r[key]+' '+label);
 if(r.packet_status!=='submitted')list.push('Lipsește confirmarea clientului');
 if(!r.tasks_total)list.push('Fără sarcini planificate');
 else if(r.task_open)list.push(r.task_open+' sarcini deschise');
 if(!r.decl_total)list.push(fiscalAnswer(r)[1]+' · verifică obligațiile');
 else if(r.decl_open)list.push(r.decl_open+' declarații deschise');
 return list;
}
export async function allReadiness(api,period,client,live){
 let after='',day;
 const all=[],seen=new Set();
 do{
  const d=await api('/monthly-readiness?'+new URLSearchParams({period,after,...(client?{client}:{})}));
  if(!live())return null;
  if(d.period!==period||d.over_limit||(day&&day!==d.today)||d.next===after)throw Error('Selecția s-a schimbat. Reîncarcă situația.');
  day=d.today;
  for(const r of d.rows){
   if(seen.has(r.id))throw Error('Listă neuniformă. Reîncarcă situația.');
   seen.add(r.id);all.push(r);
  }
  after=d.next;
 }while(after);
 return {today:day,period,rows:readinessRows(all)};
}
export function readinessHTML(data,{page=0,clients=[],period='',client='',status='all',query='',busy=false,error=''}={}){
 const all=data?.rows||[],rows=filterReadiness(all,status,query);
 const sum=key=>all.reduce((s,r)=>s+(Number.isSafeInteger(r[key])?r[key]:0),0);
 const metrics=(label,value,tone='')=>'<div class="wf-review-metric '+tone+'"><b>'+nr(value)+'</b><span>'+esc(label)+'</span></div>';
 const heading='<header class="wf-review-heading"><div><span class="eyebrow">CABINET · PRIORITĂȚI</span><h1>Prioritățile lunii</h1><p>Dosare, documente, sarcini și declarații care cer atenție.</p></div></header>';
 const form='<form id="readiness-filter" class="wf-review-toolbar"><div class="field"><label for="readiness-period">Luna de lucru</label><input id="readiness-period" name="period" type="month" min="2000-01" max="2099-12" required value="'+esc(period)+'"></div><div class="field"><label for="readiness-client">Firmă</label><select id="readiness-client" name="client"><option value="">Toate firmele</option>'+clients.map(c=>'<option value="'+esc(c.id)+'" '+(client===c.id?'selected':'')+'>'+esc(c.name+' · '+(c.cui||''))+'</option>').join('')+'</select></div><button type="submit" class="btn secondary" '+(busy?'disabled':'')+'>Actualizează</button><p role="status" class="error wf-review-error">'+esc(error)+'</p></form>';
 const shell=x=>'<section class="wf-review" aria-label="Prioritățile lunii">'+heading+form+x+'</section>';
 if(!data)return shell('<div class="wf-review-empty" role="status">'+(busy?'Se încarcă situația…':'Alege luna și actualizează situația.')+'</div>');
 if(data.over_limit)return shell('<div class="notice warn" role="status">Portofoliul depășește '+esc(data.limit)+' firme. Selectează o firmă pentru a vedea date complete. Niciun total parțial nu este afișat.</div>');
 const action=(r,act,label,primary=false)=>'<button type="button" data-ready-open="'+act+'" data-ready-client="'+esc(r.id)+'" class="btn '+(primary?'':'secondary ')+'small">'+label+'</button>';
 const card=r=>{
  const urgent=['correction','overdue','review'].includes(r.priority);
  const primary=r.priority==='correction'?(r.corrections||r.invalid?'archive':'declaration-work'):r.priority==='overdue'?(r.decl_overdue?'declaration-work':'work'):r.priority==='review'?(r.review?'archive':r.decl_awaiting?'declaration-work':'work'):r.priority==='work'&&r.decl_open&&!r.task_open?'declaration-work':'work';
  const routes=[['work','Dosar lunar'],['archive','Documente'],['declaration-work','Declarații'],['hub','Spațiu client']];
  const chosen=routes.find(([act])=>act===primary),ordered=[chosen,...routes.filter(a=>a!==chosen)];
  const issues=readinessIssues(r);
  const reason=r.next_date?'Primul termen salvat deschis: '+r.next_date:'Fără termen deschis salvat';
  const group=(title,value,details)=>'<div><strong>'+esc(title)+' <span>'+esc(value)+'</span></strong><p>'+esc(details)+'</p></div>';
  return '<article class="wf-review-card wf-review-firm"><div class="wf-review-card-head"><div><h3>'+esc(r.name)+'</h3><p class="mini">CUI '+esc(r.cui)+' · Dosar client '+(r.packet_status==='submitted'?'confirmat':'neconfirmat')+(r.decl_total?' · '+esc(fiscalAnswer(r)[1]):'')+'</p></div><span class="pill '+(urgent?'amber':r.priority==='reviewed'?'green':'')+'">'+esc(READINESS_STATUS[r.priority])+'</span></div><p class="wf-review-date'+(r.task_overdue||r.decl_overdue?' wf-review-alert':'')+'">'+esc(reason)+'</p>'+(issues.length?'<div class="wf-review-tags">'+issues.map(x=>'<span class="pill amber">'+esc(x)+'</span>').join('')+'</div>':'')+(r.decl_total&&r.decl_total===r.decl_not_required?'<p>Verificat · toate fișele existente sunt confirmate ca neaplicabile.</p>':'')+'<details class="work-flow-details"><summary>Vezi situația documentelor, sarcinilor și declarațiilor</summary><div class="wf-review-card-groups">'+group('Documente',nr(r.docs_total),nr(r.verified)+' verificate · '+nr(r.review)+' de verificat · '+nr(r.corrections)+' corecturi · '+nr(r.invalid)+' date indisponibile')+group('Sarcini',nr(r.task_done)+' / '+nr(r.tasks_total),nr(r.task_open)+' deschise · '+nr(r.task_waiting)+' solicitări în așteptare · '+nr(r.task_overdue)+' termene depășite')+group('Declarații',nr(r.decl_total)+' fișe',nr(r.decl_open)+' de urmărit · '+nr(r.decl_awaiting)+' recipise așteptate · '+nr(r.decl_rejected)+' corecturi · '+nr(r.decl_evidence_issue)+' dovezi indisponibile · '+nr(r.decl_overdue)+' termene depășite')+'</div></details><div class="wf-review-actions">'+action(r,chosen[0],chosen[1],true)+'<details class="work-flow-details"><summary>Alte acțiuni</summary>'+ordered.slice(1).map(([act,label])=>action(r,act,label)).join('')+'</details></div></article>';
 };
 const context='<div class="wf-review-context"><span>Luna '+esc(data.period)+' · Situație la '+esc(data.today)+'</span><span>'+nr(all.length)+' firme în selecție</span></div>';
 const stats='<div class="wf-review-metrics">'+metrics('Firme în selecție',all.length)+metrics('Confirmări client',all.filter(r=>r.packet_status==='submitted').length)+metrics('Termene depășite (sarcini + declarații)',sum('task_overdue')+sum('decl_overdue'),'wf-review-urgent')+metrics('Corecturi (documente + declarații)',sum('corrections')+sum('decl_rejected'),'wf-review-urgent')+'</div>';
 const pages=Math.max(1,Math.ceil(rows.length/25)),current=Math.min(page,pages-1);
 const pager=pages===1?'':'<nav class="flex" aria-label="Pagini firme"><button class="btn secondary small" data-firm-page="'+(current-1)+'" '+(current?'':'disabled')+'>Înapoi</button><span>Pagina '+(current+1)+' din '+pages+'</span><button class="btn secondary small" data-firm-page="'+(current+1)+'" '+(current+1===pages?'disabled':'')+'>Înainte</button></nav>';
 const list='<section class="wf-review-list"><header class="wf-review-list-head"><div><h2>Firme de urmărit</h2><p class="mini">În ordinea priorității interne salvate.</p></div><button type="button" id="readiness-export" class="btn secondary small" '+(!rows.length?'disabled':'')+'>Descarcă selecția CSV</button></header><div class="wf-review-toolbar wf-review-local"><div class="field"><label for="readiness-status">Prioritate</label><select id="readiness-status">'+Object.entries(labels).map(([k,v])=>'<option value="'+k+'" '+(status===k?'selected':'')+'>'+esc(v)+'</option>').join('')+'</select></div><div class="field"><label for="readiness-query">Caută firmă / CUI</label><input id="readiness-query" type="search" value="'+esc(query)+'" maxlength="100"></div><span class="mini" role="status">'+rows.length+' / '+all.length+' firme</span></div><div class="wf-review-cards">'+pager+(rows.slice(current*25,current*25+25).map(card).join('')||'<div class="wf-review-empty">Nicio firmă în această selecție.</div>')+'</div></section>';
 const first=rows[0],cue=first&&['correction','overdue','review','work'].includes(first.priority)?'<div class="work-flow-next"><b>Începe cu '+esc(first.name)+'</b><p>'+esc(READINESS_STATUS[first.priority])+' · deschide acțiunea principală din fișa firmei.</p></div>':'';return shell(context+stats+cue+'<p class="wf-review-note">Priorități de lucru, nu certificare de conformitate. Lipsa fișelor nu dovedește că nu există obligații. O confirmare a clientului nu echivalează cu verificarea tuturor actelor sau depunerea fiscală.</p>'+list);
}
export function mountMonthlyReadiness(el,{api,clients,period,initialClient='',onOpen,notify}){
 let state={clients,period,client:clients.some(c=>c.id===initialClient)?initialClient:'',status:'all',query:'',busy:false,error:''},data=null,disposed=false,epoch=0;
 const render=()=>{if(!disposed&&el.isConnected)el.innerHTML=readinessHTML(data,state)};
 async function refresh(next){const i=++epoch;state={...state,...next,page:0,busy:true,error:''};data=null;render();try{const d=await allReadiness(api,state.period,state.client,()=>i===epoch&&!disposed);if(i===epoch&&!disposed){data=d;state.busy=false;render()}}catch(e){if(i===epoch&&!disposed){state.busy=false;state.error=e.message;render()}}}
 const submit=e=>{if(e.target.id!=='readiness-filter')return;e.preventDefault();const v=Object.fromEntries(new FormData(e.target));void refresh({...v,status:'all',query:''})};
 const change=e=>{if(e.target.id==='readiness-status'){state.page=0;state.status=e.target.value;render()}if(e.target.id==='readiness-query'){state.page=0;state.query=e.target.value;render();el.querySelector('#readiness-query')?.focus()}};
 const click=e=>{const b=e.target.closest('button');if(!b||disposed)return;if(b.dataset.firmPage){state.page=Number(b.dataset.firmPage);render();el.querySelector('.wf-review-list')?.scrollIntoView({block:'start'});return}if(b.id==='readiness-export'&&data){const url=URL.createObjectURL(new Blob([readinessCSV(filterReadiness(data.rows,state.status,state.query),data.period)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='harvest-prioritati-'+data.period+'.csv';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000)}if(b.dataset.readyOpen&&data?.rows.some(r=>r.id===b.dataset.readyClient)){Promise.resolve(onOpen(b.dataset.readyOpen,b.dataset.readyClient,data.period)).catch(e=>notify(e.message))}};
 el.addEventListener('submit',submit);el.addEventListener('change',change);el.addEventListener('click',click);void refresh({});
 return ()=>{disposed=true;epoch++;el.removeEventListener('submit',submit);el.removeEventListener('change',change);el.removeEventListener('click',click)};
}
