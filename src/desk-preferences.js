import {filterTools} from './workspace-preset-ui.js';
const allowed=new Map(filterTools('').flatMap(g=>g.items.filter(([id])=>!id.startsWith('!')).map(([id,,name])=>[id,name])));
const profiles={general:[],taxi:['z-evidence','taxi-desk'],retail:['stock-work','z-evidence']};
const filters={all:'Toate lucrările',correction:'Respinse',waiting:'Recipise așteptate',late:'Restante',today:'Scadente azi',review:'De verificat',undated:'Fără termen'};
const normal=x=>({
 compact:x?.compact===true,
 profile:Object.hasOwn(profiles,x?.profile)?x.profile:'general',
 filter:Object.hasOwn(filters,x?.filter)?x.filter:'all',
 stars:Array.isArray(x?.stars)?[...new Set(x.stars.filter(id=>allowed.has(id)))].slice(0,4):[]
});
export function deskPreferences(owner,storage){
 const key='harvest:desk:v1:'+owner;
 let prefs=normal(null);
 try{prefs=normal(JSON.parse((storage??localStorage).getItem(key)))}catch{}
 return {get:()=>({...prefs,stars:[...prefs.stars]}),
  links:()=>[...new Set([...profiles[prefs.profile],...prefs.stars])].filter(k=>allowed.has(k)).map(k=>[k,allowed.get(k)]),
  save:x=>{
   const clean=normal(x);
   (storage??localStorage).setItem(key,JSON.stringify(clean));
   prefs=clean;
  }};
}
export function mountPreferences(root,owner,editor=true){
 const bar=root.querySelector('.hc-context');
 if(!bar||!owner)return;
 const service=deskPreferences(owner),prefs=service.get();
 bar.closest('main')?.classList.toggle('hc-compact',prefs.compact);if(!editor)return;
 const panel=document.createElement('section');
 panel.className='hc-preferences';
 panel.innerHTML='<div class="hc-pins"></div><details><summary>Personalizează</summary><form class="section"><p class="mini">Pe acest dispozitiv, numai pentru contul tău. Accesul și datele firmelor nu se schimbă.</p><label>Activitate<select name="profile"><option value="general">General</option><option value="taxi">Taxi · calendar Z și dosar taxi</option><option value="retail">Comerț · stocuri și calendar Z</option></select></label><label>Filtru inițial în Astăzi<select name="filter"></select></label><label><input type="checkbox" name="compact"> Rânduri compacte în listele de lucru</label><fieldset><legend>Instrumente favorite</legend></fieldset><button class="btn">Salvează preferințele</button></form></details><span class="mini" role="status"></span>';
 bar.after(panel);
 const form=panel.querySelector('form'),pins=panel.querySelector('.hc-pins'),status=panel.querySelector('[role=status]');
 form.elements.profile.value=prefs.profile;
 form.elements.compact.checked=prefs.compact;
 for(const [key,text] of Object.entries(filters))form.elements.filter.add(new Option(text,key));
 form.elements.filter.value=prefs.filter;
 const choices=[];
 for(let i=0;i<4;i++){
  const select=document.createElement('select');
  select.setAttribute('aria-label','Favorit '+(i+1));
  select.add(new Option('Fără favorit',''));
  for(const [id,text] of allowed)select.add(new Option(text,id));
  select.value=prefs.stars[i]||'';choices.push(select);
  form.querySelector('fieldset').append(select);
 }
 const paint=()=>{
  bar.closest('main')?.classList.toggle('hc-compact',service.get().compact);
  pins.replaceChildren();
  for(const [route,label] of service.links()){
   const b=document.createElement('button');b.type='button';b.className='btn secondary small';
   b.dataset.act='nav:'+route;b.textContent=label;pins.append(b);
  }
 };
 paint();
 form.onsubmit=e=>{
  e.preventDefault();
  try{
   service.save({profile:form.elements.profile.value,compact:form.elements.compact.checked,filter:form.elements.filter.value,stars:choices.map(s=>s.value)});
   paint();panel.querySelector('details').open=false;
   status.textContent='Salvat. Filtrul se aplică la următoarea deschidere a listei Astăzi.';
   panel.querySelector('summary').focus();
  }catch{status.textContent='Nu pot salva preferințele în acest browser.'}
 };
}
