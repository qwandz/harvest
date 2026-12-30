const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const headline=r=>r.total+' termene până la '+r.through+' · '+r.overdue+' depășite · '+r.todayCount+' azi';
export async function homeAlerts(root,api){
 if(!root)return;
 root.hidden=true;
 try{
  const r=await api('/daily-alerts?mode=summary');
  if(!root.isConnected||!r.enabled||!r.total)return;
  root.textContent=headline(r)+' · Deschide calendarul';
 }catch{root.textContent='Sumar indisponibil · Reîncearcă în calendar'}
 root.hidden=false;
}
export function alertHTML(r){
 const history=r.history||[],scheduled=history.find(x=>x.current_plan&&x.ends>=r.today);
 const p=r.prefs,sub=r.team.find(x=>x.id===p.substitute);
 const list=r.rows.map(x=>'<li><strong>'+esc(x.due)+'</strong> · '+esc(x.name)+' · '+esc(x.title)+(r.away?(x.covered?' · Acces existent':' · Fără acces pentru înlocuitor'):'')+'</li>').join('');
 return '<p><strong>'+esc(r.enabled?headline(r):'Alerte interne oprite')+'</strong></p>'+
 (r.away?'<p class="notice">'+esc(sub?.name||'Înlocuitor inactiv')+' · acces la firmele din '+r.covered+' din '+r.total+' termene. Atribuirea sarcinilor se face separat în Echipă.</p>':'')+
 (list?'<details><summary>Primele '+r.rows.length+' termene · inclusiv declarații</summary><ol>'+list+'</ol></details>':'')+
 '<details><summary>Configurează sumarul zilnic și concediul</summary><form class="section"><p>Sumarul se actualizează la deschiderea paginii, după ora Bucureștiului. Nu trimite mesaje și nu acordă acces.</p>'+
 '<label><input name="enabled" type="checkbox" '+(p.enabled?'checked':'')+'> Arată sumarul intern pe pagina principală</label>'+
 '<label>Zile în avans<input name="lead" required type="number" min="0" max="30" value="'+p.lead_days+'"></label>'+
 '<label>Înlocuitor<select name="substitute"><option value="">Fără înlocuitor</option>'+r.team.map(x=>'<option value="'+esc(x.id)+'" '+(x.id===p.substitute?'selected':'')+'>'+esc(x.name)+'</option>').join('')+'</select></label>'+
 (p.substitute&&!sub?'<p>Înlocuitorul anterior nu mai este activ. Verifică alegerea.</p>':'')+
 '<div class="work-toolbar"><label>Prima zi<input name="starts" type="date" value="'+esc(p.starts)+'"></label><label>Ultima zi<input name="ends" type="date" value="'+esc(p.ends)+'"></label></div>'+
 '<label><input type="checkbox" name="cover"> Predau temporar sarcinile mele deschise fără responsabil de sarcină sau de firmă, numai pentru firmele la care colegul are acces.</label>'+
 '<p class="mini">Selecția se stabilește la salvare. Termenele rămân neschimbate. Înlocuirea încetează automat după ultima zi, la ora României, sau la înlocuirea planului. Sarcinile ulterioare nu sunt incluse.</p>'+
 (scheduled?'<label class="notice"><input type="checkbox" required> Confirm înlocuirea planului existent. Dacă nu bifez predarea temporară, planul se oprește.</label>':'')+
 (history.length?'<details><summary>Ultimele predări temporare</summary>'+history.map(x=>'<p>'+esc(x.name+' · '+x.starts+' – '+x.ends+' · '+x.total+' la predare · '+(!x.current_plan?'înlocuit':x.ends<r.today?'încheiat':x.starts>r.today?'programat':x.active+' active'))+'</p>').join('')+'</details>':'')+
 '<button type="submit" class="btn">Salvează setările</button><p role="alert"></p></form></details>';
}
export async function mountAlerts(root,api,post){
 if(!root)return;
 root.textContent='Se încarcă sumarul…';
 try{
  const r=await api('/daily-alerts?mode=settings');
  if(!root.isConnected)return;
  root.innerHTML=alertHTML(r);
  const f=root.querySelector('form');
  const bind=()=>{f.elements.cover.disabled=!f.elements.substitute.value||!f.elements.enabled.checked;f.elements.cover.checked=false;for(const key of ['starts','ends']){const input=f.elements[key];input.required=!!f.elements.substitute.value;input.disabled=!input.required}};
  bind();f.elements.substitute.onchange=bind;f.elements.enabled.onchange=bind;
  f.onsubmit=async e=>{
   e.preventDefault();if(f.inert)return;f.inert=true;
   const v=Object.fromEntries(new FormData(f));
   try{
    await post('/daily-alerts',{cover:v.cover==='on',enabled:v.enabled==='on',lead_days:Number(v.lead),substitute:v.substitute||null,starts:v.starts||null,ends:v.ends||null,revision:r.prefs.revision,confirm:true});
    if(!root.isConnected)return;
    void homeAlerts(document.querySelector('#home-alerts'),api);
    await mountAlerts(root,api,post);
   }catch(x){f.querySelector('[role=alert]').textContent=x.message;f.inert=false}
  };
 }catch(e){root.textContent=e.message;const b=document.createElement('button');b.textContent='Reîncearcă';b.onclick=()=>mountAlerts(root,api,post);root.append(b)}
}
