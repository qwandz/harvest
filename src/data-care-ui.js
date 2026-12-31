const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const date=v=>v?new Date(v.replace(' ','T')+'Z').toLocaleString('ro-RO',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Bucharest'}):'';
const kinds={missing:'Lipsește din stocare',size:'Fișier gol în stocare',altered:'Conținut modificat'};
export function incidentsHTML(rows){
 if(!rows.length)return '<p class="mini">Niciun incident deschis.</p>';
 return '<ul class="care-list">'+rows.map(i=>'<li><div><b>'+esc(i.name)+'</b><span>'+esc(i.client_name)+' · '+esc(i.period||'fără lună')+'</span><span class="care-bad">'+esc(kinds[i.kind]||i.kind)+' · constatat '+esc(date(i.detected_at))+'</span></div>'+(i.copy?'<button type="button" class="btn secondary small" data-from-copy="'+esc(i.document_id)+'">Recuperează din copie</button>':'')+'<label class="btn secondary small">Încarcă originalul<input type="file" class="sr-only" data-restore="'+esc(i.document_id)+'"></label></li>').join('')+'</ul><p class="mini">Se acceptă numai fișierul identic cu cel primit inițial. Luna nu poate fi sigilată cât timp incidentul este deschis.</p>';
}
export function copyText(c){
 if(!c?.enabled)return 'A doua copie a originalelor nu este pornită.';
 return 'A doua copie: '+c.copied+' din '+c.total+' documente'+(c.last?' · ultima la '+new Date(c.last*1000).toLocaleString('ro-RO',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Bucharest'}):'')+(c.late?'. Atenție: '+(c.late===1?'un document așteaptă':c.late+' documente așteaptă')+' copia de peste 30 de minute.':'. Documentele noi se copiază imediat după încărcare; o verificare la 15 minute reia ce a rămas.');
}
export function mountDataCare(el,{api,clients,notify,initialClient=''}){
 let live=true;const opts=clients.map(c=>'<option value="'+esc(c.id)+'"'+(c.id===initialClient?' selected':'')+'>'+esc(c.name)+' · '+esc(c.cui)+'</option>').join('');
 el.innerHTML='<div class="data-care"><section class="panel"><header class="panelhead"><div><h2>Originale în stocare</h2><p class="muted">Verifică dacă fișierul fiecărui document există cu adevărat.</p></div></header><div class="section"><div class="care-bar"><label class="field">Firmă<select data-client>'+opts+'</select></label><button type="button" class="btn" data-check '+(clients.length?'':'disabled')+'>Verifică originalele</button></div><p role="status" data-status></p><p class="mini" data-copy></p><div data-incidents></div></div></section>'+
 '<section class="panel"><header class="panelhead"><div><h2>Date personale ale firmei</h2><p class="muted">Ce păstrează cabinetul, copie pentru solicitant și închiderea accesului.</p></div></header><div class="section" data-personal></div></section>'+
 '<section class="panel" data-mfa-panel hidden><header class="panelhead"><div><h2>Telefon pierdut</h2><p class="muted">Resetează 2FA pentru un coleg sau client care nu mai are nici codurile de recuperare.</p></div></header><div class="section" data-mfa></div></section></div>';
 const q=s=>el.querySelector(s),client=()=>q('[data-client]')?.value||'',ok=()=>live&&el.isConnected;
 const send=(path,body)=>api(path,{method:'POST',body:body instanceof FormData?body:JSON.stringify(body),...(body instanceof FormData?{}:{headers:{'Content-Type':'application/json'}})});
 async function loadIncidents(){const id=client();try{const r=await api('/originals');if(!ok()||id!==client())return;q('[data-incidents]').innerHTML=incidentsHTML(r.incidents);q('[data-copy]').textContent=copyText(r.copy);const c=r.checks.find(x=>x.client_id===id);q('[data-status]').textContent=c?(c.complete?'Ultima verificare: ':'Verificare neterminată: ')+c.checked+' documente, '+c.missing+' fără original · '+date(c.checked_at):'Firma nu a fost verificată încă.'}catch(e){if(ok()&&id===client())q('[data-status]').textContent=e.message}}
 async function loadPersonal(){
  const id=client(),box=q('[data-personal]');if(!id){box.innerHTML='<p class="mini">Adaugă întâi o firmă.</p>';return}
  try{const r=await api('/personal-data?client='+encodeURIComponent(id));if(!ok()||id!==client())return;const n=r.held;
   box.innerHTML='<dl class="care-facts">'+[['Documente',n.documents],['Arhivate',n.archived],['Mesaje',n.messages],['Solicitări și sarcini',n.tasks],['Valori confidențiale criptate',n.confidential||0]].map(([k,v])=>'<div><dt>'+k+'</dt><dd>'+v+'</dd></div>').join('')+'</dl><button type="button" class="btn secondary" data-export>Descarcă o copie (JSON)</button><h3>Conturi de portal</h3>'+(r.accounts.length?'<ul class="care-list">'+r.accounts.map(a=>'<li><div><b>'+esc(a.name)+'</b><span>'+(a.closed_at?'Închis '+esc(date(a.closed_at)):esc([a.username,a.email].filter(Boolean).join(' · ')))+'</span></div>'+(a.closed_at?'':'<button type="button" class="btn secondary small" data-close="'+esc(a.id)+'">Închide contul</button>')+'</li>').join('')+'</ul>':'<p class="mini">Niciun cont de client.</p>')+'<p class="mini">Închiderea șterge numele, utilizatorul, emailul și sesiunile persoanei. Documentele contabile și istoricul rămân, pentru termenele legale de păstrare stabilite de cabinet.</p>';
  }catch(e){if(ok()&&id===client())box.innerHTML='<p role="alert">'+esc(e.message)+'</p>'}
 }
 async function loadMfa(){try{const r=await api('/mfa-reset');if(!ok())return;q('[data-mfa-panel]').hidden=!r.people.length;q('[data-mfa]').innerHTML='<form class="care-bar"><label class="field">Persoana<select name="user_id">'+r.people.map(p=>'<option value="'+esc(p.id)+'">'+esc(p.name)+' · '+esc(p.kind==='colleague'?'coleg':p.client_name||'client')+'</option>').join('')+'</select></label><label class="field">Parola ta<input name="password" type="password" minlength="12" maxlength="128" required autocomplete="current-password"></label><label class="flex mini"><input type="checkbox" name="confirm" required>Am verificat identitatea persoanei</label><button class="btn secondary">Resetează 2FA</button></form>'}catch{}}
 el.onchange=async e=>{
  if(e.target.matches('[data-client]')){loadIncidents();loadPersonal();return}
  const id=e.target.dataset.restore;if(!id||!e.target.files[0])return;
  const f=new FormData();f.set('document_id',id);f.set('file',e.target.files[0]);f.set('confirm','true');e.target.disabled=true;
  try{await send('/originals/restore',f);notify('Originalul a fost restaurat.')}catch(x){notify(x.message,true)}if(ok())loadIncidents();
 };
 el.onclick=async e=>{
  const b=e.target.closest('button');if(!b||b.type==='submit')return;const id=client();
  if(b.matches('[data-check]')){b.disabled=true;q('[data-client]').disabled=true;let after='',n=0,bad=0;
   try{do{const r=await send('/originals/check',{client_id:id,after,confirm:true});if(!ok())return;n+=r.checked;bad+=r.missing;after=r.next;q('[data-status]').textContent=n+' documente verificate…'}while(after);notify(bad?(bad===1?'1 document':bad+' documente')+' fără original.':'Toate originalele există în stocare.',!!bad)}
   catch(x){notify(x.message,true)}if(ok()){b.disabled=false;q('[data-client]').disabled=false;loadIncidents()}}
  if(b.dataset.fromCopy){b.disabled=true;try{await send('/originals/from-copy',{document_id:b.dataset.fromCopy,confirm:true});notify('Originalul a fost recuperat din copie.')}catch(x){notify(x.message,true)}if(ok())loadIncidents()}
  if(b.matches('[data-export]')){b.disabled=true;try{const r=await send('/personal-data/export',{client_id:id,confirm:true}),a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(r,null,1)],{type:'application/json'}));a.download='date-personale.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}catch(x){notify(x.message,true)}b.disabled=false}
  if(b.dataset.close){if(b.dataset.armed){b.disabled=true;try{await send('/personal-data/close-account',{client_id:id,user_id:b.dataset.close,confirm:true});notify('Contul a fost închis.')}catch(x){notify(x.message,true)}if(ok())loadPersonal()}else{b.dataset.armed='1';b.textContent='Confirmă închiderea definitivă'}}
 };
 el.onsubmit=async e=>{e.preventDefault();const f=e.target,b=f.querySelector('button');b.disabled=true;try{await send('/mfa-reset',{user_id:f.elements.user_id.value,password:f.elements.password.value,confirm:f.elements.confirm.checked});notify('2FA a fost resetat. Persoana îl activează din nou la autentificare.')}catch(x){notify(x.message,true)}if(ok()){b.disabled=false;f.elements.password.value='';loadMfa()}};
 loadIncidents();loadPersonal();loadMfa();
 return ()=>{live=false;el.onchange=el.onclick=el.onsubmit=null};
}
