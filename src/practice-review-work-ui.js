import {PRACTICE_REVIEW_CURRENCIES,QUALITY_KEYS,QUALITY_ANSWERS} from './practice-review-work.js';
import {accountingDay} from './workflow.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number.isSafeInteger(n)?(n<0?'-':'')+Math.floor(Math.abs(n)/100)+','+String(Math.abs(n)%100).padStart(2,'0'):'—';
const btn=(a,t,disabled=false)=>'<button type="button" class="btn secondary small" data-pr="'+esc(a)+'" '+(disabled?'disabled':'')+'>'+esc(t)+'</button>';
const input=(n,t,v='',type='text',attrs='')=>'<div class="field"><label>'+esc(t)+'<input name="'+esc(n)+'" value="'+esc(v)+'" type="'+type+'" '+attrs+'></label></div>';
const select=(n,t,opts,v='')=>'<div class="field"><label>'+esc(t)+'<select name="'+esc(n)+'">'+opts.map(([k,l])=>'<option value="'+esc(k)+'" '+(String(k)===String(v)?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label></div>';
const panel=(title,inside)=>'<section class="panel practice-review-panel"><div class="panelhead"><h2>'+esc(title)+'</h2></div><div class="section">'+inside+'</div></section>';
const labels={documents:'Intake documente și verificări de arhivă',tasks:'Sarcini și cereri documentare',declarations:'Declarații și dovezi de recipisă',bank:'Documente bancare și verificări interne',stock_other:'Stoc / alte verificări aplicabile'};
const answers={yes:'Da, verificat în scop intern',no:'Nu, necesită verificare',not_applicable:'Nu se aplică (declarație manuală)',unknown:'Necunoscut / neconfirmat'};
const blankCost=()=>({label:'',amount:'',document_id:''});
function summary(s){
 if(!s)return '<p class="notice">Sursa depășește limita sau este indisponibilă. Nu afișăm totaluri parțiale.</p>';
 return '<div class="monthly-stats"><div><b>'+s.docs_verified+' / '+s.docs_total+'</b><span>Documente verificate / în lună</span></div><div><b>'+s.tasks_done+' / '+s.tasks_total+'</b><span>Sarcini finalizate / active</span></div><div><b>'+s.decl_total+'</b><span>Fișe declarații locale</span></div><div><b>'+s.bank_verified+' / '+s.bank_docs+'</b><span>Documente bancare verificate / observate</span></div></div><p class="mini">Documente: '+s.docs_review+' în verificare · '+s.docs_invalid+' date nevalide · '+s.docs_rejected+' respinse · '+s.unassigned_docs+' fără lună determinată (toată firma).</p><p class="mini">Declarații: '+s.decl_accepted+' cu stare locală acceptată · '+s.decl_receipt_recorded+' cu recipisă asociată și nerespinsă. Dosar: '+esc(({submitted:'Trimis intern',draft:'Ciornă',missing:'Fără dosar'})[s.packet_status]||s.packet_status)+'. Mișcări de stoc salvate, toate perioadele: '+s.stock_moves_all_time+'.</p><p class="notice mini">Numerele reflectă numai sursele locale salvate. Zero nu înseamnă că o obligație nu se aplică, iar recipisa asociată nu confirmă acceptarea ANAF.</p>';
}
function description(budget,r){
 const d=r.data;
 if(budget){
  const money=n=>n==null?'Nedeclarat':esc(fmt(n)+' '+d.currency);
  return '<h3>'+esc(d.project_reference)+' · '+esc(d.project_title)+'</h3><p class="mini">Perioadă proiect: '+esc(d.project_start)+' – '+esc(d.project_end||'fără dată finală')+'</p><div class="monthly-stats"><div><b>'+d.planned_minutes+' / '+d.selected_minutes+'</b><span>Minute planificate / selectate</span></div><div><b>'+d.minutes_difference+'</b><span>Diferență minute (plan − selecție)</span></div><div><b>'+money(d.planned_cost)+'</b><span>Cost planificat declarat</span></div><div><b>'+money(d.declared_cost)+'</b><span>Costuri declarate selectate</span></div></div><p>Diferență cost (plan − declarat): <b>'+money(d.cost_difference)+'</b> · Onorariu estimat separat: '+money(d.estimated_fee)+'</p><details><summary>Minute și costuri incluse</summary>'+d.logs.map(l=>'<p class="mini">'+esc(l.work_date)+' · '+l.minutes+' minute · '+esc(l.category)+'</p>').join('')+d.costs.map(c=>'<p class="mini">'+esc(c.label)+' · '+money(c.amount)+(c.document_id?' · Original: '+esc(c.document_name):' · Fără original asociat')+'</p>').join('')+'</details>';
 }
 return '<h3>'+esc(d.period)+' · Revizuire internă consemnată '+esc(d.reviewed_on)+'</h3>'+summary(d.summary)+d.criteria.map(c=>'<div class="task-row"><div class="task-main"><b>'+esc(labels[c.key])+'</b><p>'+esc(answers[c.answer])+'</p>'+(c.reason?'<p class="mini">'+esc(c.reason)+'</p>':'')+(c.document_id?'<p class="mini">Original: '+esc(c.document_name)+'</p>':'')+'</div></div>').join('');
}
function draft(budget,r,period,hash){
 if(!r)return budget?{project_id:'',project_revision:null,currency:'RON',planned_minutes:0,estimated_fee:'',planned_cost:'0',log_ids:[],log_revisions:[],costs:[]}:{period,source_hash:hash,criteria:QUALITY_KEYS.map(key=>({key,answer:'unknown',reason:'',document_id:''}))};
 return budget?{project_id:r.project_id,project_revision:r.project_revision,currency:r.currency,planned_minutes:r.planned_minutes,estimated_fee:r.estimated_fee==null?'':fmt(r.estimated_fee),planned_cost:fmt(r.planned_cost),log_ids:r.logs.map(l=>l.id),log_revisions:r.logs.map(l=>l.revision),costs:r.costs.map(c=>({label:c.label,amount:fmt(c.amount),document_id:c.document_id||''}))}:{period:r.period,source_hash:hash,criteria:r.criteria.map(c=>({key:c.key,answer:c.answer,reason:c.reason,document_id:c.document_id||''}))};
}
export function mountPracticeReviewWork(root,{api,clients,notify,mode}){
 const budget=mode==='budget',title=budget?'Buget și timp pe proiect':'Revizuire lunară de calitate';
 const intro=budget?'Comparație privată între plan, minute de lucru selectate explicit și costuri declarate manual în aceeași monedă. Onorariul estimat este separat; nu calculăm venit, profit, salarizare sau facturare.':'Consemnare privată a verificărilor manuale, cu captură a stărilor locale. Nu este închidere contabilă, certificare fiscală, acceptare ANAF sau confirmare a tuturor obligațiilor. Nu modifică documente, sarcini, declarații sau mesaje.';
 let disposed=false,epoch=0,client='',period=accountingDay().slice(0,7),data=null,editor=null,history=null,loading=false,err='',busy=false;const endpoint='/practice-review-work',alive=()=>!disposed&&root.isConnected;
 const firms=[['','Alege firma'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])];
 function render(){
  if(!alive())return;
  let html=panel(title,'<p class="notice">'+esc(intro)+'</p><form data-pr-filter>'+select('client','Firmă',firms,client)+(budget?'':input('period','Luna de lucru',period,'month','max="'+accountingDay().slice(0,7)+'" required'))+'<button class="btn" '+(loading?'disabled':'')+'>Actualizează</button></form>'+(err?'<p role="alert" class="error">'+esc(err)+'</p>':'')+(loading?'<p role="status">Se încarcă…</p>':''));
  if(data){
   if(!budget)html+=panel('Stări locale curente',summary(data.summary));
   html+=panel('Fișe private',btn('new',budget?'Buget nou':'Consemnează revizuirea',data.over_limit||!budget&&data.records.some(r=>!r.archived_at))+(data.over_limit?'<p class="notice">Sursele depășesc limitele. Nu se pot confirma fișe din rezultate parțiale.</p>':'')+(!data.records.length?'<p class="muted">Nu există fișe în selecție.</p>':data.records.map((r,i)=>'<div class="task-row"><div class="task-main"><span class="pill '+(r.archived_at||r.source_stale?'amber':'')+'">'+(r.archived_at?'Arhivată':r.source_stale?'Surse modificate / indisponibile':'Fișă activă')+'</span>'+(r.source_stale?'<p class="notice mini">Captura rămâne istorică. Revizuiește explicit sursele; nu actualizăm automat fișa.</p>':'')+description(budget,r)+'</div><div class="task-controls">'+(r.archived_at?'':btn('edit:'+i,'Corectează',data.over_limit)+btn('archive:'+i,'Arhivează'))+btn('history:'+i,'Istoric')+'</div></div>').join('')));
   if(editor){
    const d=editor.draft;
    const refs=[['','Fără original asociat'],...data.documents.map(x=>[x.id,x.name])];
    const refsFor=id=>id&&!refs.some(x=>x[0]===id)?[...refs,[id,'Original asociat anterior · '+id]]:refs;
    let fields='';
    if(!editor.archive){
     if(budget){
      const opts=[['','Alege proiect'],...data.projects.filter(p=>!p.archived_at&&p.state!=='cancelled'&&(!editor.record||p.id===editor.record.data.project_id)&&!data.records.some(r=>r.id!==editor.record?.id&&!r.archived_at&&r.data.project_id===p.id)).map(p=>[p.id,p.reference+' · '+p.title])];
      if(d.project_id&&!opts.some(x=>x[0]===d.project_id))opts.push([d.project_id,'Proiect indisponibil']);
      const proj=data.projects.find(p=>p.id===d.project_id&&!p.archived_at&&p.state!=='cancelled'),oldIds=new Set(editor.record?.data.logs.map(l=>l.id)||[]);
      const candidates=proj?data.logs.filter(l=>l.work_date>=proj.start_date&&(!proj.end_date||l.work_date<=proj.end_date)&&(!l.in_use||oldIds.has(l.id))):[];
      const selected=d.log_ids.filter(id=>candidates.some(l=>l.id===id));
      fields=select('project_id','Proiect',opts,d.project_id)+select('currency','Monedă',PRACTICE_REVIEW_CURRENCIES.map(c=>[c,c]),d.currency)+input('planned_minutes','Minute planificate (întregi)',d.planned_minutes,'number','min="0" max="100000" step="1" required')+input('planned_cost','Cost planificat declarat',d.planned_cost,'text','inputmode="decimal" required')+input('estimated_fee','Onorariu estimat (opțional, separat)',d.estimated_fee,'text','inputmode="decimal"')+'<h3>Înregistrări de timp eligibile în perioada proiectului</h3><p class="mini">Selectează explicit maximum 100. Fără repartizare automată.</p>'+(d.log_ids.length!==selected.length?'<p class="notice mini">Unele înregistrări capturate anterior nu mai sunt eligibile. Salvează numai după verificarea noii selecții.</p>':'')+(!candidates.length?'<p class="muted">Nicio înregistrare disponibilă.</p>':'<div class="practice-review-loglist">'+candidates.map(l=>'<label class="flex"><input type="checkbox" name="log_id" value="'+esc(l.id)+'" '+(selected.includes(l.id)?'checked':'')+'> '+esc(l.work_date)+' · '+l.minutes+' min · '+esc(l.category)+'</label>').join('')+'</div>')+'<h3>Costuri declarate manual</h3>'+d.costs.map((c,i)=>'<div class="line-row">'+input('cost_label','Descriere',c.label,'text','maxlength="120" required')+input('cost_amount','Sumă',c.amount,'text','inputmode="decimal" required')+select('cost_doc','Original opțional',refsFor(c.document_id).filter(x=>!x[0]||x[0]===c.document_id||!data.used_documents.includes(x[0])||editor.record?.data.costs.some(o=>o.document_id===x[0])),c.document_id)+btn('remove:'+i,'Elimină')+'</div>').join('')+btn('add','Adaugă cost');
     }else fields='<p class="notice mini">Confirmarea consemnează exact stările locale afișate mai sus. Pentru Nu, Necunoscut și Nu se aplică este necesară explicația.</p>'+d.criteria.map(c=>'<div class="line-row"><h3>'+esc(labels[c.key])+'</h3>'+select('answer','Rezultat declarat',QUALITY_ANSWERS.map(a=>[a,answers[a]]),c.answer)+input('criterion_reason','Explicație (obligatorie dacă nu este Da)',c.reason,'text','maxlength="300"')+select('criterion_doc','Original opțional',refsFor(c.document_id),c.document_id)+'</div>').join('');
     if(data.documents_truncated)fields+='<p class="mini">Lista arată ultimele 100 originale aprobate/exportate, nu toate documentele.</p>';
    }else fields='<p class="notice">Arhivarea păstrează istoricul și eliberează selecțiile active. Sursele nu se modifică.</p>';
    html+=panel(editor.archive?'Arhivează fișa':editor.record?'Corectează fișa':'Fișă nouă','<form data-pr-editor class="section">'+fields+(editor.record?input('reason','Motiv',editor.reason||'','text','maxlength="180" required'):'')+'<label class="flex mini"><input type="checkbox" name="confirm" required> Confirm exclusiv această fișă privată, după verificare manuală, fără efect extern.</label><p class="error" role="alert">'+esc(editor.error||'')+'</p><div class="flex"><button class="btn" '+(busy?'disabled':'')+'>Salvează</button>'+btn('close','Renunță')+'</div></form>');
   }
   if(history)html+=panel('Istoric fișă',btn('close-history','Închide')+history.map(v=>'<div class="task-row"><div class="task-main"><span class="pill">Versiune '+v.version_no+(v.snapshot.archived_at?' · Arhivată':'')+'</span><p class="mini">'+esc(v.changed_at)+' · '+esc(v.reason)+'</p>'+description(budget,v.snapshot)+'</div></div>').join(''));
  }
  root.innerHTML=html;
 }
 async function load(){const key=++epoch;loading=true;err='';data=null;editor=null;history=null;render();try{if(client){const q=new URLSearchParams({client,mode});if(!budget)q.set('period',period);const out=await api(endpoint+'?'+q);if(alive()&&key===epoch)data=out}}catch(e){if(alive()&&key===epoch)err=e.message||'Registru indisponibil.'}finally{if(alive()&&key===epoch){loading=false;render()}}}
 function read(){const f=root.querySelector('[data-pr-editor]');if(!f||!editor)return;const values=new FormData(f);editor.reason=values.get('reason')||'';if(editor.archive)return;
  const d=editor.draft;
  if(budget){
   for(const k of ['project_id','currency','estimated_fee','planned_cost'])d[k]=values.get(k)||'';
   d.planned_minutes=values.get('planned_minutes')===''?null:Number(values.get('planned_minutes'));d.project_revision=data.projects.find(p=>p.id===d.project_id)?.revision??null;d.log_ids=values.getAll('log_id');d.log_revisions=d.log_ids.map(id=>data.logs.find(l=>l.id===id)?.revision??null);
   d.costs=values.getAll('cost_label').map((label,i)=>({label,amount:values.getAll('cost_amount')[i],document_id:values.getAll('cost_doc')[i]}));
  }else d.criteria=QUALITY_KEYS.map((key,i)=>({key,answer:values.getAll('answer')[i],reason:values.getAll('criterion_reason')[i],document_id:values.getAll('criterion_doc')[i]}));
 }
 function open(record=null,archive=false){editor={record,archive,draft:draft(budget,record?.data,period,data.source_hash),reason:''};history=null;render();root.querySelector('[data-pr-editor]')?.scrollIntoView({block:'nearest'});}
 const click=async e=>{const button=e.target.closest('[data-pr]');if(!button||busy||!data)return;const [a,i]=button.dataset.pr.split(':');if(a==='new')open();else if(a==='edit'||a==='archive')open(data.records[Number(i)],a==='archive');else if(a==='close'){editor=null;render()}else if(a==='close-history'){history=null;render()}else if(a==='history'){
  const key=epoch;try{const out=await api(endpoint+'/'+data.records[Number(i)].id+'/history');if(alive()&&key===epoch){history=out.versions;render();}}catch(e){notify?.(e.message||'Istoric indisponibil.')}
 }else if(editor){read();editor.error='';if(a==='add'&&editor.draft.costs.length<25)editor.draft.costs.push(blankCost());if(a==='remove')editor.draft.costs.splice(Number(i),1);render()}};
 const change=e=>{if(budget&&editor&&!busy&&e.target.name==='project_id'){read();editor.draft.log_ids=[];editor.draft.log_revisions=[];render()}};
 const submit=async e=>{if(e.target.matches('[data-pr-filter]')){e.preventDefault();if(busy)return;const f=new FormData(e.target);client=f.get('client');if(!budget)period=f.get('period');await load();return}
  if(!e.target.matches('[data-pr-editor]')||!editor)return;e.preventDefault();if(busy)return;read();if(!new FormData(e.target).get('confirm'))return;
  const key=epoch,r=editor.record,archive=editor.archive,body=r?{revision:r.revision,reason:editor.reason,confirm:true,...(!archive?{data:editor.draft}:{})}:{client,mode,data:editor.draft,confirm:true};busy=true;editor.error='';render();
  try{await api(endpoint+(r?'/'+r.id+(archive?'/archive':''):''),{method:r&&!archive?'PATCH':'POST',body:JSON.stringify(body)});if(alive()&&key===epoch){notify?.('Fișă privată salvată.');await load()}}catch(e){if(alive()&&key===epoch&&editor){editor.error=e.message||'Salvare indisponibilă.';render()}}finally{busy=false;if(alive()&&key===epoch)render()}
 };
 root.addEventListener('click',click);root.addEventListener('submit',submit);root.addEventListener('change',change);render();return()=>{disposed=true;epoch++;root.removeEventListener('click',click);root.removeEventListener('submit',submit);root.removeEventListener('change',change)};
}
