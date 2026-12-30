import {validDueDate} from './workflow.js';
const kinds={receipt:'Bonuri',invoice:'Facturi',z:'Rapoarte Z'};
const relevant=d=>Object.hasOwn(kinds,d?.kind);
const currency=v=>typeof v==='string'&&/^[A-Z]{3}$/.test(v)?v:null;
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function documentMinor(v){
 if(typeof v==='number'){if(!Number.isFinite(v))return null;v=String(v);}
 if(typeof v!=='string')return null;
 const m=/^(-?)(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(v);
 if(!m||m[0]!==v)return null;
 const n=Number(m[2])*100+Number((m[3]||'').padEnd(2,'0'));
 return n===0?0:m[1]?-n:n;
}
export function documentAmount(d){const data=d?.data;if(d?.data_issue||!data||typeof data!=='object'||Array.isArray(data))return {minor:null,currency:null};return {minor:documentMinor(data.total),currency:currency(data.currency)};}
export function evidenceAmount(minor,code){if(minor===null||!Number.isSafeInteger(minor)||!code)return '—';return (minor<0?'−':'')+new Intl.NumberFormat('ro-RO').format(Math.floor(Math.abs(minor)/100))+','+String(Math.abs(minor)%100).padStart(2,'0')+' '+code;}
export function documentAmountLabel(d){const {minor,currency:code}=documentAmount(d);return minor===null?'Total lipsă / nevalid':code===null?'Monedă lipsă / nevalidă':evidenceAmount(minor,code);}
export function approvedDocumentEvidence(docs,{loadedCount=docs.length,sourceLimit=300}={}){
 const groups=Object.fromEntries(Object.keys(kinds).map(k=>[k,{count:0,known:0,missingTotal:0,missingCurrency:0,missingDate:0,totals:{}}]));
 const incomplete=[],ready=[];
 for(const d of docs){if(!relevant(d)||!['approved','exported'].includes(d.status))continue;
  const g=groups[d.kind];g.count++;const {minor,currency:code}=documentAmount(d),date=validDueDate(d.data?.date)&&!d.data_issue?d.data.date:null;
  const reasons=[];if(minor===null){g.missingTotal++;reasons.push('Total lipsă / nevalid');}if(code===null){g.missingCurrency++;reasons.push('Monedă lipsă / nevalidă');}if(date===null){g.missingDate++;reasons.push('Data actului lipsește / este nevalidă');}
  if(minor!==null&&code!==null){g.known++;g.totals[code]=(Object.hasOwn(g.totals,code)?g.totals[code]:0)+minor;}
  if(reasons.length)incomplete.push({id:d.id,name:d.name,client_name:d.client_name,kind:d.kind,status:d.status,reasons});
  else if(d.status==='approved'&&code==='RON'&&minor>0&&minor<=9999999999)ready.push({id:d.id,name:d.name,client_name:d.client_name,kind:d.kind,minor,date});
 }
 return {groups,incomplete,ready,possibleTruncation:loadedCount>=sourceLimit,sourceLimit};
}
export function prepareDocumentJournal(d,client){
 const {minor,currency:code}=documentAmount(d);
 if(!relevant(d)||d.status!=='approved'||d.client_id!==client||!validDueDate(d.data?.date)||code!=='RON'||minor===null||minor<=0||minor>9999999999)throw Error('Documentul nu mai permite pregătirea unei ciorne RON. Verifică totalul, moneda și data originalului.');
 const amount=Math.floor(minor/100)+'.'+String(minor%100).padStart(2,'0');
 const title=String(d.data.number||d.name||kinds[d.kind]).replace(/[\u0000-\u001f\u007f]/g,' ').slice(0,110);
 return {entry_date:d.data.date,description:'Document '+title+' · '+d.id,lines:[{side:'debit',amount},{side:'credit',amount}]};
}
export function renderApprovedDocumentEvidence(docs,options={}){
 const s=approvedDocumentEvidence(docs,options),count=Object.values(s.groups).reduce((n,g)=>n+g.count,0);
 const cards=Object.entries(s.groups).map(([k,g])=>'<article class="approved-evidence-card"><h3>'+kinds[k]+'</h3><strong>'+g.count+'</strong><p>'+g.known+' cu total și monedă utilizabile / '+g.count+'</p>'+Object.entries(g.totals).sort().map(([c,n])=>'<b class="approved-evidence-total">'+esc(evidenceAmount(n,c))+'</b>').join('')+(!Object.keys(g.totals).length?'<b class="approved-evidence-total">Nicio sumă confirmată disponibilă</b>':'')+(g.count?'<small>Fără total: '+g.missingTotal+' · fără monedă: '+g.missingCurrency+' · fără dată: '+g.missingDate+'</small>':'')+'</article>').join('');
 const missing=s.incomplete.map(d=>'<div class="task-row"><div class="task-main"><b>'+esc(d.name)+'</b><p class="mini">'+esc(d.client_name||'')+' · '+kinds[d.kind]+' · '+esc(d.reasons.join(' · '))+'</p></div><button class="btn secondary small" data-act="review:'+esc(d.id)+'">'+(d.status==='exported'?'Consultă originalul':'Completează / verifică')+'</button></div>');
 const ready=s.ready.map(d=>'<div class="task-row"><div class="task-main"><b>'+esc(d.name)+'</b><p class="mini">'+esc(d.client_name||'')+' · '+esc(d.date)+' · '+esc(evidenceAmount(d.minor,'RON'))+'</p></div><button class="btn secondary small" data-act="document-journal:'+esc(d.id)+'">Pregătește ciornă</button></div>');
 const list=(rows,label)=>rows.slice(0,6).join('')+(rows.length>6?'<details class="module-optional"><summary>'+label+' ('+(rows.length-6)+')</summary>'+rows.slice(6).join('')+'</details>':'');
 return '<section class="approved-evidence" aria-label="Situație documente aprobate"><header><span class="eyebrow">DOVEZI DUPĂ APROBARE</span><h2>Ce știm din documentele aprobate</h2><p>'+count+' acte aprobate / exportate dintre documentele afișate, în filtrele curente. Sumele sunt valorile înscrise, nu venituri, cheltuieli sau solduri contabile. Luna filtrată este luna primirii.</p></header>'+(s.possibleTruncation?'<p class="notice warn">Lista poate fi incompletă (ultimele '+s.sourceLimit+' documente încărcate în această vedere). Subtotalurile includ doar documentele afișate; nu reprezintă totalul perioadei.</p>':'')+'<div class="approved-evidence-grid">'+cards+'</div>'+(missing.length?'<p class="notice warn"><b>'+missing.length+' documente cu date incomplete.</b> Aprobarea nu completează automat câmpurile lipsă; acestea nu sunt considerate zero. Verifică valorile din original și aprobă din nou.</p><div class="task-list">'+list(missing,'Alte documente incomplete')+'</div>':'')+(ready.length?'<details class="module-optional"><summary>Pregătire contabilă internă · '+ready.length+' documente RON</summary><p>Deschide sau consultă ciorna legată de act. Data și totalul rămân cele confirmate; alegi manual conturile și defalcarea. O singură ciornă activă per act. Nu este postată; dacă actul se modifică, arhivează ciorna și pregătește una nouă.</p><div class="task-list">'+list(ready,'Alte documente eligibile')+'</div></details>':'')+'</section>';
}
