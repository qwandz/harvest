import {financeFlow,financeScope,financeEmpty,financeFold} from './finance-flow-ui.js';
import {BANK_ROW_DISPOSITIONS} from './bank-continuity-review.js';
import {accountingDay,validDueDate} from './workflow.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number.isSafeInteger(n)?(n<0?'-':'')+Math.floor(Math.abs(n)/100)+','+String(Math.abs(n)%100).padStart(2,'0')+' RON':'—';
const titleMap={observed_overlap:'Suprapunere intervale min–max observate',observed_gap:'Interval fără date min–max observate',declared_overlap:'Suprapunere perioade declarate',declared_gap:'Interval fără perioadă declarată curentă',declared_continuity:'Comparație solduri declarate, perioade adiacente'};
const stateMap={unallocated:'Nealocat',partial:'Parțial alocat',stale:'Asociere sau alocări de reverificat',allocated:'Alocări integrale consemnate',linked:'Asociere integrală consemnată'};
const panel=(title,inside)=>'<section class="panel bank-continuity-panel"><div class="panelhead"><h2>'+esc(title)+'</h2></div><div class="section">'+inside+'</div></section>';
const btn=(action,label,disabled=false)=>'<button type="button" class="btn secondary small" data-bcr="'+esc(action)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const sel=(n,t,rows,v)=>'<label>'+esc(t)+'<select name="'+n+'" required>'+rows.map(([k,l])=>'<option value="'+esc(k)+'" '+(k===v?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label>';
export function mountBankContinuityReview(root,{api,clients,notify,mode='continuity',initial={}}){
 const continuity=mode==='continuity',base='/bank-continuity-review',today=accountingDay();
 let client=clients.some(c=>c.id===initial.client)?initial.client:'',account='',from=validDueDate(initial.from)?initial.from:today.slice(0,7)+'-01',to=validDueDate(initial.to)?initial.to:today,accounts=[],accountOffset=0,accountNext=null,data=null,statement='',rows=null,orphaned=null,orphanOffset=0,offset=0,findingOffset=0,editor=null,history=null,historyOffset=0,error='',busy=false,epoch=0,disposed=false;
 const alive=()=>!disposed&&root.isConnected;
 const q=(path,params)=>base+path+'?'+new URLSearchParams(params);
 const page=(prev,next,off,available)=>'<div class="bank-continuity-actions">'+btn(prev,'Anterior',!off||busy)+btn(next,'Următor',available==null||busy)+'</div>';
 function render(){
  if(!alive())return;
  const stage=rows||data&&continuity?2:client?1:0,flow=financeFlow({steps:['Firma', 'Cont și interval',continuity?'Verifică diferențele':'Revizuiește rândurile'],stage,heading:stage===0?'Alege firma':stage===1?'Selectează contul declarat și perioada':continuity?'Consultă observațiile pentru interval':'Alege rândul și consemnează o observație',copy:stage===0?'Deschide conturile RON declarate pentru firma aleasă.':stage===1?'Alege un singur cont; nu folosim datele tranzacțiilor ca perioadă oficială.':continuity?'Golurile și suprapunerile sunt observații, nu dovadă că lipsesc tranzacții.':'O revizuire nu alocă sau confirmă o plată.'});
  let html=flow+panel(continuity?'Continuitate extrase bancare':'Revizuire tranzacții nealocate','<p class="notice">'+(continuity?'Comparație privată numai pentru un cont RON înregistrat și perioada selectată. Minimul și maximul datelor tranzacțiilor nu reprezintă perioada oficială a extrasului. Nici intervalele fără date, nici suprapunerile nu confirmă lipsa ori duplicarea tranzacțiilor. Soldurile sunt exclusiv cele declarate, nu solduri calculate sau confirmate bancar.':'Consemnează observații interne pentru rânduri nealocate, parțial alocate sau de reverificat. O revizuire nu este asociere cu factură, încasare, plată sau notă contabilă. Rândurile identice din extrase distincte nu sunt deduplicate automat.')+'</p><form data-bcr-client class="bank-continuity-form">'+sel('client','Firmă',[['','Alege firma'],...clients.map(c=>[c.id,c.name])],client)+'<button class="btn" '+(busy?'disabled':'')+'>Arată conturile</button></form>'+(busy?'<p role="status">Se încarcă…</p>':'')+(error?'<p role="alert" class="error">'+esc(error)+'</p>':''));
  if(client){
   html+=panel('2 · Cont așteptat RON','<p class="mini">Conturile se declară în registrul de acoperire bancară. Selectează exact un cont.</p>'+(!accounts.length&&!busy?financeEmpty('Nu există conturi RON declarate pentru această firmă.')+'<button type="button" class="btn secondary" data-act="nav:bank-expected-accounts">Declară contul așteptat</button>':'')+'<form data-bcr-account class="bank-continuity-form">'+sel('account','Cont',[['','Alege contul'],...accounts.map(a=>[a.id,a.account_key+' · RON'])],account)+'<label>De la<input name="from" type="date" value="'+esc(from)+'" required></label><label>Până la<input name="to" type="date" value="'+esc(to)+'" required></label><button class="btn" '+(busy?'disabled':'')+'>Verifică intervalul</button></form>'+page('account-prev','account-next',accountOffset,accountNext));
  }
  if(data){
   const name=id=>data.statements.find(s=>s.id===id)?.name||id;
   const statementsPanel=panel('Extrase și controale locale','<p class="mini">Interval așteptat intersectat: '+(data.expected_intersection?esc(data.expected_intersection.from+' – '+data.expected_intersection.to):'În afara intervalului declarat')+'</p>'+
   (data.statements.length?data.statements.map(s=>'<div class="bank-continuity-row"><div><b>'+esc(s.name)+'</b><p class="mini">Date tranzacții min–max: '+esc(s.date_from)+' – '+esc(s.date_to)+' · '+s.row_count+' rânduri</p></div>'+(!continuity?btn('statement:'+s.id,'Vezi rânduri',busy):'')+'</div>').join(''):'<p class="muted">Niciun extras observat în selecție.</p>')+
   (continuity?data.controls.map(c=>'<div class="bank-continuity-row"><div><b>'+esc(name(c.id))+'</b><p class="mini">Perioadă declarată '+esc(c.from)+' – '+esc(c.to)+' · Sold deschidere '+fmt(c.opening_cents)+' · Sold închidere '+fmt(c.closing_cents)+' · Diferență aritmetică '+fmt(c.difference_cents)+'</p><span class="pill '+(c.source_stale?'amber':'')+'">'+(c.source_stale?'Control depășit / sursă indisponibilă':'Control curent, declarat')+'</span></div></div>').join('') :''));
   html+=rows?financeFold('Alte extrase disponibile · '+data.statements.length,statementsPanel):statementsPanel;
   if(continuity)html+=panel('Comparații pentru intervalul selectat','<p>'+data.finding_total+' observații locale. Zero observații nu dovedește acoperire completă.</p>'+data.findings.map(f=>'<div class="bank-continuity-row"><div><b>'+esc(titleMap[f.kind])+'</b><p>'+esc(f.from)+' – '+esc(f.to)+'</p>'+(f.statements?'<p class="mini">'+f.statements.map(x=>esc(name(x))).join(' · ')+'</p>':'')+(f.kind==='declared_continuity'?'<p>Închidere declarată '+fmt(f.closing_cents)+' · Deschidere declarată '+fmt(f.opening_cents)+' · Diferență '+fmt(f.difference_cents)+'</p>':'')+'</div></div>').join('')+page('find-prev','find-next',findingOffset,data.next));
  }
  if(!continuity&&data)html+=panel('Revizuiri cu sursă indisponibilă',btn('orphaned','Arată revizuirile istorice',busy)+(orphaned?(!orphaned.rows.length?'<p class="muted">Nicio revizuire detașată în interval.</p>':orphaned.rows.map(r=>'<div class="bank-continuity-row"><div><b>'+esc(r.row_date)+' · '+fmt(r.row_cents)+' · Rând '+(r.row_index+1)+'</b><p class="mini">Extras: '+esc(r.statement_id)+' · '+esc(BANK_ROW_DISPOSITIONS[r.disposition])+' · Surse indisponibile</p><p class="mini">'+esc(r.note)+'</p></div></div>').join(''))+page('orphan-prev','orphan-next',orphanOffset,orphaned.next):''));
  if(rows){
   html+=panel('Rânduri: '+rows.statement.name,'<p class="mini">Paginare după poziția originală în extras. Rândurile integral asociate/alocate nu se pot marca drept excepții noi.</p>'+rows.rows.map((r,i)=>'<div class="bank-continuity-row"><div><b>Rând '+(r.row_index+1)+' · '+esc(r.date)+' · '+fmt(r.cents)+'</b><p class="mini">'+esc(r.description)+' · '+esc(r.reference)+'</p><span class="pill '+(['linked','allocated'].includes(r.state)?'':'amber')+'">'+esc(stateMap[r.state])+'</span><p>Rămas nealocat: '+fmt(r.remaining_cents)+'</p>'+(r.review?'<p class="mini">'+esc(BANK_ROW_DISPOSITIONS[r.review.disposition])+' · Revizia '+r.review.version+(r.review_stale?' · Surse modificate':' · Sursă curentă')+'</p><p class="mini">'+esc(r.review.note)+'</p>':'')+'</div>'+btn('edit:'+i,'Consemnează',busy||['linked','allocated'].includes(r.state))+btn('history:'+i,'Istoric',busy||!r.review)+'</div>').join('')+page('row-prev','row-next',offset,rows.next));
  }
  if(editor)html+=panel('Revizuire privată · rând '+(editor.row_index+1),'<form data-bcr-review class="bank-continuity-form">'+sel('disposition','Observație declarată',Object.entries(BANK_ROW_DISPOSITIONS),editor.review?.disposition||'investigate')+'<label>Notă internă (opțional, fără date personale sau credențiale)<input name="note" maxlength="300" value="'+esc(editor.review?.note||'')+'"></label><label class="bank-continuity-confirm"><input type="checkbox" name="confirm" required> Confirm consemnarea acestei revizuiri interne, fără efect asupra asocierilor sau contabilității.</label><button class="btn" '+(busy?'disabled':'')+'>Salvează revizuirea</button>'+btn('cancel','Renunță',busy)+'</form>');
  if(history)html+=panel('Istoric revizuiri private',history.history.map(r=>'<div class="bank-continuity-row"><div><b>Revizia '+r.version+' · '+esc(BANK_ROW_DISPOSITIONS[r.disposition])+(r.source_stale?' · Sursă depășită':' · Sursă curentă')+'</b><p class="mini">'+esc(r.reviewed_at)+' · '+fmt(r.row_cents)+' · '+esc(r.note)+'</p>'+financeFold('Amprenta sursei','<p class="mini">'+esc(r.source_hash.slice(0,12))+'…</p>')+'</div></div>').join('')+page('hist-prev','hist-next',historyOffset,history.next)+btn('history-close','Închide',busy));
  root.innerHTML=html;
 }
 async function perform(load,apply){const k=++epoch;busy=true;error='';render();try{const out=await load();if(alive()&&k===epoch)apply(out)}catch(e){if(alive()&&k===epoch)error=e.message}finally{if(alive()&&k===epoch){busy=false;render()}}}
 function clear(){account='';data=null;statement='';rows=null;orphaned=null;editor=null;history=null;}
 async function loadAccounts(){clear();accounts=[];accountNext=null;if(!client){render();return}await perform(()=>api(q('',{client,offset:accountOffset})),out=>{accounts=out.accounts;accountNext=out.next;});}
 async function loadData(){data=null;rows=null;orphaned=null;editor=null;history=null;statement='';await perform(()=>api(q('',{client,account,from,to,offset:findingOffset})),out=>{data=out;});}
 async function loadRows(){rows=null;editor=null;history=null;await perform(()=>api(q('/rows',{client,account,statement,offset})),out=>{rows=out;});}
 async function loadOrphaned(){await perform(()=>api(q('/orphaned',{client,account,from,to,offset:orphanOffset})),out=>{orphaned=out;});}
 async function loadHistory(row){await perform(()=>api(q('/history',{client,account,statement,row,offset:historyOffset})),out=>{history={...out,row};});}
 async function submit(e){
  const f=e.target;if(!f.matches('form[data-bcr-client],form[data-bcr-account],form[data-bcr-review]'))return;e.preventDefault();if(busy)return;
  const v=new FormData(f);
  if(f.matches('[data-bcr-client]')){client=v.get('client');accountOffset=0;await loadAccounts();return}
  if(f.matches('[data-bcr-account]')){account=v.get('account');from=v.get('from');to=v.get('to');findingOffset=0;await loadData();return}
  if(!editor||!v.get('confirm'))return;
  const r=editor,k=++epoch;busy=true;error='';render();
  try{await api(base+'/reviews',{method:'POST',body:JSON.stringify({client,account,statement,row_index:r.row_index,version:r.review?.version??0,source_hash:r.source_hash,disposition:v.get('disposition'),note:v.get('note'),confirm:true})});if(alive()&&k===epoch){notify?.('Revizuire privată consemnată.');await loadRows()}}
  catch(e){if(alive()&&k===epoch)error=e.message}finally{if(alive()&&k===epoch){busy=false;render()}}
 }
 async function click(e){
  const b=e.target.closest('[data-bcr]');if(!b||busy)return;
  const [a,i]=b.dataset.bcr.split(':');
  if(a==='account-prev'||a==='account-next'){accountOffset=a==='account-prev'?Math.max(0,accountOffset-25):accountNext;await loadAccounts();return}
  if(a==='find-prev'||a==='find-next'){findingOffset=a==='find-prev'?Math.max(0,findingOffset-25):data.next;await loadData();return}
  if(a==='orphaned'){orphanOffset=0;await loadOrphaned();return}
  if(a==='orphan-prev'||a==='orphan-next'){orphanOffset=a==='orphan-prev'?Math.max(0,orphanOffset-25):orphaned.next;await loadOrphaned();return}
  if(a==='statement'){statement=i;offset=0;await loadRows();return}
  if(a==='row-prev'||a==='row-next'){offset=a==='row-prev'?Math.max(0,offset-25):rows.next;await loadRows();return}
  if(a==='edit'){editor=rows.rows[Number(i)];history=null;render();root.querySelector('[data-bcr-review] select')?.focus();return}
  if(a==='cancel'){editor=null;render();return}
  if(a==='history'){historyOffset=0;await loadHistory(rows.rows[Number(i)].row_index);return}
  if(a==='history-close'){history=null;render();return}
  if(a==='hist-prev'||a==='hist-next'){historyOffset=a==='hist-prev'?Math.max(0,historyOffset-25):history.next;await loadHistory(history.row)}
 }
 root.addEventListener('submit',submit);root.addEventListener('click',click);if(client)void loadAccounts();else render();
 return()=>{disposed=true;++epoch;root.removeEventListener('submit',submit);root.removeEventListener('click',click)};
}
