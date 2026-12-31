// Harvest AI: one panel over any screen. The conversation lives in this tab only and is gone after sign-out.
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const button=(text,cls,on)=>{const b=make('button',text,cls);b.type='button';if(on)b.onclick=on;return b};
const START={client:['Ce acte mai am de trimis?','Ce am de plată și până când?','Pot deduce TVA pentru mașina firmei?','Ce trebuie să conțină o factură?'],accountant:['Ce am de făcut azi?','Ce plafon e pentru scutirea de TVA?','Ce se schimbă la TVA la încasare din 2027?','Cum se calculează dobânda de întârziere?']};
/** Bold, lists and source numbers; everything else stays plain text. */
export function richText(text,onSource){
 const box=make('div',undefined,'ha-text');let list=null;
 const inline=(el,s)=>{for(const part of s.split(/(\*\*[^*]+\*\*|\[\d\])/)){if(!part)continue;const n=/^\[(\d)\]$/.exec(part);if(n&&onSource){const b=button(n[1],'ha-cite',()=>onSource(+n[1]));b.setAttribute('aria-label','Sursa '+n[1]);el.append(b)}else if(part.startsWith('**'))el.append(make('strong',part.slice(2,-2)));else el.append(part.replace(/\*\*/g,''))}};
 for(const raw of String(text).split('\n')){const line=raw.trim();if(!line){list=null;continue}
  const item=/^(?:[-•*]|\d+[.)])\s+(.*)$/.exec(line);
  if(item){const tag=/^\d/.test(line)?'ol':'ul';if(list?.localName!==tag){list=make(tag);box.append(list)}const li=make('li');inline(li,item[1]);list.append(li)}
  else{list=null;const p=make('p');inline(p,line.replace(/^#+\s*/,''));box.append(p)}}
 return box;
}
const actOf=(l,role)=>role==='client'?({send:'client-screen:send',firm:'client-screen:firm',messages:'client-chat'})[l.go]:l.act?l.act+':'+l.client:l.route&&'nav:'+l.route;
export function createAssistant({api,post,role,notify,onChange}){
 const talk=[];let dialog=null,busy=false,stopped=false,tab='chat',lessons=null,draft='';
 const client=role==='client',scroll=()=>{const b=dialog?.querySelector('.ha-talk');if(b)b.scrollTop=b.scrollHeight};
 async function ask(question){
  question=question.trim();if(!question||busy||stopped)return;busy=true;draft='';
  const history=talk.filter(m=>!m.error).slice(-4).map(m=>({role:m.role,text:m.text.slice(0,900)}));talk.push({role:'user',text:question});draw();
  try{const r=await post('/assistant/ask',{question,history});talk.push({role:'assistant',text:r.answer,question,...r})}
  catch(e){talk.push({role:'assistant',text:e.message||'Nu am putut răspunde. Încearcă din nou.',question,error:true})}
  busy=false;if(!stopped)draw();
 }
 function bubble(m){
  const row=make('article',undefined,'ha-msg');row.dataset.role=m.role;if(m.role==='user'){row.append(make('p',m.text));return row}
  if(m.error){row.append(make('p',m.text,'error'),button('Încearcă din nou','btn secondary small',()=>{talk.splice(talk.indexOf(m)-1,2);void ask(m.question)}));return row}
  const source=n=>{const d=row.querySelector('[data-source="'+n+'"]');if(d){d.open=true;d.scrollIntoView({block:'nearest'})}};row.append(richText(m.text,source));
  if(m.sources?.length){const box=make('div',undefined,'ha-sources');for(const s of m.sources){const d=make('details');d.dataset.source=s.n;d.append(make('summary','['+s.n+'] '+s.label));if(s.quote)d.append(make('blockquote',s.quote));if(s.edition)d.append(make('small','Text ANAF actualizat prin '+s.edition+'. Modificările mai noi apar în Noutăți fiscale.'));
   if(s.url){let u;try{u=new URL(s.url)}catch{}if(u?.protocol==='https:'){const a=make('a','Deschide actul');a.href=u.href;a.target='_blank';a.rel='noopener noreferrer';d.append(a)}}box.append(d)}row.append(box)}
  if(m.stale)row.append(make('small','Există un răspuns mai vechi al cabinetului; reverifică-l în „Ce a învățat”.'));
  const foot=make('div',undefined,'ha-actions');
  for(const l of m.links||[]){const act=actOf(l,role);if(!act)continue;const b=button(l.label,'btn secondary small');b.dataset.act=act;b.addEventListener('click',()=>dialog?.close());foot.append(b)}
  if(client){if(m.sent)foot.append(make('span','Trimis contabilului. Răspunsul vine în Mesaje.','ha-done'));else foot.append(button('Întreabă contabilul','btn secondary small',async e=>{const b=e.currentTarget;b.disabled=true;try{await post('/assistant/forward',{question:m.question});m.sent=true;onChange?.()}catch(x){notify(x.message,true)}draw()}))}
  else foot.append(button(m.taught?'Învățat':'Corectează','btn secondary small',()=>{tab='teach';void openTeach({question:m.question,answer:m.taught?m.taught:m.text.replace(/\s*\[\d\]/g,''),audience:'cabinet'},m)}));
  row.append(foot);return row;
 }
 function chat(body){
  const box=make('div',undefined,'ha-talk');box.setAttribute('aria-live','polite');
  if(!talk.length){const hi=make('div',undefined,'ha-hello');hi.append(make('h3',client?'Cu ce te ajut?':'Ce verificăm?'),make('p',client?'Întreabă despre actele și plățile firmei tale sau despre taxe.':'Întreabă despre firmele tale, legislație sau ce urmează.'));const chips=make('div',undefined,'ha-chips');for(const q of START[role])chips.append(button(q,'',()=>void ask(q)));hi.append(chips);box.append(hi)}
  for(const m of talk)box.append(bubble(m));if(busy){const w=make('p','Caut în texte și în dosar…','ha-wait');w.setAttribute('role','status');box.append(w)}
  const form=make('form',undefined,'ha-form'),input=make('textarea'),send=make('button','Trimite','btn');input.name='question';input.rows=1;input.maxLength=600;input.required=true;input.value=draft;input.placeholder='Scrie întrebarea ta';input.setAttribute('aria-label','Întrebarea ta');input.oninput=()=>{draft=input.value};
  input.onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();form.requestSubmit()}};send.disabled=busy;form.onsubmit=e=>{e.preventDefault();void ask(input.value)};form.append(input,send);
  body.append(box,form,make('p','Poate greși. Verifică sursa înainte de o decizie. Nu scrie parole sau CNP-uri.','ha-note'));
  if(!matchMedia('(pointer:coarse)').matches)queueMicrotask(()=>input.focus());
 }
 async function load(){try{lessons=await api('/assistant/lessons')}catch(e){notify(e.message,true)}if(stopped)return;
  // Arriving data must not rebuild the panel under a finger or a half-written question.
  if(tab==='chat'){const t=dialog?.querySelector('[data-tab=teach]');if(t)t.textContent=teachLabel()}else draw()}
 const teachLabel=()=>{const n=lessons?.lessons.filter(l=>l.state==='waiting').length;return 'Ce a învățat'+(n?' · '+n:'')};
 let edit=null,editFrom=null;
 async function openTeach(lesson,from=null){edit=lesson;editFrom=from;draw();if(!lessons)await load();dialog?.querySelector('[name=answer]')?.focus()}
 function teachForm(){
  const f=make('form',undefined,'ha-teach'),field=(label,el)=>{const l=make('label',label,'field');l.append(el);f.append(l);return el},wait=edit.state==='waiting';
  const q=field('Întrebarea',make('textarea'));q.name='question';q.rows=2;q.maxLength=600;q.required=true;q.value=edit.question||'';const a=field('Răspunsul corect',make('textarea'));a.name='answer';a.rows=5;a.maxLength=2000;a.required=true;a.value=edit.answer||'';
  const who=field('Cine primește răspunsul',make('select'));for(const [v,t] of [['cabinet','Doar cabinetul'],['clients','Toți clienții mei'],...(edit.client_id?[['firm','Doar '+(edit.client_name||'această firmă')]]:[])])who.append(new Option(t,v));who.value=edit.client_id&&!wait?'firm':edit.audience||'cabinet';if(wait)who.value='firm';
  const err=make('p','','error');err.setAttribute('role','alert');const save=make('button',wait?'Trimite și învață':'Salvează','btn');const row=make('div',undefined,'ha-actions');row.append(save,button('Renunță','btn secondary',()=>{edit=null;if(editFrom)tab='chat';draw()}));f.append(err,row);
  f.onsubmit=async e=>{e.preventDefault();save.disabled=true;err.textContent='';try{const r=await post('/assistant/teach',{...(edit.id?{id:edit.id}:{}),question:q.value,answer:a.value,audience:who.value==='cabinet'?'cabinet':'clients',only_firm:who.value==='firm',reply:wait});if(editFrom)editFrom.taught=a.value;notify(r.sent?'Trimis clientului și reținut.':'Harvest AI a reținut răspunsul.');if(editFrom)tab='chat';edit=editFrom=null;onChange?.();draw();await load()}catch(x){err.textContent=x.message;save.disabled=false}};
  return f;
 }
 function teach(body){
  const box=make('div',undefined,'ha-talk');body.append(box);if(!lessons){box.append(make('p','Se încarcă…','ha-wait'));return}
  if(edit){box.append(teachForm());return}
  const waiting=lessons.lessons.filter(l=>l.state==='waiting'),known=lessons.lessons.filter(l=>l.state==='approved');
  box.append(make('h3',waiting.length?'Te așteaptă: '+waiting.length:'Nicio întrebare fără răspuns'));
  for(const l of waiting){const c=make('article',undefined,'ha-lesson');c.append(make('small',l.client_name||''),make('strong',l.question));const r=make('div',undefined,'ha-actions');r.append(button('Răspunde','btn small',()=>void openTeach(l)),button('Ignoră','btn secondary small',()=>void retire(l)));c.append(r);box.append(c)}
  box.append(make('h3','Răspunsuri învățate: '+known.length),button('Adaugă un răspuns','btn secondary',()=>void openTeach({question:'',answer:'',audience:'cabinet'})));
  for(const l of known){const c=make('details',undefined,'ha-lesson');const s=make('summary',l.question);c.append(s,make('p',l.answer),make('small',(l.client_id?'Doar '+l.client_name:l.audience==='clients'?'Toți clienții':'Doar cabinetul')+' · '+(l.review_on<lessons.today?'expirat, nu se mai folosește':'de reverificat la '+l.review_on.split('-').reverse().join('.'))));const r=make('div',undefined,'ha-actions');r.append(button('Modifică','btn secondary small',()=>void openTeach(l)),button('Retrage','btn secondary small',()=>void retire(l)));c.append(r);box.append(c)}
  const set=make('section',undefined,'ha-set'),label=make('label',undefined,'flex mini'),on=make('input');on.type='checkbox';on.checked=lessons.external;on.onchange=async()=>{on.disabled=true;try{await post('/assistant/settings',{external:on.checked});await load()}catch(x){notify(x.message,true);on.checked=!on.checked;on.disabled=false}};
  label.append(on,'Formulează răspunsurile cu AI');set.append(make('h3','Setări'),label,make('p','Întrebarea pleacă la Cloudflare Workers AI fără numele firmelor, CNP, IBAN, email sau telefon. Oprit, primești direct textul de lege și datele din Harvest.'));
  set.append(make('p',lessons.available?'Folosit azi: '+lessons.used+'% din limita gratuită a cabinetului.':'Formularea cu AI nu este disponibilă acum; răspunsurile vin direct din surse.'));
  for(const d of lessons.laws)set.append(make('p',d.name+': '+(d.ready?'text ANAF actualizat prin '+d.edition:'se încarcă')));box.append(set);
 }
 async function retire(l){try{await post('/assistant/retire',{id:l.id});onChange?.();await load()}catch(e){notify(e.message,true)}}
 function draw(){
  if(!dialog)return;const head=make('header'),x=button('×','',()=>dialog.close());x.setAttribute('aria-label','Închide Harvest AI');head.append(make('h2','Harvest AI'));if(talk.length&&tab==='chat')head.append(button('Conversație nouă','ha-new',()=>{talk.length=0;draw()}));head.append(x);
  const body=make('div',undefined,'ha-body');dialog.replaceChildren(head);
  if(!client){const tabs=make('div',undefined,'nt-tabs');tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Harvest AI');for(const [id,t] of [['chat','Întreabă'],['teach',teachLabel()]]){const b=button(t,'',()=>{tab=id;edit=null;draw();if(id==='teach')void load()});b.dataset.tab=id;b.setAttribute('aria-pressed',tab===id);tabs.append(b)}dialog.append(tabs)}
  dialog.append(body);tab==='chat'?chat(body):teach(body);if(tab==='chat')scroll();
 }
 return {
  open(at='chat'){if(stopped)return;tab=client?'chat':at;edit=null;if(!dialog){dialog=make('dialog',undefined,'nt-panel ha-panel');dialog.setAttribute('aria-label','Harvest AI');dialog.onclose=()=>{dialog?.remove();dialog=null};dialog.onclick=e=>{if(e.target===dialog)dialog.close()};document.body.append(dialog);draw();dialog.showModal()}else draw();if(!client)void load()},
  stop(){stopped=true;talk.length=0;dialog?.close()}
 };
}
