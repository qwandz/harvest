const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const day=v=>v?new Date(typeof v==='number'?v*1000:v).toLocaleDateString('ro-RO',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Europe/Bucharest'}):'';
const outcomes={running:'în curs',complete:'complet',partial:'continuă',failed:'nereușit'};
export function firmState(f,now=Date.now()){
 if(!f.access)return {rank:2,tone:'',text:'Acces netestat'};
 if(f.access!=='verified')return {rank:0,tone:'red',text:'Acces neconfirmat'};
 if(f.gap)return {rank:1,tone:'amber',text:'Interval neacoperit '+day(f.gap.from)+' – '+day(f.gap.to)};
 if(!f.last_complete)return {rank:1,tone:'amber',text:'Fără listă completă'};
 const age=Math.floor((now-Date.parse(f.last_complete))/864e5);
 return age>7?{rank:1,tone:'amber',text:'Necitit de '+age+' zile'}:{rank:3,tone:'green',text:'La zi'};
}
export function mountAnafAuto(el,{api,post,notify,open}){
 let live=true;
 async function load(){
  let r;try{r=await api('/anaf/auto')}catch(e){if(live)el.innerHTML='<p role="alert">'+esc(e.message)+'</p>';return}
  if(!live||!el.isConnected)return;const s=r.settings,on=s.enabled===1,firms=r.firms.map(f=>({...f,s:firmState(f)})).sort((a,b)=>a.s.rank-b.s.rank||a.name.localeCompare(b.name,'ro'));
  const issues=firms.filter(f=>f.s.rank<3).length;
  el.innerHTML='<section class="panel anaf-auto"><header class="panelhead"><div><h2>Acoperire e-Factura pe firme</h2><p class="muted">'+(firms.length?(issues?issues+' din '+firms.length+' firme cer atenție.':'Toate firmele sunt la zi.'):'Adaugă întâi o firmă.')+'</p></div></header><div class="section">'+
  (firms.length?'<ul class="care-list">'+firms.map(f=>'<li><div><b>'+esc(f.name)+'</b><span>CUI '+esc(f.cui)+' · ultima listă completă: '+(day(f.last_complete)||'niciuna')+(f.auto?' · automat '+day(f.auto.at)+': '+esc(outcomes[f.auto.outcome])+(f.auto.imported?', '+f.auto.imported+' importate':'')+(f.auto.message?' · '+esc(f.auto.message):''):'')+'</span></div><div class="care-bar"><span class="pill '+f.s.tone+'">'+esc(f.s.text)+'</span><button type="button" class="btn secondary small" data-firm="'+esc(f.id)+'">'+(f.access==='verified'?'Importă':'Verifică accesul')+'</button></div></li>').join('')+'</ul>':'')+
  '<details class="workflow-detail-disclosure"'+(on?' open':'')+'><summary>Import automat noaptea · '+(on?(s.state==='reauthorize'?'oprit, autorizare expirată':'pornit'):'oprit')+'</summary>'+(on&&s.state==='reauthorize'?'<p class="notice warn">ANAF nu mai acceptă autorizarea. Reautorizează certificatul în Conexiuni, apoi salvează din nou aici.</p>':'')+
  '<form class="section"><p>Citește noaptea, pentru firmele cu acces verificat, facturile din ultimele 30 de zile. Documentele intră la verificare; nu se transmite și nu se aprobă nimic.</p><div class="work-toolbar"><label class="field">Frecvență<select name="frequency"><option value="daily"'+(s.frequency==='daily'?' selected':'')+'>Zilnic</option><option value="weekly"'+(s.frequency==='weekly'?' selected':'')+'>Săptămânal</option></select></label><label class="field">Maximum cereri ANAF pe noapte<input name="budget" type="number" min="20" max="1000" step="10" value="'+s.budget+'" required></label></div><p class="mini">Folosite în ultimele 12 ore: '+r.used+'.</p><label class="flex mini"><input type="checkbox" name="confirm" required>Am mandat pentru firmele cu acces verificat</label><div class="flex"><button class="btn">'+(on?'Salvează':'Pornește importul automat')+'</button>'+(on?'<button type="button" class="btn secondary" data-off>Oprește</button>':'')+'</div></form></details></div></section>';
  const f=el.querySelector('form'),send=async enabled=>{for(const b of f.querySelectorAll('button'))b.disabled=true;try{await post('/anaf/auto',{enabled,frequency:f.elements.frequency.value,budget:Number(f.elements.budget.value),confirm:enabled});notify(enabled?'Importul automat este pornit.':'Importul automat este oprit.')}catch(e){notify(e.message)}if(live)load()};
  f.onsubmit=e=>{e.preventDefault();send(true)};const off=el.querySelector('[data-off]');if(off)off.onclick=()=>send(false);
  for(const b of el.querySelectorAll('[data-firm]'))b.onclick=()=>open(b.dataset.firm);
 }
 load();return ()=>{live=false};
}
