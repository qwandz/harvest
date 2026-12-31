// Private live review queue, not a second task system. Source actions remain
// in Documents, Monthly Work and Messages. Draft text is never persisted/sent.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const DAILY_TYPES={document:'Documente',request:'Solicitări',message:'Conversații'};
export const DAILY_PRIORITIES={urgent:'De tratat prioritar',today:'De văzut astăzi',normal:'În continuare'};
export const DAILY_REASONS={review:'Document în verificare',correction:'Corectură indicată de evidență',unavailable:'Date indisponibile',waiting:'Fără documente eligibile atașate',unread:'Mesaje necitite'};
const reasonText={review:'Consultă originalul și confirmă datele în fluxul de documente.',correction:'Verifică documentele și motivul corecției înainte de a cere informații.',unavailable:'Consultă sursa. Nu presupune că documentul sau plata lipsește.',waiting:'Verifică solicitarea și actele disponibile înainte de a cere documente.',unread:'Deschide conversația firmei; citirea se marchează separat.'};
const templateText={
 waiting:'Bună ziua! Vă rugăm să verificați solicitarea din portal și să ne confirmați dacă documentele aferente sunt disponibile. Dacă le-ați transmis deja, vă rugăm să ne indicați unde le putem găsi. Mulțumim!',
 correction:'Bună ziua! Revenim cu o rugăminte de verificare a informațiilor din documentele aferente solicitării. Vă rugăm să consultați detaliile și să ne comunicați eventualele corecții sau completări. Mulțumim!',
 unavailable:'Bună ziua! Încercăm să verificăm documentele din dosar. Vă rugăm să ne confirmați dacă aveți o copie lizibilă sau dacă sunt necesare alte clarificări. Mulțumim!',
 unread:'Bună ziua! Mulțumim pentru mesaj. Revenim după verificarea informațiilor în dosarul dumneavoastră. Dacă există detalii suplimentare utile, vă rugăm să ni le comunicați.',
 neutral:'Bună ziua! Vă rugăm să ne ajutați să verificăm situația documentelor aferente dosarului. Dacă există informații suplimentare utile, vă rugăm să ni le transmiteți. Mulțumim!'
};
export function dailyDraft(reason){return templateText[reason]||templateText.neutral}
const btn=(act,label,disabled=false,main=false)=>'<button type="button" class="btn ' + (main?'':'secondary ') + 'small" data-daily="'+esc(act)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const opts=(pairs,current)=>pairs.map(([k,v])=>'<option value="'+esc(k)+'"'+(k===current?' selected':'')+'>'+esc(v)+'</option>').join('');
const select=(name,label,choices,value)=>'<div class="field"><label for="daily-'+name+'">'+esc(label)+'</label><select id="daily-'+name+'" name="'+name+'">'+opts(choices,value)+'</select></div>';
const panel=(title,sub,html)=>'<section class="panel"><header class="panelhead"><div><h2>'+esc(title)+'</h2><p class="muted">'+esc(sub)+'</p></div></header>'+html+'</section>';
const dateLabel=v=>v&&/^20\d\d-\d\d-\d\d/.test(v)?String(v).slice(0,10):'';
function rowHTML(r,index){const date=dateLabel(r.created_at),due=dateLabel(r.due_date),canDraft=r.type==='request'||r.type==='message'||['correction','unavailable'].includes(r.reason);
 return '<div class="task-row"><div class="task-main"><span class="pill '+(r.priority==='urgent'?'amber':'')+'">'+esc(DAILY_PRIORITIES[r.priority]||'De verificat')+'</span> <small>'+esc(DAILY_TYPES[r.type]||'Evidență')+'</small><h3>'+esc(r.title)+'</h3><p class="mini"><b>'+esc(r.client_name)+'</b>'+(r.period?' · Dosar '+esc(r.period):'')+(date?' · Înregistrat '+esc(date):'')+'</p><p class="mini">'+esc(DAILY_REASONS[r.reason]||'Necesită verificare')+(r.type==='message'?' · '+r.unread_count+' necitite':'')+(due?' · Termen salvat: '+esc(due):'')+'</p><details class="work-flow-details"><summary>Ce verific?</summary><p class="mini">'+esc(reasonText[r.reason]||'Consultă sursa.')+'</p></details></div><div class="task-controls">'+btn('open:'+index,r.type==='document'?'Verifică documentul':r.type==='request'?'Deschide solicitarea':'Deschide conversația')+(canDraft?btn('draft:'+index,'Ciornă de revenire'):'')+'</div></div>';
}
export function dailyReviewHTML(clients,state){
 const {filters,data,loading,error,draft}=state;
 const controls='<form id="daily-review-filter" class="section"><div class="work-toolbar">'+select('client','Firmă',[['','Toate firmele'],...clients.map(c=>[c.id,c.name+' · '+c.cui])],filters.client)+select('type','Sursă',[['','Toate sursele'],...Object.entries(DAILY_TYPES)],filters.type)+select('priority','Prioritate',[['','Toate prioritățile'],...Object.entries(DAILY_PRIORITIES)],filters.priority)+'</div><p class="mini">Ordinea este operațională: corecturi/date indisponibile și termene salvate depășite, apoi termenele de azi și conversațiile necitite. Nu stabilește obligații fiscale, penalități sau întârzieri legale.</p><div class="flex"><button class="btn secondary" '+(loading?'disabled':'')+'>Actualizează lista</button> '+btn('reset','Resetează filtrele',loading)+'</div></form>';
 const header='<div class="intel-header"><span class="eyebrow">CABINET · FLUX ZILNIC</span><h2>Biroul de lucru zilnic</h2><p>O singură listă de acțiuni din documente, solicitări și conversații, pe toate firmele și perioadele.</p></div>';
 const alert='<p class="notice">Listă privată, doar de orientare. Deschiderea unui element nu aprobă documentul, nu închide solicitarea și nu marchează automat mesajul citit. Revizuiește datele în ecranul sursă.</p>';
 const intro=header+panel('Filtre de lucru','Lista folosește prioritățile din evidențele existente.',controls+'<details class="work-flow-details"><summary>Ce reprezintă prioritățile?</summary>'+alert+'</details>');
 if(loading)return intro+'<section class="panel"><p class="section muted" role="status">Se actualizează lista…</p></section>';
 if(error)return intro+'<section class="panel"><p class="section error" role="alert">'+esc(error)+'</p></section>';
 if(!data)return intro;
 const summary='<div class="section"><div class="monthly-stats">'+Object.entries(DAILY_TYPES).map(([k,v])=>'<div><b>'+Number(data.counts[k]||0)+'</b><span>'+esc(v)+'</span></div>').join('')+'<div><b>'+Number(data.unread_messages||0)+'</b><span>Mesaje necitite</span></div></div><p class="mini">În firma selectată (înainte de filtrele sursă/prioritate): '+Object.entries(DAILY_PRIORITIES).map(([k,v])=>esc(v)+': '+Number(data.priority_counts[k]||0)).join(' · ')+'</p></div>';
 const paging='<div class="section flex">'+btn('prev','Înapoi',data.page===0)+' '+btn('next','Înainte',data.next==null)+' <span class="mini">Pagina '+(Number(data.page)+1)+' · '+data.filtered+' acțiuni pentru filtrele alese</span></div>';
 const list=(data.truncated?'<p class="section notice">Lista poate afișa maximum '+(data.limits.page*(data.limits.max_page+1))+' acțiuni. Restrânge filtrele pentru a vedea și celelalte elemente.</p>':'')+'<div class="task-list">'+(data.rows.length?data.rows.map(rowHTML).join(''):'<p class="empty">Nu există acțiuni pentru aceste filtre. Aceasta nu este o confirmare a situației fiscale sau a închiderii dosarelor.</p>')+'</div>';
 const editor=draft?'<section id="daily-draft" class="panel"><header class="panelhead"><div><h2>Ciornă privată · '+esc(draft.client_name)+'</h2><p class="muted">Text de revizuit manual, fără trimitere sau salvare automată. Nu preia conținutul mesajelor ori al documentelor.</p></div></header><div class="section"><p class="notice">Nu confirma o lipsă, o datorie sau un termen legal înainte de a verifica sursa. Poți modifica textul.</p><div class="field"><label for="daily-draft-text">Text de lucru</label><textarea id="daily-draft-text" rows="7" maxlength="2000">'+esc(draft.text)+'</textarea></div><div class="flex">'+btn('copy','Copiază textul')+btn('draft-reset','Restabilește textul')+btn('draft-close','Închide ciorna')+'</div><p class="mini" data-daily-copy role="status"></p></div></section>':'';
 const next=data.rows[0];const cue=next?'<div class="work-flow-next"><p><b>Următorul pas:</b> '+esc(reasonText[next.reason]||'Consultă sursa.')+'</p>'+btn('open:0',next.type==='document'?'Verifică primul document':next.type==='request'?'Deschide prima solicitare':'Deschide prima conversație',false,true)+'</div>':'';
 const queue=panel('Lista actuală · '+data.today,'Data de referință: Europe/Bucharest. '+data.matched+' acțiuni în firma sau portofoliul selectat.',summary+cue+list+paging);
 return intro+(draft?editor+'<details class="work-flow-details work-flow-register"><summary>Revino la lista de lucru</summary>'+queue+'</details>':queue);
}
export function mountDailyReview(el,{api,clients,initial,onFilters,notify,onOpen}){
 let disposed=false,epoch=0,state={filters:{client:'',type:'',priority:'',...initial,page:0},data:null,loading:false,error:'',draft:null};
 if(state.filters.client&&!clients.some(c=>c.id===state.filters.client))state.filters.client='';
 const live=()=>!disposed&&el.isConnected;
 const draw=()=>{if(live())el.innerHTML=dailyReviewHTML(clients,state)};
 async function load(filters){const n=++epoch;state={...state,filters,loading:true,error:'',data:null,draft:null};onFilters?.(filters);draw();
  try{const data=await api('/daily-review?'+new URLSearchParams(filters));if(!live()||n!==epoch)return;state={...state,data,loading:false};draw();}
  catch(e){if(!live()||n!==epoch)return;state={...state,error:e.message||'Lista nu a putut fi încărcată.',loading:false};draw()}
 }
 const submit=e=>{if(e.target.id!=='daily-review-filter')return;e.preventDefault();const f=Object.fromEntries(new FormData(e.target));void load({...f,page:0})};
 const change=e=>{if(e.target.id==='daily-draft-text'&&state.draft)state.draft.text=e.target.value};
 const click=async e=>{const b=e.target.closest('[data-daily]');if(!b||!el.contains(b)||!live()||b.disabled)return;const [act,id]=b.dataset.daily.split(':');
  if(act==='reset'){void load({client:'',type:'',priority:'',page:0});return}
  if(act==='prev'||act==='next'){if(!state.data)return;const page=act==='prev'?state.data.page-1:state.data.next;if(page!=null&&page>=0)void load({...state.filters,page});return}
  if(act==='open'){const row=state.data?.rows[Number(id)];if(row){b.disabled=true;try{await onOpen(row)}catch(e){if(live())notify(e.message)}finally{if(b.isConnected)b.disabled=false}}return}
  if(act==='draft'){const row=state.data?.rows[Number(id)];if(!row)return;state.draft={...row,text:dailyDraft(row.reason)};draw();el.querySelector('#daily-draft')?.scrollIntoView({block:'start'});el.querySelector('#daily-draft-text')?.focus({preventScroll:true});return}
  if(act==='draft-close'){state.draft=null;draw();return}
  if(act==='draft-reset'&&state.draft){state.draft.text=dailyDraft(state.draft.reason);draw();return}
  if(act==='copy'&&state.draft){const text=el.querySelector('#daily-draft-text')?.value||'',status=el.querySelector('[data-daily-copy]');try{await navigator.clipboard.writeText(text);if(live()&&status)status.textContent='Text copiat. Nu a fost trimis.'}catch{if(live()){el.querySelector('#daily-draft-text')?.select();if(status)status.textContent='Text selectat. Îl poți copia manual.'}}}
 };
 el.addEventListener('submit',submit);el.addEventListener('input',change);el.addEventListener('click',click);void load(state.filters);
 return ()=>{disposed=true;epoch++;el.removeEventListener('submit',submit);el.removeEventListener('input',change);el.removeEventListener('click',click)};
}
