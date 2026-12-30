import {financeFlow,financeScope,financeEmpty,financeFold} from './finance-flow-ui.js';
import './finance-review-work.css';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const currency=['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN'];
const stateLabels={pending:'În lucru',reviewed:'Verificată',cancelled:'Anulată'};
const amount=(n,c)=>typeof n==='number'?(n<0?'−':'')+Math.floor(Math.abs(n)/100)+','+String(Math.abs(n)%100).padStart(2,'0')+' '+c:'—';
const opt=(k,v,s)=>'<option value="'+esc(k)+'"'+(String(s)===String(k)?' selected':'')+'>'+esc(v)+'</option>';
const field=(name,label,attrs='')=>'<label class="field">'+esc(label)+'<input name="'+esc(name)+'" '+attrs+'></label>';
const btn=(action,label)=>'<button class="btn secondary small" type="button" data-finance="'+esc(action)+'">'+esc(label)+'</button>';
const panel=(title,desc,body)=>'<section class="panel"><header class="panelhead"><div><h2>'+esc(title)+'</h2><p class="muted">'+esc(desc)+'</p></div></header><div class="section">'+body+'</div></section>';
const confirm=label=>'<label class="flex mini"><input name="confirm" type="checkbox" required> '+esc(label)+'</label>';
const error='<p class="error" role="alert" data-finance-error></p>';
const csvCell=v=>{let s=String(v??'');if(typeof v!=='number'&&(/^[\s\uFEFF]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s)))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
export function financeReviewCSV(row){
 const s=row.snapshot,head=[['Fișă privată de comparație; fără efect contabil',row.kind,row.reference,row.currency,stateLabels[row.state]]];
 const rows=row.kind==='fx'?[['Sumă valută (unități minore)',s.foreign_minor],['Valoare RON declarată (bani)',s.carrying_ron_minor],['Curs (miimi de milion)',s.rate_scaled,s.rate_date,s.source],['Valoare RON calculată (bani)',s.converted_ron_minor],['Diferență calculat − declarat (bani)',s.difference_ron_minor]]:[['Partener',s.party,s.partner_key,s.direction,s.basis,s.captured_on],['Selecție (unități minore)',s.selected_minor],['Confirmare externă declarată (unități minore)',s.confirmed_minor,s.confirmed_on],['Diferență declarat − selecție',s.difference_minor],['Document','Număr','Data','Scadență','Bază factură','Rest (unități minore)','Revizie'],...s.documents.map(d=>[d.id,d.number,d.date,d.due,d.invoice_basis,d.remaining_minor,d.revision])];
 return '\uFEFF'+[...head,...rows].map(r=>r.map(csvCell).join(';')).join('\r\n');
}
function download(row){const u=URL.createObjectURL(new Blob([financeReviewCSV(row)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='Harvest-comparatie-privata.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function rowDetail(row){
 const s=row.snapshot;
 if(row.kind==='fx')return '<div class="finance-metrics"><div><b>'+esc(amount(s.foreign_minor,row.currency))+'</b><span>Sumă valută declarată</span></div><div><b>'+esc(amount(s.carrying_ron_minor,'RON'))+'</b><span>Valoare RON declarată</span></div><div><b>'+esc(amount(s.converted_ron_minor,'RON'))+'</b><span>Valoare RON comparată</span></div><div><b>'+esc(amount(s.difference_ron_minor,'RON'))+'</b><span>Diferență calculat − declarat</span></div></div><p class="mini">Curs declarat '+esc(s.rate_text)+' · '+esc(s.rate_date)+' · '+esc(s.source)+'</p>';
 return '<p class="mini">'+esc(s.party)+' · ID '+esc(s.partner_key)+' · '+(s.direction==='incoming'?'De încasat':'De plătit')+' · bază manuală exclusivă · instantaneu '+esc(s.captured_on)+'</p><div class="finance-metrics"><div><b>'+esc(amount(s.selected_minor,row.currency))+'</b><span>Rest selectat (nu sold integral)</span></div><div><b>'+esc(amount(s.confirmed_minor,row.currency))+'</b><span>Confirmare externă declarată</span></div><div><b>'+esc(amount(s.difference_minor,row.currency))+'</b><span>Diferență confirmat − selectat</span></div></div><p class="mini">Data confirmării declarate: '+esc(s.confirmed_on)+(s.document_id?' · Original legat în firmă':'')+'</p><details><summary>Facturi selectate ('+s.documents.length+')</summary>'+s.documents.map(d=>'<div class="task-row"><div class="task-main"><h3>'+esc(d.number)+'</h3><p class="mini">'+esc(d.date)+' · '+esc(amount(d.remaining_minor,row.currency))+'</p></div></div>').join('')+'</details>';
}
function render(clients,st,kind){
 const fx=kind==='fx',stage=st.history||st.review?2:st.data?1:0,title=fx?'Comparații valutare interne':'Confirmări de sold · selecții private';
 const flow=financeFlow({steps:['Alege firma',fx?'Compară valorile':'Alege facturile','Verifică fișa'],stage,heading:stage===0?'Selectează firma':stage===2?'Revizuiește fișa păstrată':fx?'Introdu suma și cursul declarat':'Alege partenerul și facturile',copy:stage===0?'Fișele apar numai după selectarea firmei.':stage===2?'Schimbarea stării păstrează istoricul privat.':fx?'Compară valorile fără reevaluare contabilă.':'Selectează facturi eligibile și introdu confirmarea externă declarată.'});
 let html='<div class="intel-header"><span class="eyebrow">CABINET · VERIFICĂRI FINANCIARE</span><h2>'+title+'</h2><p>'+(fx?'Compară o valoare RON declarată cu echivalentul calculat la un curs introdus explicit. Nu reprezintă reevaluare contabilă.':'Compară o selecție explicită de facturi urmărite manual cu suma confirmată extern declarată. Nu reprezintă sold contabil integral.')+'</p></div>'+flow+panel('1 · Firmă','Fișele sunt private. Nu trimit mesaje, nu efectuează plăți sau regularizări.','<form id="finance-filter"><label class="field">Firmă<select name="client" required>'+opt('','Alege firma',st.client)+clients.map(c=>opt(c.id,c.name+' · '+c.cui,st.client)).join('')+'</select></label><button class="btn">Afișează fișele</button></form>');
 if(st.loading)return html+'<p class="section panel muted" role="status">Se încarcă…</p>';
 if(st.err)return html+'<p class="section panel error" role="alert">'+esc(st.err)+'</p>';
 if(!st.data)return html;
 const saved=panel('Fișe salvate','Istoric și stări exclusiv interne.',st.data.rows.map(row=>'<div class="task-row finance-row"><div class="task-main"><span class="pill">'+esc(stateLabels[row.state])+'</span><h3>'+esc(row.reference)+'</h3>'+(row.stale?'<p class="notice">Sursele s-au modificat. Instantaneul salvat rămâne neschimbat.</p>':'')+rowDetail(row)+'</div><div class="finance-actions">'+btn('history:'+row.id,'Istoric')+' '+btn('csv:'+row.id,'CSV')+(row.state!=='cancelled'?btn('review:'+row.id,'Schimbă starea'):'')+'</div></div>').join('')||'<p class="empty">Nicio fișă salvată.</p>');
 const pager='<div class="flex">'+(st.page>0?btn('prev','Pagina anterioară'):'')+(st.data.next!==null?btn('next','Pagina următoare'):'')+'</div>';
 if(!st.review&&!st.history){
 if(fx){
  html+=panel('Comparație nouă','Cursul este declarat manual, nu este furnizat sau presupus de Harvest. Calculele rotunjesc la ban, la jumătate în sensul depărtării de zero.','<form id="finance-create">'+field('reference','Referință internă','required maxlength="120"')+'<label class="field">Monedă străină<select name="currency" required>'+opt('','Alege moneda','')+currency.filter(x=>x!=='RON').map(x=>opt(x,x,'')).join('')+'</select></label><div class="finance-fields">'+field('foreign_amount','Sumă valută semnată','required inputmode="decimal" maxlength="14" placeholder="Ex. -125,00"')+field('carrying_ron','Valoare RON declarată semnată','required inputmode="decimal" maxlength="14"')+field('rate','Curs RON / unitate valută','required inputmode="decimal" maxlength="13" placeholder="Ex. 4,975000"')+field('rate_date','Data cursului','required type="date" value="'+esc(st.data.today)+'" max="'+esc(st.data.today)+'"')+'</div>'+field('source','Sursă curs declarat','required maxlength="160"')+confirm('Confirm comparația privată, fără reevaluare sau notă contabilă.')+error+'<button class="btn">Salvează comparația</button></form>');
 }else if(st.candidates?.over_limit){
  html+=panel('Confirmare nouă','Lista eligibilă depășește limita; nu prezentăm totaluri parțiale.','<p class="notice">Verifică evidența manuală înainte de crearea unei fișe.</p>');
 }else{
  const groups=st.candidates?.groups||[],g=groups[st.group];
  html+=panel('Confirmare nouă','Numai facturi deschise urmărite manual, eligibile și fără suprapunere bancară. Alege același partener, sens și monedă; nu se confirmă automat soldul integral.',groups.length?'<form id="finance-create">'+field('reference','Referință confirmare externă','required maxlength="120"')+'<label class="field">Partener / sens / monedă<select name="group" id="finance-group">'+groups.map((x,i)=>opt(i,x.party+' · ID '+x.key+' · '+(x.direction==='incoming'?'De încasat':'De plătit')+' · '+x.currency,st.group)).join('')+'</select></label><p class="mini">Selectează 1–25 facturi explicit (nu sold integral).</p><div id="finance-documents" class="finance-documents">'+(g?.documents||[]).map(d=>'<label class="flex mini"><input type="checkbox" name="document_ids" value="'+esc(d.id)+'" data-remaining="'+d.remaining_minor+'"> '+esc(d.number)+' · '+esc(d.date)+' · '+esc(amount(d.remaining_minor,g.currency))+'</label>').join('')+'</div><p class="mini" id="finance-selected">Rest selectat: '+esc(amount(0,g?.currency||''))+'</p>'+field('confirmed_amount','Sumă confirmată extern declarată (semnată)','required inputmode="decimal" maxlength="14"')+field('confirmed_on','Data confirmării declarate','required type="date" value="'+esc(st.data.today)+'" max="'+esc(st.data.today)+'"')+'<label class="field">Original opțional<select name="document_id">'+opt('','Fără original','')+(st.candidates.documents||[]).map(x=>opt(x.id,x.name,'')).join('')+'</select></label>'+(st.candidates.documents_truncated?'<p class="mini">Sunt afișate ultimele 100 originale disponibile. Referința manuală rămâne explicită.</p>':'')+confirm('Confirm selecția și suma externă declarată; nu trimit confirmări și nu sting facturi.')+error+'<button class="btn">Salvează fișa</button></form>':'<p class="empty">Nu există facturi eligibile deschise urmărite manual în această firmă.</p>');
 }
 }
 html+=financeFold('3 · Fișe salvate · '+st.data.rows.length,saved+pager);
 if(st.review){const r=st.review;html+=panel('Stare · '+r.reference,'Verificarea confirmă doar fișa privată; anularea păstrează istoricul.','<form id="finance-review"><label class="field">Stare nouă<select name="state" required>'+Object.entries(stateLabels).filter(([k])=>k!==r.state&&!(r.stale&&k==='reviewed')).map(([k,v])=>opt(k,v,'')).join('')+'</select></label>'+field('reason','Motiv','required maxlength="180"')+confirm('Confirm schimbarea stării fără efect contabil.')+error+'<button class="btn">Salvează starea</button> '+btn('close','Renunță')+'</form>');}
 if(st.history)html+=panel('Istoric privat',st.history.row.reference,st.history.versions.map(v=>'<div class="task-row"><div class="task-main"><h3>'+esc('Versiunea '+v.version_no+' · '+stateLabels[v.state])+'</h3><p class="mini">'+esc(v.changed_at)+' · '+esc(v.reason||'Creare')+'</p></div></div>').join('')+' '+btn('close','Închide'));
 return html;
}
export function mountFinanceReview(root,{api,clients,notify,mode='fx'}){
 const kind=mode==='balance'?'balance':'fx';let disposed=false,epoch=0,st={client:'',page:0,data:null,candidates:null,group:0,loading:false,err:'',review:null,history:null};
 const live=()=>!disposed&&root.isConnected,draw=()=>{if(live()){root.classList.add('finance-review-work');root.innerHTML=render(clients,st,kind)}};
 async function load(client,page=0){
  const token=++epoch;st={...st,client,page,data:null,candidates:null,group:0,loading:!!client,err:'',review:null,history:null};draw();if(!client)return;
  try{const [data,candidates]=await Promise.all([api('/finance-review?'+new URLSearchParams({client,kind,page})),kind==='balance'?api('/finance-review/candidates?'+new URLSearchParams({client})):null]);if(live()&&token===epoch){st={...st,data,candidates,loading:false};draw()}}
  catch(e){if(live()&&token===epoch){st={...st,loading:false,err:e.message};draw()}}
 }
 const submit=async e=>{
  const f=e.target;if(!['finance-filter','finance-create','finance-review'].includes(f.id))return;e.preventDefault();const form=new FormData(f),data=Object.fromEntries(form);
  if(f.id==='finance-filter'){void load(data.client);return}
  const token=epoch,controls=[...f.elements].map(x=>[x,x.disabled]),err=f.querySelector('[data-finance-error]');err.textContent='';
  try{
   if(data.confirm!=='on')throw Error('Confirmă operațiunea.');
   let path='/finance-review',body={confirm:true};
   if(f.id==='finance-review'){path+='/'+st.review.id+'/review';Object.assign(body,{revision:st.review.revision,state:data.state,reason:data.reason});}
   else if(kind==='fx'){path+='/fx';Object.assign(body,{client:st.client,reference:data.reference,currency:data.currency,foreign_amount:data.foreign_amount,carrying_ron:data.carrying_ron,rate:data.rate,rate_date:data.rate_date,source:data.source});}
   else{path+='/balance';const ids=form.getAll('document_ids');if(ids.length<1||ids.length>25)throw Error('Selectează 1–25 facturi.');Object.assign(body,{client:st.client,reference:data.reference,document_ids:ids,confirmed_amount:data.confirmed_amount,confirmed_on:data.confirmed_on,document_id:data.document_id||null});}
   controls.forEach(([x])=>x.disabled=true);await api(path,{method:'POST',body:JSON.stringify(body)});
   if(live()&&token===epoch){notify?.('Fișa privată a fost salvată.');await load(st.client,st.page)}
  }catch(e){if(live()&&f.isConnected)err.textContent=e.message||'Operațiune nereușită.'}finally{if(f.isConnected)controls.forEach(([x,d])=>x.disabled=d)}
 };
 const click=async e=>{
  const b=e.target.closest('[data-finance]');if(!b||!root.contains(b)||b.disabled)return;
  const [act,id]=b.dataset.finance.split(':'),row=st.data?.rows.find(x=>x.id===id);
  if(act==='prev'||act==='next'){void load(st.client,st.page+(act==='prev'?-1:1));return}
  if(act==='close'){st.review=null;st.history=null;draw();return}
  if(!row)return;
  if(act==='csv'){download(row);return}
  if(act==='review'){st.review=row;st.history=null;draw();root.querySelector('#finance-review')?.scrollIntoView({block:'start'});return}
  if(act==='history'){const token=epoch;b.disabled=true;try{const h=await api('/finance-review/'+id+'/history');if(live()&&token===epoch){st.history=h;st.review=null;draw()}}catch(e){if(live())notify?.(e.message)}finally{if(b.isConnected)b.disabled=false}}
 };
 const change=e=>{
  if(e.target.id==='finance-group'){st.group=Number(e.target.value);const g=st.candidates.groups[st.group],box=root.querySelector('#finance-documents');box.innerHTML=g.documents.map(d=>'<label class="flex mini"><input type="checkbox" name="document_ids" value="'+esc(d.id)+'" data-remaining="'+d.remaining_minor+'"> '+esc(d.number)+' · '+esc(d.date)+' · '+esc(amount(d.remaining_minor,g.currency))+'</label>').join('');root.querySelector('#finance-create input[name="confirm"]').checked=false}
  if(e.target.id==='finance-group'||e.target.name==='document_ids'){const g=st.candidates.groups[st.group],sum=[...root.querySelectorAll('#finance-documents input:checked')].reduce((n,x)=>n+Number(x.dataset.remaining),0);root.querySelector('#finance-selected').textContent='Rest selectat: '+amount(sum,g.currency)}
 };
 root.addEventListener('submit',submit);root.addEventListener('click',click);root.addEventListener('change',change);void load(st.client);return ()=>{disposed=true;epoch++;root.classList.remove('finance-review-work');root.removeEventListener('submit',submit);root.removeEventListener('click',click);root.removeEventListener('change',change)};
}
export const mountFxReview=(root,opts)=>mountFinanceReview(root,{...opts,mode:'fx'});
export const mountBalanceConfirmation=(root,opts)=>mountFinanceReview(root,{...opts,mode:'balance'});
