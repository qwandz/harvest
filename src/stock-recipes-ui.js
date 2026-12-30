import {presentCommerceWorkflow} from './commerce-workflow-ui.js';
// Private production recipe planning. No action here creates stock movements.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
import {quantityMilli} from './stock-work.js';
const number=n=>Number.isSafeInteger(n)?Math.floor(Math.abs(n)/1000)+','+String(Math.abs(n)%1000).padStart(3,'0'):'—';
const display=(n,unit)=>number(n)+' '+(unit||'');
const action=(act,label,disabled=false)=>'<button type="button" class="btn secondary small" data-stock-recipes="'+esc(act)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const panel=(title,sub,html,id='')=>'<section class="panel"'+(id?' id="'+esc(id)+'"':'')+'><header class="panelhead"><div><h2>'+esc(title)+'</h2><p class="muted">'+esc(sub)+'</p></div></header>'+html+'</section>';
const input=(name,label,value='',type='text',attrs='')=>'<div class="field"><label for="recipe-'+esc(name)+'">'+esc(label)+'</label><input id="recipe-'+esc(name)+'" name="'+esc(name)+'" type="'+esc(type)+'" value="'+esc(value)+'" '+attrs+'></div>';
const select=(name,label,choices,value,id=name)=>'<div class="field"><label for="recipe-'+esc(id)+'">'+esc(label)+'</label><select id="recipe-'+esc(id)+'" name="'+esc(name)+'">'+choices.map(([k,v])=>'<option value="'+esc(k)+'"'+(String(k)===String(value??'')?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></div>';
const choices=products=>[['','Alege articolul'],...products.map(p=>[p.id,p.name+' · '+p.sku+' · '+p.unit])];
const product=(data,id)=>data.products.find(p=>p.id===id),productLabel=(data,id)=>{const p=product(data,id);return p?p.name+' · '+p.sku:'Articol indisponibil'};
const recipeLines=(recipe,data)=>'<div class="task-list">'+recipe.inputs.map(l=>'<div class="task-row"><div class="task-main"><h3>'+esc(productLabel(data,l.product_id))+'</h3><p class="mini">'+esc(display(l.quantity,product(data,l.product_id)?.unit))+' / lot</p></div></div>').join('')+'</div>';
const error=()=>'<p class="error" role="alert" data-recipe-error></p>';
const confirm=(label)=>'<label class="flex mini"><input type="checkbox" name="confirm" required> '+esc(label)+'</label>'+error()+'<div class="flex"><button class="btn">Salvează</button>'+action('close-editor','Renunță')+'</div>';
const blankDraft=()=>({title:'',output_product_id:'',output_quantity:'',inputs:[{product_id:'',quantity:''}],reason:''});
const draftFrom=r=>({title:r.title,output_product_id:r.output_product_id,output_quantity:number(r.output_quantity),inputs:r.inputs.map(x=>({product_id:x.product_id,quantity:number(x.quantity)})),reason:''});
function editorHTML(st){
 const {editor,data}=st;if(!editor)return '';
 if(editor.kind==='archive')return panel('Arhivează rețeta','Istoricul rămâne disponibil. Stocul nu se modifică.','<form id="recipe-edit-form" class="section"><h3>'+esc(editor.recipe.title)+'</h3>'+input('reason','Motiv',editor.draft.reason,'text','maxlength="180" required')+confirm('Confirm arhivarea rețetei, fără mișcări de stoc.')+'</form>','recipe-editor');
 const d=editor.draft,items=choices(data.products);
 const materialFields=d.inputs.map((l,i)=>'<div class="line-row">'+select('material_product','Material '+(i+1),items,l.product_id,'material-product-'+i)+'<div class="field"><label for="recipe-material-quantity-'+i+'">Cantitate / lot (max. 3 zecimale)</label><input id="recipe-material-quantity-'+i+'" name="material_quantity" inputmode="decimal" value="'+esc(l.quantity)+'" maxlength="10" required></div>'+action('remove-line:'+i,'Elimină materialul',d.inputs.length<=1)+'</div>').join('');
 return panel(editor.recipe?'Corectează rețeta':'Rețetă nouă','Alege articole existente și cantități exacte pentru un singur lot.','<form id="recipe-edit-form" class="section">'+input('title','Denumire rețetă',d.title,'text','maxlength="120" required')+select('output_product_id','Articol rezultat',items,d.output_product_id)+input('output_quantity','Cantitate rezultat / lot',d.output_quantity,'text','inputmode="decimal" maxlength="10" required')+'<h3>Materiale necesare</h3><p class="mini">Articole distincte, diferite de rezultat. Cantitățile folosesc unitatea deja definită în registrul de stoc; nu facem conversii între unități.</p>'+materialFields+action('add-line','Adaugă material',d.inputs.length>=data.limits.lines)+(editor.recipe?input('reason','Motivul corecției',d.reason,'text','maxlength="180" required'):'')+confirm('Confirm salvarea exclusiv a rețetei interne, fără producție, consum sau document fiscal.')+'</form>','recipe-editor');
}
function recipeRow(r,data,i){
 return '<div class="task-row"><div class="task-main"><span class="pill '+(r.archived_at?'amber':'')+'">'+(r.archived_at?'Arhivată':'Rețetă activă')+'</span><h3>'+esc(r.title)+'</h3><p class="mini">Rezultat / lot: '+esc(productLabel(data,r.output_product_id))+' · '+esc(display(r.output_quantity,product(data,r.output_product_id)?.unit))+'</p><p class="mini">'+r.inputs.length+' materiale · '+r.inputs.map(l=>esc(product(data,l.product_id)?.name||'Articol')+' '+esc(display(l.quantity,product(data,l.product_id)?.unit))).join(' · ')+'</p></div><div class="task-controls">'+(r.archived_at?'':action('simulate:'+i,'Simulează loturi')+action('edit:'+i,'Corectează')+action('archive:'+i,'Arhivează'))+action('history:'+i,'Istoric')+'</div></div>';
}
function simulationHTML(st){
 const {data,simulation}=st;if(!simulation)return '';
 const r=data.recipes.find(x=>x.id===simulation.recipe_id&&!x.archived_at);if(!r)return '';
 const locs=[['','Totalul gestiunilor (teoretic)'],...data.locations.map(l=>[l.id,l.name])];
 return panel('Simulare · '+r.title,'Cantități orientative din registrul curent; fără producție efectivă.','<form id="recipe-simulate-form" class="section">'+input('batches','Număr de loturi întregi',simulation.batches,'number','min="1" max="'+data.limits.batches+'" step="1" required')+select('location','Comparație stoc',locs,simulation.location)+'<p class="mini">Totalul gestiunilor presupune doar adunarea stocurilor; nu confirmă transferuri, disponibilitate fizică sau rezervări.</p>'+error()+'<div class="flex"><button class="btn">Calculează necesarul</button>'+action('close-simulation','Închide')+'</div></form>','recipe-simulation');
}
function simulationResult(result){
 if(!result)return '';
 const out=result.output;
 const cards='<div class="monthly-stats"><div><b>'+esc(display(out.quantity,out.unit))+'</b><span>Rezultat planificat</span></div><div><b>'+result.batches+'</b><span>Loturi întregi</span></div><div><b>'+result.materials.filter(x=>x.shortfall_selected>0).length+'</b><span>Materiale cu lipsă</span></div></div>';
 const list='<div class="task-list">'+result.materials.map(x=>'<div class="task-row"><div class="task-main"><span class="pill '+(x.shortfall_selected?'amber':'')+'">'+(x.shortfall_selected?'Lipsă în selecție':'Necesar acoperit în evidență')+'</span><h3>'+esc(x.name)+' · '+esc(x.sku)+'</h3><p class="mini">Necesar '+esc(display(x.required,x.unit))+' · Disponibil în selecție '+esc(display(x.available_selected,x.unit))+' · Lipsă '+esc(display(x.shortfall_selected,x.unit))+'</p><p class="mini">Total gestiuni: '+esc(display(x.available_total,x.unit))+' · Lipsă total '+esc(display(x.shortfall_total,x.unit))+'</p>'+(x.levels.length?'<details><summary class="mini">Comparația în fiecare gestiune</summary>'+x.levels.map(l=>'<p class="mini">'+esc(l.location_name)+': disponibil '+esc(display(l.available,x.unit))+' · dacă se folosește numai această gestiune, lipsă '+esc(display(l.shortfall,x.unit))+'</p>').join('')+'</details>':'<p class="mini">Nicio gestiune definită.</p>')+'</div></div>').join('')+'</div>';
 return panel('Necesar calculat · '+result.recipe.title,result.location_name?'Gestiune selectată: '+result.location_name:'Totalul gestiunilor, fără transferuri automate.','<div class="section"><p class="notice">'+esc(out.name)+' · '+esc(display(out.quantity,out.unit))+' rezultat planificat. '+(result.sufficient_selected?'Cantitățile înregistrate acoperă necesarul în selecția aleasă.': 'Există materiale insuficiente în selecția aleasă.')+' Simularea este un instantaneu, nu rezervă sau consumă stoc și nu certifică producția.</p>'+cards+'<p class="mini">Câte un singur nivel de rețetă; nu descompunem materiale în subrețete și nu calculăm costuri.</p></div>'+list,'recipe-result');
}
function historyHTML(st){if(!st.history)return '';const {data,history}=st;return panel('Istoric rețetă · '+history.title,'Versiuni păstrate pentru control intern.','<div class="section">'+action('close-history','Închide istoricul')+'</div><div class="task-list">'+history.versions.map(v=>{const r=v.snapshot;return '<div class="task-row"><div class="task-main"><span class="pill '+(r.archived_at?'amber':'')+'">Versiunea '+v.version_no+(r.archived_at?' · Arhivată':'')+'</span><h3>'+esc(r.title)+'</h3><p class="mini">'+esc(v.changed_at)+' · Rezultat '+esc(productLabel(data,r.output_product_id))+' · '+esc(display(r.output_quantity,product(data,r.output_product_id)?.unit))+'</p>'+(v.reason?'<p class="mini">Motiv: '+esc(v.reason)+'</p>':'')+recipeLines(r,data)+'</div></div>'}).join('')+'</div>','recipe-history');}
export function stockRecipesHTML(clients,st){
 const filter='<form id="recipe-filter-form" class="section">'+select('client','Firmă',[['','Alege firma'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])],st.client)+'<button class="btn" '+(!clients.length||st.loading?'disabled':'')+'>Actualizează rețetele</button></form>';
 const intro=panel('Rețete și necesar de materiale','Planificare internă, pe baza articolelor și gestiunilor existente.',filter+'<div class="section"><p class="notice">Definește un rezultat și materialele unui lot, apoi verifică necesarul pentru mai multe loturi. Nu se înregistrează producție, consum sau transfer; nu se calculează cost, TVA ori document contabil.</p></div>');
 if(st.loading)return intro+panel('Se încarcă…','','<p class="section mini" role="status">Se verifică registrul de stoc.</p>');
 if(st.error)return intro+panel('Date indisponibile','','<p class="section error" role="alert">'+esc(st.error)+'</p>');
 if(!st.data)return intro;
 const d=st.data,canCreate=d.products.length>=2&&d.recipes.length<d.limits.recipes,active=d.recipes.filter(r=>!r.archived_at).length;
 const body='<div class="section"><div class="monthly-stats"><div><b>'+active+'</b><span>Rețete active</span></div><div><b>'+d.products.length+'</b><span>Articole existente</span></div><div><b>'+d.locations.length+'</b><span>Gestiuni</span></div></div>'+action('new','Rețetă nouă',!canCreate)+(d.products.length<2?'<p class="mini">Pentru o rețetă sunt necesare cel puțin două articole diferite.</p><button type="button" class="btn secondary" data-act="nav:stock-work">Deschide registrul de stoc</button>':d.recipes.length>=d.limits.recipes?'<p class="mini">Limita include rețetele arhivate; nu se șterge istoricul.</p>':'')+'</div><div class="task-list">'+d.recipes.map((r,i)=>recipeRow(r,d,i)).join('')+(!d.recipes.length?'<p class="empty">Nu există rețete declarate pentru această firmă.</p>':'')+'</div>';
 return intro+panel('Rețete reutilizabile','Cantități pentru un singur lot, confirmate manual.',body)+editorHTML(st)+simulationHTML(st)+simulationResult(st.result)+historyHTML(st);
}
export function mountStockRecipes(root,{api,clients,notify=()=>{}}){
 let disposed=false,epoch=0,serial=0,st={client:'',data:null,editor:null,simulation:null,result:null,history:null,loading:false,error:''},saving=false;
 const live=()=>!disposed&&root.isConnected,draw=()=>{if(live()){root.innerHTML=stockRecipesHTML(clients,st);presentCommerceWorkflow(root,'stock-recipes',{phase:!st.data?1:st.history||st.result?3:2,context:'#recipe-filter-form',focus:st.editor?['#recipe-edit-form']:st.simulation||st.result?['#recipe-simulate-form','#recipe-result']:st.history?['#recipe-history']:[],fold:['[data-stock-recipes=new]'],primary:!st.data?'#recipe-filter-form button':st.editor?'#recipe-edit-form button.btn:not([data-stock-recipes])':st.simulation?'#recipe-simulate-form button.btn:not([data-stock-recipes])':'[data-stock-recipes=new]'})}},scroll=id=>root.querySelector('#'+id)?.scrollIntoView({block:'start'});
 async function load(client){
  const n=++epoch;++serial;st={client,data:null,editor:null,simulation:null,result:null,history:null,loading:!!client,error:''};draw();if(!client)return;
  try{const data=await api('/stock-recipes?'+new URLSearchParams({client}));if(!live()||n!==epoch)return;st.data=data;st.loading=false;draw();}catch(e){if(live()&&n===epoch){st.loading=false;st.error=e.message||'Registrul nu este disponibil.';draw()}}
 }
 const capture=f=>{const d=new FormData(f);return {title:String(d.get('title')||''),output_product_id:String(d.get('output_product_id')||''),output_quantity:String(d.get('output_quantity')||''),inputs:d.getAll('material_product').map((product_id,i)=>({product_id:String(product_id),quantity:String(d.getAll('material_quantity')[i]||'')})),reason:String(d.get('reason')||'')}};
 const formBusy=(f,on)=>[...f.elements].forEach(x=>x.disabled=on);
 const submit=async e=>{
  const f=e.target;if(f.id==='recipe-filter-form'){e.preventDefault();if(!saving)void load(String(new FormData(f).get('client')||''));return;}
  if(f.id==='recipe-edit-form'&&st.editor&&st.data&&!saving){
   e.preventDefault();const n=epoch,editor=st.editor,v=new FormData(f),err=f.querySelector('[data-recipe-error]');err.textContent='';let path='/stock-recipes',method='POST',payload;
   try{
    if(v.get('confirm')!=='on')throw Error('Confirmă salvarea.');
    if(editor.kind==='archive'){path+='/'+editor.recipe.id+'/archive';payload={revision:editor.recipe.revision,reason:String(v.get('reason')||''),confirm:true};}
    else{const d=capture(f);if(!d.title.trim()||!d.output_product_id||quantityMilli(d.output_quantity)<=0||!d.inputs.length||d.inputs.some(x=>!x.product_id||quantityMilli(x.quantity)<=0)||new Set([d.output_product_id,...d.inputs.map(x=>x.product_id)]).size!==d.inputs.length+1)throw Error('Completează cantități pozitive și articole distincte.');
     payload={title:d.title,output_product_id:d.output_product_id,output_quantity:d.output_quantity,inputs:d.inputs,confirm:true};
     if(editor.recipe){path+='/'+editor.recipe.id;method='PATCH';payload.revision=editor.recipe.revision;payload.reason=d.reason}else payload.client=st.client;
    }
    saving=true;formBusy(f,true);await api(path,{method,body:JSON.stringify(payload)});if(live()&&n===epoch){notify('Rețeta a fost salvată. Nicio mișcare de stoc.');await load(st.client);}
   }catch(e){if(live()&&n===epoch&&f.isConnected)err.textContent=e.message||'Salvarea nu a reușit.'}finally{saving=false;if(f.isConnected)formBusy(f,false)}
   return;
  }
  if(f.id==='recipe-simulate-form'&&st.simulation&&st.data&&!saving){
   e.preventDefault();const n=epoch,token=++serial,v=new FormData(f),err=f.querySelector('[data-recipe-error]');err.textContent='';const recipe=st.data.recipes.find(x=>x.id===st.simulation.recipe_id&&!x.archived_at),batches=String(v.get('batches')||''),location=String(v.get('location')||'');
   if(!recipe||!/^[1-9]\d{0,3}$/.test(batches)||Number(batches)>st.data.limits.batches){err.textContent='Alege un număr întreg de 1–1.000 loturi.';return}
   st.simulation={recipe_id:recipe.id,batches,location};st.result=null;root.querySelector('#recipe-result')?.remove();formBusy(f,true);
   try{const result=await api('/stock-recipes/simulate?'+new URLSearchParams({client:st.client,recipe:recipe.id,revision:recipe.revision,batches,location}));if(live()&&n===epoch&&token===serial){st.result=result;draw();scroll('recipe-result')}}
   catch(e){if(live()&&n===epoch&&token===serial&&f.isConnected)err.textContent=e.message||'Simularea nu a reușit.'}finally{if(f.isConnected)formBusy(f,false)}
  }
 };
 const click=async e=>{
  const b=e.target.closest('[data-stock-recipes]');if(!b||!root.contains(b)||b.disabled||!live()||!st.data||saving)return;
  const [act,index]=b.dataset.stockRecipes.split(':'),r=st.data.recipes[Number(index)];
  if(act==='new'){st.editor={kind:'recipe',recipe:null,draft:blankDraft()};st.history=null;draw();scroll('recipe-editor');return}
  if(act==='edit'&&r&&!r.archived_at){st.editor={kind:'recipe',recipe:r,draft:draftFrom(r)};st.history=null;draw();scroll('recipe-editor');return}
  if(act==='archive'&&r&&!r.archived_at){st.editor={kind:'archive',recipe:r,draft:{reason:''}};st.history=null;draw();scroll('recipe-editor');return}
  if(act==='close-editor'){st.editor=null;draw();return}
  if((act==='add-line'||act==='remove-line')&&st.editor?.kind==='recipe'){
   const f=root.querySelector('#recipe-edit-form');if(!f)return;const d=capture(f);
   if(act==='add-line'&&d.inputs.length<st.data.limits.lines)d.inputs.push({product_id:'',quantity:''});else if(act==='remove-line'&&d.inputs.length>1)d.inputs.splice(Number(index),1);
   st.editor.draft=d;draw();return;
  }
  if(act==='simulate'&&r&&!r.archived_at){++serial;st.simulation={recipe_id:r.id,batches:'1',location:''};st.result=null;draw();scroll('recipe-simulation');return}
  if(act==='close-simulation'){++serial;st.simulation=null;st.result=null;draw();return}
  if(act==='close-history'){st.history=null;draw();return}
  if(act==='history'&&r){const n=epoch,token=++serial;b.disabled=true;try{const h=await api('/stock-recipes/'+r.id+'/history');if(live()&&n===epoch&&token===serial){st.history={...h,title:r.title};draw();scroll('recipe-history')}}catch(e){if(live()&&n===epoch)notify(e.message)}finally{if(b.isConnected)b.disabled=false}}
 };
 root.addEventListener('submit',submit);root.addEventListener('click',click);void load(st.client);
 return ()=>{disposed=true;++epoch;++serial;root.removeEventListener('submit',submit);root.removeEventListener('click',click)};
}
