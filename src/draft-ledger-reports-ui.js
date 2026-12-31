import {financeFlow,financeScope,financeEmpty,financeFold} from './finance-flow-ui.js';
import {privateCsvCell as csvCell} from './reviewed-invoice-csv.js';
// Read-only, current draft reports. No posting, no balance carry-forward.
import {accountingDay} from './workflow.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const money=n=>Number.isSafeInteger(n)?(n<0?'−':'')+Math.floor(Math.abs(n)/100).toLocaleString('ro-RO')+','+String(Math.abs(n)%100).padStart(2,'0')+' RON':'—';
const action=(act,label,disabled=false)=>'<button type="button" class="btn secondary small" data-draft-ledger="'+esc(act)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const panel=(title,sub,html,id='')=>'<section class="panel"'+(id?' id="'+esc(id)+'"':'')+'><header class="panelhead"><div><h2>'+esc(title)+'</h2><p class="muted">'+esc(sub)+'</p></div></header>'+html+'</section>';
const select=(name,label,choices,value)=>'<div class="field"><label for="draft-ledger-'+esc(name)+'">'+esc(label)+'</label><select id="draft-ledger-'+esc(name)+'" name="'+esc(name)+'">'+choices.map(([k,v])=>'<option value="'+esc(k)+'"'+(k===value?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></div>';
const input=(name,label,value,type='text',attrs='')=>'<div class="field"><label for="draft-ledger-'+esc(name)+'">'+esc(label)+'</label><input id="draft-ledger-'+esc(name)+'" name="'+esc(name)+'" value="'+esc(value)+'" type="'+esc(type)+'" '+attrs+'></div>';
const accountLabel=a=>a.code+' · '+a.name+' · '+a.account_id;

const csv=rows=>'\uFEFF'+rows.map(r=>r.map(csvCell).join(';')).join('\r\n');
// Every file says what it was built from, when, and in what state.
const origin=()=>['Sursă','Ciorne active din Harvest','Stare','Nepostat','Generat la',new Date().toISOString().slice(0,16).replace('T',' ')+' UTC'];
// The account chosen in the balance, opened by the account sheet on its next mount.
let chosenAccount=null;
export function draftBalanceCSV(data,clientName=''){
 if(data.withheld||!data.totals)throw Error('Situația nu poate fi exportată parțial.');
 const rows=[['Rulaje ale ciornelor nepostate – control matematic, nu balanță contabilă'],['Firmă',clientName,'Lună',data.period,'Unitate','bani (1/100 RON)'],origin(),['ID cont','Cod salvat','Denumire salvată','Debit (bani)','Credit (bani)','Mișcare netă D-C (bani)','Poziții','Ciorne']];
 for(const a of data.accounts)rows.push([a.account_id,a.code,a.name,a.debit,a.credit,a.net_movement,a.line_count,a.draft_count]);
 rows.push(['TOTAL CONTROL','','',data.totals.debit,data.totals.credit,data.totals.difference,data.totals.lines,data.totals.drafts]);
 return csv(rows);
}
export function draftActivityCSV(data,clientName=''){
 if(data.withheld||!data.selected_account)throw Error('Alege un instantaneu de cont valid pentru export.');
 const a=data.selected_account,rows=[['Fișă de activitate a ciornelor nepostate – fără sold inițial sau final'],['Firmă',clientName,'Lună',data.period,'Unitate','bani (1/100 RON)'],origin(),['ID cont',a.account_id,'Cod salvat',a.code,'Denumire salvată',a.name],['ID ciornă','Revizie sursă','Dată introdusă','Poziția','Descriere','Sens','Debit (bani)','Credit (bani)','Mișcare D-C (bani)','Cumul D-C în luna selectată (bani)','Alte instantanee de sens opus (fără alocare)','ID document']];
 for(const l of data.activity)rows.push([l.source_id,l.source_revision,l.entry_date,l.line_no,l.description,l.side==='debit'?'Debit':'Credit',l.side==='debit'?l.amount:0,l.side==='credit'?l.amount:0,l.movement,l.cumulative_movement,l.opposite_accounts.map(x=>x.code+' · '+x.name+' · '+x.account_id+' ('+x.line_count+' poziții)').join(' | '),l.document_id||'']);
 rows.push(['TOTAL CONTROL','','','','','',a.debit,a.credit,a.net_movement]);
 return csv(rows);
}
function download(text,filename){const u=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=u;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)}
const pageSize=25;
const pager=(page,total)=>'<div class="section tracker-paging">'+action('prev','Înapoi',page===0)+' '+action('next','Înainte',(page+1)*pageSize>=total)+' <span class="mini">Pagina '+(page+1)+' / '+Math.max(1,Math.ceil(total/pageSize))+' · '+total+' poziții</span></div>';
function counts(data){return '<div class="monthly-stats"><div><b>'+data.active_count+'</b><span>Ciorne active în firmă</span></div><div><b>'+data.valid_count+'</b><span>Ciorne valide în luna selectată</span></div><div><b>'+data.exceptions.length+'</b><span>Excepții care blochează</span></div></div>'}
function control(data){const t=data.totals;return '<div class="monthly-stats"><div><b>'+esc(money(t.debit))+'</b><span>Debit brut · ciorne</span></div><div><b>'+esc(money(t.credit))+'</b><span>Credit brut · ciorne</span></div><div><b>'+esc(money(t.difference))+'</b><span>Diferență matematică D−C</span></div></div><p class="mini">Controlul egalității matematice nu confirmă corectitudinea contabilă sau fiscală. '+t.lines+' poziții · '+t.drafts+' ciorne curente.</p>'}
function withheld(data){return panel('Situație necalculabilă','Nu prezentăm totaluri, mișcări sau export parțial pentru o sursă nevalidă.','<div class="section">'+counts(data)+'<p class="notice">Verifică sursele indicate înainte de recalculare. O ciornă fără dată validă poate aparține lunii selectate.</p><button type="button" class="btn secondary" data-act="nav:journal-drafts">Deschide ciornele notelor</button></div><div class="task-list">'+data.exceptions.map(x=>'<div class="task-row"><div class="task-main"><h3>'+esc(x.message)+'</h3><p class="mini" style="overflow-wrap:anywhere">Ciornă: '+esc(x.source_id||'—')+' · Data sursă: '+esc(x.entry_date||'—')+'</p></div></div>').join('')+'</div>')}
function balance(data,page){
 const rows=data.accounts.slice(page*pageSize,(page+1)*pageSize);
 return panel('Controlul rulajelor declarate','Grupuri separate pentru ID-ul contului și perechea cod/denumire salvată în fiecare ciornă.','<div class="section">'+counts(data)+control(data)+'<p class="notice">Se însumează numai pozițiile actuale ale ciornelor active din lună. Nu există solduri inițiale/finale, solduri statutare sau note postate.</p>'+action('export-balance','Descarcă CSV de control')+'</div><div class="task-list">'+rows.map(a=>'<div class="task-row"><div class="task-main" style="overflow-wrap:anywhere"><h3>'+esc(a.code)+' · '+esc(a.name)+'</h3><p class="mini">ID cont '+esc(a.account_id)+' · '+a.line_count+' poziții · '+a.draft_count+' ciorne</p><p class="mini">Debit <b>'+esc(money(a.debit))+'</b> · Credit <b>'+esc(money(a.credit))+'</b></p><p class="mini">Mișcare netă D−C: <b>'+esc(money(a.net_movement))+'</b></p></div><button type="button" class="btn secondary small" data-draft-ledger="open" data-key="'+esc(a.key)+'" data-act="nav:draft-account-activity">Vezi pozițiile</button></div>').join('')+(!rows.length?'<p class="empty">Nicio ciornă activă validă în luna selectată.</p>':'')+'</div>'+pager(page,data.accounts.length),'draft-ledger-balance');
}
function activity(data,page,account){
 const chosen=data.selected_account,options=[['','Alege instantaneul contului'],...data.accounts.map(a=>[a.key,accountLabel(a)])];
 const chooser=panel('Alege contul de lucru','Alegere după ID, cod și denumire exact așa cum au fost salvate în ciorne.','<div class="section">'+counts(data)+'</div><form id="draft-ledger-account-form" class="section">'+select('account','Instantaneu cont',options,account)+'<button class="btn" '+(!data.accounts.length?'disabled':'')+'>Deschide fișa</button></form>');
 if(!chosen)return chooser+(data.accounts.length?'':panel('Fără activitate','Nu există ciorne active validate pentru luna aleasă.','<p class="section mini">Nu sunt presupuse solduri sau mișcări istorice.</p>'));
 const rows=data.activity.slice(page*pageSize,(page+1)*pageSize);
 return chooser+panel('Fișă de activitate · '+chosen.code+' · '+chosen.name,'Cumulul D−C începe la zero pentru pozițiile din luna aleasă; nu este sold contabil.','<div class="section"><p class="mini" style="overflow-wrap:anywhere">ID cont '+esc(chosen.account_id)+' · '+data.period+' · '+chosen.line_count+' poziții</p><div class="monthly-stats"><div><b>'+esc(money(chosen.debit))+'</b><span>Debit brut</span></div><div><b>'+esc(money(chosen.credit))+'</b><span>Credit brut</span></div><div><b>'+esc(money(chosen.net_movement))+'</b><span>Mișcare netă D−C</span></div></div>'+action('export-activity','Descarcă fișa CSV')+'<p class="notice">Conturile de sens opus afișate sunt alte poziții din aceeași ciornă. Nu distribuim sumele și nu presupunem corespondențe unu-la-unu.</p></div><div class="task-list">'+rows.map(l=>'<div class="task-row"><div class="task-main" style="overflow-wrap:anywhere"><span class="pill">'+(l.side==='debit'?'Debit':'Credit')+'</span><h3>'+esc(l.entry_date)+' · '+esc(money(l.amount))+'</h3><p class="mini">'+esc(l.description)+'</p><p class="mini">ID ciornă '+esc(l.source_id)+' · Poziția '+l.line_no+'</p><p class="mini">Revizie '+esc(l.source_revision)+'</p><p class="mini">Mișcare D−C: '+esc(money(l.movement))+' · Cumul în lună: <b>'+esc(money(l.cumulative_movement))+'</b></p><details><summary class="mini">Alte poziții de sens opus ('+l.opposite_accounts.reduce((n,x)=>n+x.line_count,0)+')</summary>'+l.opposite_accounts.map(x=>'<p class="mini">'+esc(x.code)+' · '+esc(x.name)+' · '+esc(x.account_id)+' ('+x.line_count+' poziții)</p>').join('')+'</details></div>'+(l.document_id?'<button type="button" class="btn secondary small" data-act="review:'+esc(l.document_id)+'">Deschide documentul</button>':'<span class="mini">Ciornă fără document</span>')+'</div>').join('')+'</div>'+pager(page,data.activity.length),'draft-ledger-activity');
}
export function draftLedgerHTML(clients,st,mode){
 const title=mode==='activity'?'Activitate pe cont — ciorne':'Balanță de lucru — ciorne',sub=mode==='activity'?'Poziții curente, pe instantaneul contului, fără postări.':'Control matematic al rulajelor Debit și Credit, fără solduri.';
 const stage=st.data&&!st.data.withheld&&(mode==='balance'||st.data.selected_account)?2:st.data?1:0,flow=financeFlow({steps:['Firma și luna',mode==='activity'?'Alege contul':'Calculează rulajele','Verifică și exportă'],stage,heading:stage===0?'Alege firma și luna de lucru':stage===1?(st.data?.withheld?'Verifică excepțiile sursă':'Selectează instantaneul contului'):'Consultă mișcările calculate',copy:stage===0?'Cifrele sunt calculate exclusiv din ciornele active ale firmei.':stage===1?(st.data?.withheld?'Totalurile rămân indisponibile până la remedierea sursei.':'Alege codul și denumirea salvată în ciornă.'):'Verifică rezultatele și descarcă CSV-ul de control, fără postare contabilă.'});
 const filter='<form id="draft-ledger-filter-form" class="section"><div class="work-toolbar">'+select('client','Firmă',[['','Alege firma'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])],st.client)+input('period','Lună',st.period,'month','min="2000-01" max="2099-12" required')+'</div><button class="btn" '+(!clients.length||st.loading?'disabled':'')+'>Calculează situația</button></form>';
 const intro=flow+panel(title,sub,filter+'<div class="section">'+financeScope('Ce includ rulajele','Doar ultima stare salvată a ciornelor active din firma și luna alese. Nu includem ciorne arhivate, versiuni vechi sau operațiuni din alte module. Redenumirea contului produce un grup separat dacă instantaneul salvat diferă. Situație privată, nepostată, fără efect fiscal.')+'<div class="flex"><button type="button" class="btn secondary small" data-act="nav:journal-drafts">Deschide ciornele notelor</button>'+(mode==='activity'?'<button type="button" class="btn secondary small" data-act="nav:draft-trial-balance">Balanță de control</button>':'<button type="button" class="btn secondary small" data-act="nav:draft-account-activity">Fișă de activitate</button>')+'</div></div>');
 if(st.loading)return intro+panel('Se calculează…','','<p class="section mini" role="status">Se verifică sursele din luna selectată.</p>');
 if(st.error)return intro+panel('Situație indisponibilă','','<p class="section error" role="alert">'+esc(st.error)+'</p>');
 if(!st.data)return intro;
 if(st.data.withheld)return intro+withheld(st.data);
 return intro+(mode==='balance'?balance(st.data,st.page):activity(st.data,st.page,st.account));
}
export function mountDraftLedgerReports(root,{api,post,clients,notify=()=>{},mode}){
 if(!['activity','balance'].includes(mode))throw Error('Tip de situație invalid.');
 // post is intentionally unused: both screens are read-only.
 let disposed=false,epoch=0,from=mode==='activity'?chosenAccount:null,st={client:from?.client||'',period:from?.period||accountingDay().slice(0,7),account:from?.account||'',page:0,data:null,loading:false,error:''};
 const live=()=>!disposed&&root.isConnected,draw=()=>{if(live())root.innerHTML=draftLedgerHTML(clients,st,mode)};
 const scroll=()=>root.querySelector('#draft-ledger-'+(mode==='activity'?'activity':'balance'))?.scrollIntoView({block:'start'});
 async function load(client,period,account='',jump=false){
  const n=++epoch;st={client,period,account,page:0,data:null,loading:!!client,error:''};draw();if(!client)return;
  const params={client,period,mode};if(mode==='activity'&&account)params.account=account;
  try{const data=await api('/draft-ledger-reports?'+new URLSearchParams(params));if(live()&&n===epoch){st.data=data;st.loading=false;draw();if(jump&&!data.withheld)scroll()}}catch(e){if(live()&&n===epoch){st.error=e.message||'Situația nu a putut fi calculată.';st.loading=false;draw()}}
 }
 const submit=e=>{const f=e.target;if(f.id==='draft-ledger-filter-form'){e.preventDefault();const v=new FormData(f);void load(String(v.get('client')||''),String(v.get('period')||''));}else if(f.id==='draft-ledger-account-form'){e.preventDefault();void load(st.client,st.period,String(new FormData(f).get('account')||''),true)}};
 const click=e=>{const b=e.target.closest('[data-draft-ledger]');if(!b||!root.contains(b)||b.disabled||!st.data||st.data.withheld)return;const act=b.dataset.draftLedger;if(act==='open'){chosenAccount={client:st.client,period:st.period,account:b.dataset.key};return}const total=mode==='balance'?st.data.accounts.length:st.data.activity.length;
  if(act==='prev'&&st.page>0){st.page--;draw();scroll();return}
  if(act==='next'&&(st.page+1)*pageSize<total){st.page++;draw();scroll();return}
  try{const name=clients.find(c=>c.id===st.client)?.name||'';if(act==='export-balance'&&mode==='balance')download(draftBalanceCSV(st.data,name),'Harvest-Rulaje-ciorne.csv');if(act==='export-activity'&&mode==='activity')download(draftActivityCSV(st.data,name),'Harvest-Fisa-ciorne.csv')}catch(e){notify(e.message)}
 };
 root.addEventListener('submit',submit);root.addEventListener('click',click);chosenAccount=null;void load(st.client,st.period,st.account);return ()=>{disposed=true;++epoch;root.removeEventListener('submit',submit);root.removeEventListener('click',click)};
}
