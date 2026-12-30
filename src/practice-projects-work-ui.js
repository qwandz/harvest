import {practiceFlowGuide,practiceBoundary,practiceDetail,practiceScope,practicePrimary,focusPracticePanels} from './practice-flow-ui.js';
import './practice-projects-work.css';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const projectStates={planned:'Planificat',active:'Activ',completed:'Încheiat',cancelled:'Anulat'},stepStates={pending:'În așteptare',done:'Finalizat',cancelled:'Anulat'};
const opt=(k,v,s)=>'<option value="'+esc(k)+'"'+(String(k)===String(s)?' selected':'')+'>'+esc(v)+'</option>';
const field=(name,label,value='',attrs='')=>'<label class="field">'+esc(label)+'<input name="'+esc(name)+'" value="'+esc(value??'')+'" '+attrs+'></label>';
const btn=(act,label)=>'<button class="btn secondary small" type="button" data-project="'+esc(act)+'">'+esc(label)+'</button>';
const panel=(title,note,body)=>'<section class="panel"><header class="panelhead"><div><h2>'+esc(title)+'</h2><p class="muted">'+esc(note)+'</p></div></header><div class="section">'+body+'</div></section>';
const confirmation=label=>'<label class="mini flex"><input name="confirm" type="checkbox" required> '+esc(label)+'</label>';
const error='<p class="error" role="alert" data-project-error></p>';
const why=field('reason','Motivul modificării','','required maxlength="180"');
const selectState=(name,states,current)=>'<label class="field">Stare<select name="'+esc(name)+'">'+Object.entries(states).map(([k,v])=>opt(k,v,current)).join('')+'</select></label>';
const originalPicker=(docs,selected,truncated)=>'<label class="field">Original opțional<select name="document_id">'+opt('','Fără original',selected)+((selected&&!docs.some(x=>x.id===selected))?opt(selected,'Originalul existent în fișă',selected):'')+docs.map(x=>opt(x.id,x.name,selected)).join('')+'</select></label>'+(truncated?'<p class="mini">Afișăm ultimele 100 documente ale firmei.</p>':'');
const projectForm=(x,data,editing)=>'<form id="project-editor">'+(!editing?field('reference','Referință internă unică','','required maxlength="100"'):'')+field('title','Titlu intern (fără date sensibile)',x.title,'required maxlength="160"')+selectState('state',projectStates,x.state||'planned')+'<div class="project-fields">'+field('start_date','Data început',x.start_date||data.today,'required type="date"')+field('end_date','Data sfârșit opțională',x.end_date||'','type="date"')+'</div>'+originalPicker(data.documents,x.document_id||'',data.documents_truncated)+(editing?why:'')+confirmation('Confirm fișa privată. Nu creează dosar juridic, sarcini lunare ori notificări.')+error+'<button class="btn">Salvează proiectul</button> '+btn('editor-close','Renunță')+'</form>';
const stepField=(s={},pos=1)=>'<div class="project-template-line" data-template-step><span class="mini">Pas '+pos+'</span>'+field('step_title','Titlu pas',s.title,'required maxlength="160"')+field('step_criteria','Criteriu explicit de verificare',s.criteria,'required maxlength="240"')+btn('remove-line','Elimină pas')+'</div>';
const templateForm=(x,editing)=>'<form id="template-editor">'+field('title','Titlu model privat',x.title,'required maxlength="160"')+'<div id="project-template-lines">'+(x.steps||[{}]).map((s,i)=>stepField(s,i+1)).join('')+'</div>'+btn('add-line','Adaugă pas')+(editing?why:'')+confirmation('Confirm modelul intern ordonat, fără termene deduse automat.')+error+'<button class="btn">Salvează modelul</button> '+btn('editor-close','Renunță')+'</form>';
const statusForm=(states,current,id)=>'<form id="project-status">'+(id==='step'?selectState('state',Object.fromEntries(Object.entries(states).filter(([k])=>k!==current)),''):'')+why+confirmation('Confirm schimbarea evidenței private.')+error+'<button class="btn">Salvează</button> '+btn('editor-close','Renunță')+'</form>';
function instancePanel(d,st){
 const p=d.project,active=p.state==='active'&&!p.archived_at,templates=st.data.templates.filter(t=>!t.archived_at&&!d.instances.some(i=>i.template_id===t.id));
 let body='<p class="mini">'+esc(p.reference)+' · '+esc(projectStates[p.state])+(p.archived_at?' · Arhivat':'')+'</p>';
 if(active&&templates.length){
  const t=templates.find(x=>x.id===st.templateId)||templates[0];
  body+='<form id="project-preview"><label class="field">Model de pași<select name="template_id" id="project-template-select">'+templates.map(x=>opt(x.id,x.title,t.id)).join('')+'</select></label><p class="mini">Introdu fiecare termen manual; nimic nu este programat automat.</p><div id="project-date-lines">'+t.steps.map((s,i)=>'<div class="project-template-line"><h3>'+esc((i+1)+'. '+s.title)+'</h3><p class="mini">'+esc(s.criteria)+'</p>'+field('date','Data stabilită manual',st.previewPayload?.template_id===t.id?st.previewPayload.dates[i]:'','type="date" required min="'+esc(p.start_date)+'" '+(p.end_date?'max="'+esc(p.end_date)+'"':''))+'</div>').join('')+'</div>'+error+'<button class="btn">Previzualizează aplicarea</button></form>';
 }else body+='<p class="notice">'+(active?'Nu există modele disponibile neaplicate.':'Aplicarea și actualizarea pașilor sunt disponibile numai în proiecte active și nearhivate.')+'</p>';
 if(st.preview)body+='<form id="project-instantiate" class="section"><p class="notice">Previzualizare · pașii nu au fost salvați.</p>'+st.preview.steps.map(s=>'<p class="mini">'+esc(s.position+'. '+s.title+' · '+s.due_date+' · '+s.criteria)+'</p>').join('')+confirmation('Confirm aplicarea acestui instantaneu o singură dată. Nu creează sarcini lunare sau notificări.')+error+'<button class="btn">Aplică modelul</button> '+btn('preview-close','Renunță')+'</form>';
 for(const i of d.instances){
  body+='<div class="project-instance"><h3>'+esc(i.template_title)+'</h3><p class="mini">Model salvat la '+esc(i.created_at)+'; modificările ulterioare ale modelului nu rescriu acești pași.</p>'+d.steps.filter(s=>s.instance_id===i.id).map(s=>'<div class="task-row"><div class="task-main"><span class="pill">'+esc(stepStates[s.state])+'</span><h3>'+esc(s.position+'. '+s.title)+'</h3><p class="mini">'+esc(s.due_date)+' · '+esc(s.criteria)+'</p></div><div class="project-actions">'+(active?btn('step-review:'+s.id,'Schimbă starea'):'')+' '+btn('history:steps:'+s.id,'Istoric')+'</div></div>').join('')+'</div>';
 }
 return panel('Pași și jaloane interne',p.title,body);
}
function render(st,clients,mode){
 const guide=practiceFlowGuide({step:st.editor||st.detail?2:st.history?3:st.data?2:1,steps:['Alege firma',mode==='milestones'?'Pregătește modelul':'Deschide proiectul','Verifică pașii'],scope:practiceScope(clients,st.client),next:st.preview?'Verifică previzualizarea și confirmă aplicarea o singură dată.':st.editor?'Completează fișa activă și confirmă salvarea.':st.history?'Consultă istoricul de versiuni.':st.detail?'Consultă pașii proiectului sau previzualizează un model disponibil.':st.data?(mode==='milestones'?'Alege un model sau creează unul nou, apoi deschide un proiect.':'Deschide un proiect existent sau creează unul nou.'):'Alege firma pentru a vedea proiectele.'});
 let html=guide+'<div class="intel-header"><span class="eyebrow">CABINET · PROIECTE ȘI JALOANE</span><h2>'+ (mode==='milestones'?'Modele de pași și jaloane':'Proiecte și angajamente interne')+'</h2><p>Organizează activitățile private independent de luna contabilă. Nu sunt dosare juridice, termene legale sau solicitări către client.</p></div>'+panel('Firmă','Selectează firma existentă.','<form id="project-filter"><label class="field">Firmă<select name="client" required>'+opt('','Alege firma',st.client)+clients.map(c=>opt(c.id,c.name+' · '+c.cui,st.client)).join('')+'</select></label><button class="btn">Afișează</button></form>');
 if(st.loading)return html+'<p class="panel section muted" role="status">Se încarcă…</p>';
 if(st.err)return html+'<p class="panel section error" role="alert">'+esc(st.err)+'</p>';
 if(!st.data)return html;
 const data=st.data;
 if(mode==='milestones')html+=panel('Modele reutilizabile ale cabinetului','Pași ordonați cu criterii explicite, fără date deduse automat.',practicePrimary(btn('template-new','Model nou'))+data.templates.map(t=>'<div class="task-row"><div class="task-main"><span class="pill">'+(t.archived_at?'Arhivat':'Disponibil')+'</span><h3>'+esc(t.title)+'</h3><p class="mini">'+t.steps.length+' pași</p><details><summary>Vezi pașii</summary>'+t.steps.map((s,i)=>'<p class="mini">'+esc((i+1)+'. '+s.title+' · '+s.criteria)+'</p>').join('')+'</details></div><div class="project-actions">'+(!t.archived_at?btn('template-edit:'+t.id,'Editează')+' '+btn('template-archive:'+t.id,'Arhivează'):'')+' '+btn('history:templates:'+t.id,'Istoric')+'</div></div>').join(''));
 html+=panel('Proiecte ale firmei','Stările sunt declarate independent de pași și de dosarul lunar.',(mode==='projects'?practicePrimary(btn('project-new','Proiect nou')):btn('project-new','Proiect nou'))+data.projects.map(p=>'<div class="task-row"><div class="task-main"><span class="pill">'+esc(projectStates[p.state])+(p.archived_at?' · Arhivat':'')+'</span><h3>'+esc(p.reference+' · '+p.title)+'</h3><p class="mini">'+esc(p.start_date+' — '+(p.end_date||'fără dată finală'))+'</p></div><div class="project-actions">'+btn('project-open:'+p.id,'Deschide')+' '+(!p.archived_at?btn('project-edit:'+p.id,'Editează')+' '+btn('project-archive:'+p.id,'Arhivează'):'')+' '+btn('history:projects:'+p.id,'Istoric')+'</div></div>').join('')+(data.projects.length?'':'<p class="empty">Niciun proiect în această firmă.</p>'));
 html+='<div class="flex">'+(st.page>0?btn('prev','Pagina anterioară'):'')+(data.next!==null?btn('next','Pagina următoare'):'')+'</div>';
 if(st.detail)html+=instancePanel(st.detail,st);
 if(st.editor){
  const e=st.editor,x=e.item||{};
  html+=panel(e.act==='archive'?'Arhivare privată':e.kind==='project'?'Fișă proiect':e.kind==='template'?'Model de pași':'Starea pasului',x.title||'Înregistrare nouă',e.act==='archive'?statusForm({},'',e.kind):e.kind==='project'?projectForm(x,data,e.act==='edit'):e.kind==='template'?templateForm(x,e.act==='edit'):statusForm(stepStates,x.state,'step'));
 }
 if(st.history)html+=panel('Istoric privat','Versiuni păstrate separat de starea curentă.',st.history.versions.map(v=>'<details><summary>'+esc('Versiunea '+v.version_no+' · '+v.changed_at)+'</summary><p class="mini">'+esc(v.reason||'Creare')+'</p><p class="mini">'+esc(v.snapshot.title||'')+(v.snapshot.state?' · '+esc(projectStates[v.snapshot.state]||stepStates[v.snapshot.state]):'')+'</p>'+(v.snapshot.start_date?'<p class="mini">'+esc(v.snapshot.start_date+' — '+(v.snapshot.end_date||'fără dată finală'))+(v.snapshot.document_id?' · Referință original salvată':'')+(v.snapshot.archived_at?' · Arhivat':'')+'</p>':'')+(v.snapshot.due_date?'<p class="mini">'+esc(v.snapshot.due_date+' · '+v.snapshot.criteria)+'</p>':'')+(v.snapshot.steps?v.snapshot.steps.map((x,i)=>'<p class="mini">'+esc((i+1)+'. '+x.title+' · '+x.criteria)+'</p>').join(''):'')+'</details>').join('')+' '+btn('editor-close','Închide'));
 return html;
}
export function mountPracticeProjectsWork(root,{api,clients,notify,mode='projects'}){
 let disposed=false,epoch=0,busy=false,st={client:'',page:0,data:null,detail:null,editor:null,history:null,preview:null,previewPayload:null,templateId:'',loading:false,err:''};
 const live=()=>!disposed&&root.isConnected,draw=()=>{if(live()){root.classList.add('practice-projects-work');root.innerHTML=render(st,clients,mode);focusPracticePanels(root,{active:st.editor?'#project-editor,#template-editor,#project-status':st.preview?'#project-instantiate':st.history?'[data-project="editor-close"]':st.detail?'#project-preview':'',secondary:['[data-project="project-new"]','[data-project="template-new"]'],preferred:mode==='milestones'?'[data-project="template-new"]':'[data-project="project-new"]'})}};
 const tell=e=>notify?.(e.message||String(e));
 async function load(client,page=0,open=null){
  const token=++epoch;st={...st,client,page,data:null,detail:null,editor:null,history:null,preview:null,previewPayload:null,templateId:'',loading:!!client,err:''};draw();if(!client)return;
  try{const [data,detail]=await Promise.all([api('/practice-projects-work?'+new URLSearchParams({client,page})),open?api('/practice-projects-work/projects/'+open):null]);if(live()&&token===epoch){st={...st,data,detail,loading:false};draw()}}
  catch(e){if(live()&&token===epoch){st={...st,loading:false,err:e.message};draw()}}
 }
 const submit=async e=>{
  const f=e.target;if(!['project-filter','project-editor','template-editor','project-status','project-preview','project-instantiate'].includes(f.id))return;e.preventDefault();if(busy)return;
  const form=new FormData(f),data=Object.fromEntries(form);
  if(f.id==='project-filter'){void load(data.client);return}
  const token=++epoch,controls=[...root.querySelectorAll('input,button,select,textarea')].map(x=>[x,x.disabled]),err=f.querySelector('[data-project-error]');err.textContent='';busy=true;controls.forEach(([x])=>x.disabled=true);
  try{
   if(f.id!=='project-preview'&&data.confirm!=='on')throw Error('Confirmă operațiunea.');
   let path='/practice-projects-work',method='POST',body={confirm:true},open=st.detail?.project.id;
   if(f.id==='project-preview'){
    const p=st.detail.project,t=st.data.templates.find(x=>x.id===data.template_id);body={project_revision:p.revision,template_id:t.id,template_revision:t.revision,dates:form.getAll('date')};
    controls.forEach(([x])=>x.disabled=true);const r=await api(path+'/projects/'+p.id+'/preview',{method,body:JSON.stringify(body)});
    if(live()&&token===epoch){st.preview=r;st.previewPayload=body;st.templateId=t.id;draw();root.querySelector('#project-instantiate')?.scrollIntoView({block:'start'})}return;
   }
   if(f.id==='project-instantiate'){path+='/projects/'+st.detail.project.id+'/instantiate';body={...st.previewPayload,confirm:true}}
   else if(f.id==='project-editor'){
    path+='/projects';Object.assign(body,{title:data.title,state:data.state,start_date:data.start_date,end_date:data.end_date||null,document_id:data.document_id||null});
    if(st.editor.act==='edit'){path+='/'+st.editor.item.id;method='PATCH';Object.assign(body,{revision:st.editor.item.revision,reason:data.reason})}else Object.assign(body,{client:st.client,reference:data.reference});
   }else if(f.id==='template-editor'){
    path+='/templates';const titles=form.getAll('step_title'),criteria=form.getAll('step_criteria');Object.assign(body,{title:data.title,steps:titles.map((title,i)=>({title,criteria:criteria[i]}))});
    if(st.editor.act==='edit'){path+='/'+st.editor.item.id;method='PATCH';Object.assign(body,{revision:st.editor.item.revision,reason:data.reason})}
   }else{
    const editor=st.editor;path+='/'+(editor.kind==='project'?'projects':editor.kind==='template'?'templates':'steps')+'/'+editor.item.id+'/'+(editor.act==='archive'?'archive':'review');Object.assign(body,{revision:editor.item.revision,reason:data.reason,...(editor.kind==='step'?{state:data.state}:{})});
   }
   controls.forEach(([x])=>x.disabled=true);const result=await api(path,{method,body:JSON.stringify(body)});
   if(live()&&token===epoch){notify?.('Evidența privată a fost salvată.');await load(st.client,st.page,result.project?.id||open)}
  }catch(e){if(live()&&f.isConnected)err.textContent=e.message||'Operațiune nereușită.'}finally{busy=false;for(const [x,d] of controls)if(x.isConnected)x.disabled=d}
 };
 const click=async e=>{
  const b=e.target.closest('[data-project]');if(!b||!root.contains(b)||b.disabled||busy)return;
  const [act,id,extra]=b.dataset.project.split(':');
  if(act==='prev'||act==='next'){void load(st.client,st.page+(act==='prev'?-1:1));return}
  if(act==='add-line'||act==='remove-line'){const box=root.querySelector('#project-template-lines'),lines=box.querySelectorAll('[data-template-step]');if(act==='add-line'&&lines.length<20)box.insertAdjacentHTML('beforeend',stepField({},lines.length+1));if(act==='remove-line'&&lines.length>1)b.closest('[data-template-step]').remove();[...box.querySelectorAll('[data-template-step]')].forEach((x,i)=>x.querySelector('span').textContent='Pas '+(i+1));return}
  if(act==='editor-close'){++epoch;st.editor=null;st.history=null;draw();return}
  if(act==='preview-close'){++epoch;st.preview=null;st.previewPayload=null;draw();return}
  if(act==='project-open'||act==='history'){
   const token=++epoch;b.disabled=true;try{const result=await api('/practice-projects-work/'+(act==='history'?id+'/'+extra+'/history':'projects/'+id));if(live()&&token===epoch){if(act==='history'){st.history=result;st.editor=null}else{st.detail=result;st.preview=null;st.previewPayload=null;st.templateId='';st.editor=null;st.history=null}draw();root.querySelector(act==='history'?'#project-status':'#project-preview')?.scrollIntoView({block:'start'})}}catch(e){if(live())tell(e)}finally{if(b.isConnected)b.disabled=false}return;
  }
  const [kind,operation]=act.split('-');if(!['project','template','step'].includes(kind))return;
  const item=kind==='project'?st.data.projects.find(x=>x.id===id):kind==='template'?st.data.templates.find(x=>x.id===id):st.detail?.steps.find(x=>x.id===id);
  if(operation!=='new'&&!item)return;
  ++epoch;st.editor={kind,act:operation,item};st.history=null;draw();root.querySelector('#project-editor,#template-editor,#project-status')?.scrollIntoView({block:'start'});
 };
 const change=e=>{if(busy)return;if(e.target.name==='client'&&e.target.closest('#project-filter')){void load(e.target.value);return}if(e.target.id==='project-template-select'){++epoch;st.templateId=e.target.value;st.preview=null;st.previewPayload=null;draw()}else if(e.target.name==='date'&&st.preview){++epoch;st.preview=null;st.previewPayload=null;root.querySelector('#project-instantiate')?.remove()}};
 const input=e=>{if(!busy&&e.target.closest('#project-editor,#template-editor,#project-status,#project-preview')&&e.target.name!=='confirm'){++epoch;if(e.target.name==='date'&&st.preview){st.preview=null;st.previewPayload=null;root.querySelector('#project-instantiate')?.remove()}}};
 root.addEventListener('submit',submit);root.addEventListener('click',click);root.addEventListener('change',change);root.addEventListener('input',input);void load(st.client);return ()=>{disposed=true;epoch++;root.classList.remove('practice-projects-work');root.removeEventListener('submit',submit);root.removeEventListener('click',click);root.removeEventListener('change',change);root.removeEventListener('input',input)};
}
export const mountPracticeProjects=(root,opts)=>mountPracticeProjectsWork(root,{...opts,mode:'projects'});
export const mountPracticeMilestones=(root,opts)=>mountPracticeProjectsWork(root,{...opts,mode:'milestones'});
