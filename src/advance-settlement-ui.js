import {financeFlow,financeScope,financeEmpty,financeFold} from './finance-flow-ui.js';
import {privateCsvCell as cell} from './reviewed-invoice-csv.js';
// Private working advance register, without payment or payroll integration.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=(n,c)=>(n<0?'−':'')+Math.floor(Math.abs(n)/100)+','+String(Math.abs(n)%100).padStart(2,'0')+' '+c;
const kinds={expense:'Cheltuială justificată declarată',return:'Restituire declarată'};
const currencies=['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN'];
const option=(k,v,s)=>'<option value="'+esc(k)+'"'+(k===s?' selected':'')+'>'+esc(v)+'</option>';
const field=(key,label,attrs='')=>'<label class="field">'+esc(label)+'<input name="'+esc(key)+'" '+attrs+'></label>';
const btn=(act,label)=>'<button type="button" class="btn secondary small" data-advance="'+esc(act)+'">'+esc(label)+'</button>';
const confirm=label=>'<label class="mini flex"><input name="confirm" type="checkbox" required> '+esc(label)+'</label>';
const error='<p class="error" role="alert" data-advance-error></p>';
const panel=(title,note,body)=>'<section class="panel"><header class="panelhead"><div><h2>'+esc(title)+'</h2><p class="muted">'+esc(note)+'</p></div></header><div class="section">'+body+'</div></section>';

export function advanceSettlementCSV(d){
 const a=d.advance;
 return '\uFEFF'+[['Registru privat; fără efect contabil, dovadă de plată sau salarii',a.client_name,a.reference,a.holder,a.currency],['Avans (unități minore)',a.amount_minor,'Cheltuieli active',a.expense_minor,'Restituiri active',a.return_minor,'Rest de justificat',a.remaining_minor],['Tip','Referință','Dată','Sumă semnată (unități minore)','Stare','Corecție pentru'],...d.entries.map(e=>[kinds[e.kind],e.reference,e.date,e.amount_minor,e.reversal_of?'Corecție':e.reversed?'Corectată':'Activă',e.reversal_of??''])].map(r=>r.map(cell).join(';')).join('\r\n');
}
function download(d){const u=URL.createObjectURL(new Blob([advanceSettlementCSV(d)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download='Harvest-decont-intern.csv';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
function render(clients,st){
 const {filters:f,list:l,detail:d,loading,err,reversal}=st;
 const stage=d?2:l?1:0,flow=financeFlow({steps:['Firma','Alege sau adaugă avans','Justificări și istoric'],stage,heading:stage===0?'Deschide registrul firmei':stage===1?'Alege un avans existent sau adaugă unul nou':'Verifică restul de justificat',copy:stage===0?'Alege firma și starea dorită.':stage===1?'Deschide fișa ca să adaugi justificări ori restituiri declarate.':d.advance.remaining_minor>0?'Adaugă o dovadă sau o restituire fără a depăși restul.':'Avans acoperit în registru; consultă istoricul sau descarcă fișa.'});
 let html='<div class="intel-header"><span class="eyebrow">CABINET · AVANSURI ȘI DECONTURI</span><h2>Avansuri și justificări interne</h2><p>Urmărește sumele declarate și dovezile asociate avansurilor, fără a emite documente contabile sau a confirma plăți.</p></div>'+flow+panel('1 · Firmă și stare','Registru privat al cabinetului. Nu include salarii, CNP, IBAN, plăți, rambursări automate sau mișcări de casă/bancă.','<form id="advance-filter"><div class="work-toolbar"><label class="field">Firmă<select name="client" required>'+option('','Alege firma',f.client)+clients.map(c=>option(c.id,c.name+' · '+c.cui,f.client)).join('')+'</select></label><label class="field">Stare<select name="state">'+option('','Toate',f.state)+option('open','Rest de justificat',f.state)+option('covered','Acoperit în registru',f.state)+'</select></label></div><button class="btn">Afișează avansurile</button></form>');
 if(loading)return html+'<p class="panel section muted" role="status">Se încarcă avansurile…</p>';
 if(err)return html+'<p class="panel section error" role="alert">'+esc(err)+'</p>';
 if(!l)return html;
 const advances=panel('Avansuri declarate','Sumele sunt în moneda proprie fiecărui avans. Nu însumăm monede diferite.',l.advances.map(a=>'<div class="task-row"><div class="task-main"><span class="pill">'+(a.state==='covered'?'Acoperit în registru':'Rest de justificat')+'</span><h3>'+esc(a.reference)+' · '+esc(a.holder)+'</h3><p class="mini">'+esc(a.issued_on)+' · Avans '+esc(money(a.amount_minor,a.currency))+' · Rest '+esc(money(a.remaining_minor,a.currency))+'</p></div>'+btn('open:'+a.id,'Deschide')+'</div>').join('')||'<p class="empty">Niciun avans pentru selecție.</p>');
 const pagination='<div class="flex">'+(f.page>0?btn('prev','Pagina anterioară'):'')+(l.next!==null?btn('next','Pagina următoare'):'')+'</div>';
 html+=d?financeFold('Avansuri existente · '+l.advances.length,advances+pagination):advances+pagination;
 const newAdvance=panel('Avans nou','Înregistrează o sumă declarată, nu inițiază sau confirmă transferul acesteia. Titularul poate fi un cod intern sau o etichetă.','<form id="advance-create">'+field('holder','Titular / cod intern (fără date sensibile)','required maxlength="120" placeholder="Ex. Echipă teren / A-12"')+field('reference','Referință avans unică','required maxlength="100"')+field('issued_on','Data avansului','type="date" required value="'+esc(l.today)+'" max="'+esc(l.today)+'"')+'<div class="two">'+field('amount','Sumă declarată','required inputmode="decimal" maxlength="13" placeholder="Ex. 250,00"')+'<label class="field">Monedă<select name="currency" required>'+option('','Alege moneda','')+currencies.map(c=>option(c,c,'')).join('')+'</select></label></div>'+confirm('Confirm înregistrarea avansului în registrul privat.')+error+'<button class="btn">Salvează avansul</button></form>');
 html+=financeFold('Adaugă un avans nou',newAdvance,{open:!l.advances.length&&!d});
 if(!d)return html;
 const a=d.advance;
 const summary='<div class="monthly-stats"><div><b>'+esc(money(a.amount_minor,a.currency))+'</b><span>Avans declarat</span></div><div><b>'+esc(money(a.expense_minor,a.currency))+'</b><span>Cheltuieli active</span></div><div><b>'+esc(money(a.return_minor,a.currency))+'</b><span>Restituiri active</span></div><div><b>'+esc(money(a.remaining_minor,a.currency))+'</b><span>Rest de justificat</span></div></div>';
 html+=panel('Avans · '+a.reference,a.holder+' · '+a.issued_on,summary+(a.remaining_minor===0?'<p class="notice">Acoperit integral în registru. Această stare nu reprezintă dovada plății, a decontării oficiale sau a rambursării.</p>':'')+btn('csv','Descarcă fișa CSV'));
 if(a.remaining_minor>0)html+=panel('Adaugă justificare sau restituire','Sumele nu pot depăși restul avansului. Referința activă trebuie să fie unică în firmă.','<form id="advance-entry"><label class="field">Tip<select name="kind">'+option('expense',kinds.expense,'expense')+option('return',kinds.return,'expense')+'</select></label>'+field('reference','Referință dovadă / declarație','required maxlength="100"')+field('date','Data documentului / declarației','type="date" required value="'+esc(l.today)+'" min="'+esc(a.issued_on)+'" max="'+esc(l.today)+'"')+field('amount','Sumă ('+a.currency+')','inputmode="decimal" required maxlength="13"')+confirm('Confirm înregistrarea declarativă, fără efect contabil.')+error+'<button class="btn">Adaugă înregistrarea</button></form>');
 html+=panel('Istoric justificări și corecții','Înregistrările sunt păstrate; corectarea adaugă o operațiune inversă exactă, fără ștergere.',d.entries.map(e=>'<div class="task-row"><div class="task-main"><span class="pill">'+(e.reversal_of?'Corecție':e.reversed?'Corectată':'Activă')+'</span><h3>'+esc(kinds[e.kind])+' · '+esc(money(e.amount_minor,a.currency))+'</h3><p class="mini">'+esc(e.reference)+' · '+esc(e.date)+'</p>'+(e.reason?'<p class="mini">'+esc(e.reason)+'</p>':'')+'</div>'+(!e.reversal_of&&!e.reversed?btn('reverse:'+e.id,'Corectează'):'')+'</div>').join('')||'<p class="empty">Nicio justificare introdusă.</p>');
 if(reversal)html+=panel('Corectare · '+reversal.reference,'Se adaugă în istoric inversul exact, iar restul de justificat se recalculează.','<form id="advance-reverse">'+field('reason','Motivul corecției','required maxlength="180"')+confirm('Confirm corecția internă. Nu reprezintă o restituire de bani.')+error+'<button class="btn">Salvează corecția</button> '+btn('close-reverse','Renunță')+'</form>');
 return html;
}
export function mountAdvanceSettlement(root,{api,post,clients,notify}){
 let disposed=false,epoch=0,st={filters:{client:'',state:'',page:0},list:null,detail:null,reversal:null,loading:false,err:''};
 const live=()=>!disposed&&root.isConnected,draw=()=>{if(live())root.innerHTML=render(clients,st)};
 async function load(filters,open=null){
  const token=++epoch;st={...st,filters,list:null,detail:null,reversal:null,loading:!!filters.client,err:''};draw();if(!filters.client)return;
  try{const [list,detail]=await Promise.all([api('/advance-settlement?'+new URLSearchParams(filters)),open?api('/advance-settlement/'+open):null]);if(live()&&token===epoch){st={...st,list,detail,loading:false};draw()}}
  catch(e){if(live()&&token===epoch){st={...st,err:e.message,loading:false};draw()}}
 }
 const submit=async e=>{
  const f=e.target;if(!['advance-filter','advance-create','advance-entry','advance-reverse'].includes(f.id))return;e.preventDefault();const d=Object.fromEntries(new FormData(f));
  if(f.id==='advance-filter'){void load({client:d.client,state:d.state,page:0});return}
  const token=epoch,controls=[...f.elements].map(x=>[x,x.disabled]),err=f.querySelector('[data-advance-error]');err.textContent='';
  let path='/advance-settlement',body={confirm:true};
  try{
   if(d.confirm!=='on')throw Error('Confirmă operațiunea.');
   if(f.id==='advance-create')Object.assign(body,{client:st.filters.client,holder:d.holder,reference:d.reference,issued_on:d.issued_on,amount:d.amount,currency:d.currency});
   else{
    const a=st.detail?.advance;if(!a)return;path+='/'+a.id;body.revision=a.revision;
    if(f.id==='advance-entry'){path+='/entries';Object.assign(body,{kind:d.kind,reference:d.reference,date:d.date,amount:d.amount})}
    else{path+='/reverse';Object.assign(body,{entry_id:st.reversal.id,reason:d.reason})}
   }
   controls.forEach(([x])=>x.disabled=true);const r=await api(path,{method:'POST',body:JSON.stringify(body)});
   if(live()&&token===epoch){notify?.('Registrul privat a fost actualizat.');await load(st.filters,r.advance.id)}
  }catch(e){if(live()&&f.isConnected)err.textContent=e.message||'Operațiune nereușită.'}finally{if(f.isConnected)controls.forEach(([x,disabled])=>x.disabled=disabled)}
 };
 const click=async e=>{
  const b=e.target.closest('[data-advance]');if(!b||!root.contains(b)||b.disabled)return;const [act,id]=b.dataset.advance.split(':');
  if(act==='next'||act==='prev'){void load({...st.filters,page:st.filters.page+(act==='next'?1:-1)});return}
  if(act==='csv'&&st.detail){download(st.detail);return}
  if(act==='reverse'){st.reversal=st.detail.entries.find(x=>x.id===id);draw();root.querySelector('#advance-reverse')?.scrollIntoView({block:'start'});return}
  if(act==='close-reverse'){st.reversal=null;draw();return}
  if(act==='open'){const token=++epoch;b.disabled=true;try{const r=await api('/advance-settlement/'+id);if(live()&&token===epoch){st.detail=r;st.reversal=null;draw();root.querySelector('#advance-entry')?.scrollIntoView({block:'start'})}}catch(e){if(live())notify?.(e.message)}finally{if(b.isConnected)b.disabled=false}}
 };
 root.addEventListener('submit',submit);root.addEventListener('click',click);void load(st.filters);return ()=>{disposed=true;epoch++;root.removeEventListener('submit',submit);root.removeEventListener('click',click)};
}
