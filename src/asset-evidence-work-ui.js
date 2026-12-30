import {presentCommerceWorkflow} from './commerce-workflow-ui.js';
// Private observations only, never modifies the asset register.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fixed=(n,d)=>Number.isSafeInteger(n)?Math.floor(n/10**d)+','+String(n%10**d).padStart(d,'0'):'—';
const q=(n)=>Number.isSafeInteger(n)?n+' km':'—';
const L=n=>fixed(n,3)+' l';
const button=(act,label,disabled=false)=>'<button class="btn secondary small" type="button" data-asset-evidence-act="'+esc(act)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const field=(name,label,value='',type='text',attrs='')=>'<div class="field"><label>'+esc(label)+'<input name="'+esc(name)+'" type="'+type+'" value="'+esc(value)+'" '+attrs+'></label></div>';
const select=(name,label,choices,value='',required=true)=>'<div class="field"><label>'+esc(label)+'<select name="'+esc(name)+'" '+(required?'required':'')+'>'+choices.map(([k,v])=>'<option value="'+esc(k)+'"'+(String(k)===String(value)?' selected':'')+'>'+esc(v)+'</option>').join('')+'</select></label></div>';
const panel=(title,content)=>'<section class="panel"><header class="panelhead"><h2>'+esc(title)+'</h2></header><div class="section">'+content+'</div></section>';
const typeLabels={custody:['Predări și responsabilități bunuri','Istoric declarat al locului și responsabilității. Nu modifică fișa bunului, dreptul de proprietate sau custodia juridică. Folosește etichete de rol, nu date personale.'],vehicle:['Kilometraj și combustibil','Observații interne de kilometraj și litri consumați declarați. Nu este foaie de parcurs, calcul fiscal, dovadă de deductibilitate sau plată.']};
const form=(type,content,confirmation)=>'<form data-ae-form="'+esc(type)+'">'+content+'<label class="ae-confirm"><input type="checkbox" name="confirm" required>'+esc(confirmation)+'</label><p class="error" data-ae-error role="alert"></p><div class="ae-actions"><button class="btn">Salvează observația</button>'+button('close','Renunță')+'</div></form>';
const itemName=a=>a.code+' · '+a.name+(a.archived_at?' · Arhivat':'');
function history(d,mode){
 const reversals=new Set(d.entries.filter(x=>x.reversal_of).map(x=>x.reversal_of)),active=d.entries.filter(x=>!x.reversal_of&&!reversals.has(x.id));
 return d.entries.length?'<div class="ae-grid">'+d.entries.slice().reverse().map(e=>{
 const reversed=reversals.has(e.id),status=e.reversal_of?'Corecție păstrată':reversed?'Observație corectată':'Observație activă';
 const canReverse=!d.asset.archived_at&&!reversed&&!e.reversal_of&&(mode==='vehicle'||active.at(-1)?.id===e.id)&&d.entries.length<d.limit;
 return '<article class="ae-card"><span class="pill '+(e.reversal_of||reversed?'amber':'')+'">'+esc(status)+'</span><h3>'+esc(e.observed_on)+'</h3><p class="mini">'+esc(e.reference)+'</p>'+(mode==='custody'?'<p><b>De la:</b> '+esc(e.from_location)+' · '+esc(e.from_custody)+'</p><p><b>La:</b> '+esc(e.to_location)+' · '+esc(e.to_custody)+'</p>':'<p>'+esc(q(e.start_km))+' → '+esc(q(e.end_km))+'</p><p>Diferență: '+esc(q(e.end_km-e.start_km))+' · Litri declarați: '+esc(e.liters_milli==null?'Necunoscuți':L(e.liters_milli))+'</p>')+(e.document_id?'<p class="mini">'+(e.source_available?'Sursă verificată în evidență':'Sursă indisponibilă sau neverificată acum')+'</p>':'<p class="mini">Referință manuală, fără document asociat.</p>')+(e.reason?'<p class="ae-note">Motiv: '+esc(e.reason)+'</p>':'')+'<p class="mini">Înregistrare '+esc(e.created_at)+'</p>'+(canReverse?button('reverse:'+e.ordinal,'Corectează observația'):'')+'</article>'
 }).join('')+'</div>':'<p class="empty">Nu există observații declarate pentru acest bun.</p>';
}
export function assetEvidenceHTML(clients,st){
 const mode=st.mode,d=st.data,labels=typeLabels[mode]||typeLabels.custody;
 let html=panel(labels[0],'<p class="notice">'+esc(labels[1])+'</p><form data-ae-form="filter"><div class="ae-fields">'+select('client','Firmă',[['','Alege firma'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])],st.client)+(d?select('asset','Bun',[['','Alege bunul'],...d.assets.map(a=>[a.id,itemName(a)])],st.asset,false):'')+'</div><button class="btn" '+(st.loading?'disabled':'')+'>Actualizează</button></form>');
 if(st.loading)html+=panel('Se încarcă…','<p role="status">Se citește istoricul privat.</p>');
 if(st.error)html+=panel('Date indisponibile','<p class="error" role="alert">'+esc(st.error)+'</p>');
 if(!d||!d.asset)return '<div class="asset-evidence-work">'+html+(d&&!d.assets.length?panel('Nu există bunuri eligibile', '<p class="mini">Adaugă mai întâi bunul în registrul Bunuri și vehicule.</p>'):'')+'</div>';
 const a=d.asset,s=d.summary,writable=!a.archived_at&&d.entries.length<d.limit;
 let summary='<h3>'+esc(itemName(a))+'</h3><p class="mini">Loc în fișa bunului: '+esc(a.location||'Nedeclarat')+' · Istoricul de mai jos nu actualizează fișa.</p>';
 if(mode==='custody')summary+='<div class="ae-grid"><article class="ae-card"><b>Ultima stare declarată</b><p>'+esc(s.location||'Nedeclarată')+'</p><p>'+esc(s.custody||'Rol nedeclarat')+'</p><p class="mini">'+esc(s.date||'Fără predări active')+'</p></article></div>';
 else summary+='<div class="ae-grid"><article class="ae-card"><b>'+esc(q(s.distance_km))+'</b><p>Distanță din intervale active</p></article><article class="ae-card"><b>'+esc(L(s.liters_milli))+'</b><p>Litri declarați cunoscuți</p><p class="mini">'+esc(s.unknown_fuel)+' observații fără litri</p></article><article class="ae-card"><b>'+esc(s.rate_hundredths==null?'Nedisponibil':fixed(s.rate_hundredths,2)+' l / 100 km')+'</b><p>Raport estimativ doar pe observațiile complete</p><p class="mini">'+esc(s.gaps)+' goluri între intervale. Raportul nu este calculat dacă lipsesc litri, există goluri sau nu există distanță.</p></article></div>';
 html+=panel('Rezumat privat',summary+'<div class="ae-actions">'+button('new',mode==='custody'?'Predare nouă':'Observație nouă',!writable)+'</div>'+(a.archived_at?'<p class="notice">Bun arhivat: istoric doar pentru consultare.</p>':!writable?'<p class="notice">Limita istoricului a fost atinsă.</p>':''));
 if(st.editor?.type==='record'){
 let fields='<div class="ae-fields">'+field('observed_on','Data observată',d.today,'date','required max="'+esc(d.today)+'"')+field('reference','Referință declarată','','text','maxlength="120" required');
 if(mode==='custody')fields+=field('from_location','Loc anterior declarat',s.location||'','text','maxlength="100" required')+field('from_custody','Rol anterior declarat (fără nume personale)',s.custody||'','text','maxlength="100" required')+field('to_location','Loc după predare','','text','maxlength="100" required')+field('to_custody','Rol după predare (fără nume personale)','','text','maxlength="100" required');
 else fields+=field('start_km','Kilometraj inițial (km întregi)','','text','required maxlength="7" inputmode="numeric"')+field('end_km','Kilometraj final (km întregi)','','text','required maxlength="7" inputmode="numeric"')+field('liters','Litri consumați declarați (opțional, max. 3 zecimale)','','text','maxlength="10" inputmode="decimal"');
 fields+=select('document_id','Document verificat din firmă (opțional)',[['','Numai referința manuală'],...d.documents.map(x=>[x.id,x.name])],'',false)+'</div>';
 fields+='<p class="mini">'+(d.documents_truncated?'Lista documentelor este limitată la 100 originale recente. ':'')+(mode==='custody'?'Prima stare este declarată manual și nu este dedusă din fișa bunului. Predările următoare trebuie să continue ultima stare activă.':'Dacă litrii consumați pentru interval nu sunt cunoscuți, lasă câmpul gol; 0 înseamnă valoare explicit cunoscută. Nu introduce litri alimentați ca litri consumați fără verificare.')+'</p>';
 html+=panel(mode==='custody'?'Predare privată':'Observație kilometraj',form('record',fields,'Confirm observația manuală. Nu modifică bunul, contabilitatea sau documentele fiscale.'));
 }else if(st.editor?.type==='reverse')html+=panel('Corecție cu istoric',form('reverse',field('reason','Motivul explicit al corecției','','text','required maxlength="180"'),'Confirm corecția; observația inițială rămâne în istoric.'));
 html+=panel('Istoric observații',history(d,mode));
 return '<div class="asset-evidence-work">'+html+'</div>';
}
export function mountAssetEvidenceWork(root,{api,post,clients=[],notify=()=>{},mode='custody'}){
 const st={mode:mode==='vehicle'?'vehicle':'custody',client:'',asset:'',data:null,editor:null,error:'',loading:false};
 const path='/asset-evidence-work';let seq=0,alive=true,busy=false;
 const live=n=>alive&&root.isConnected&&seq===n,draw=()=>{if(alive&&root.isConnected){root.innerHTML=assetEvidenceHTML(clients,st);presentCommerceWorkflow(root,mode==='vehicle'?'vehicle-fuel':'asset-custody',{phase:!st.data?.asset?1:st.editor?.type==='reverse'?3:2,context:'[data-ae-form=filter]',focus:st.editor?['[data-ae-form='+st.editor.type+']']:[],fold:['[data-asset-evidence-act=new]','[data-asset-evidence-act^=reverse]'],primary:st.editor?'[data-ae-form='+st.editor.type+'] button.btn:not([data-asset-evidence-act])':st.data?.asset?'[data-asset-evidence-act=new]':'[data-ae-form=filter] button'})}};
 const url=()=>path+'?client='+encodeURIComponent(st.client)+'&asset='+encodeURIComponent(st.asset)+'&mode='+st.mode;
 async function load(client,asset){const token=++seq;st.client=client;st.asset=asset;st.editor=null;st.error='';st.data=null;st.loading=!!client;draw();if(!client)return;try{const d=await api(url());if(live(token))st.data=d}catch(e){if(live(token))st.error=e.message}finally{if(live(token)){st.loading=false;draw()}}}
 root.onchange=e=>{if(busy||!e.target.closest('[data-ae-form="filter"]'))return;if(e.target.name==='client')void load(e.target.value,'');if(e.target.name==='asset')void load(st.client,e.target.value)};
 root.onclick=e=>{const b=e.target.closest('[data-asset-evidence-act]');if(!b||busy||!root.contains(b)||!st.data?.asset)return;const [act,ordinal]=b.dataset.assetEvidenceAct.split(':');if(act==='close')st.editor=null;else if(act==='new')st.editor={type:'record'};else if(act==='reverse'){const row=st.data.entries.find(x=>x.ordinal===Number(ordinal));if(row)st.editor={type:'reverse',entry_id:row.id}}++seq;draw();root.querySelector('[data-ae-form="record"] input,[data-ae-form="reverse"] input')?.focus()};
 root.onsubmit=async e=>{const f=e.target,type=f.dataset.aeForm;if(!type)return;e.preventDefault();if(busy)return;const v=Object.fromEntries(new FormData(f));if(type==='filter')return load(v.client,v.asset||'');if(!v.confirm||!st.data?.asset)return;
 delete v.confirm;if(!v.document_id)delete v.document_id;
 const token=++seq,payload={...v,client:st.client,asset:st.asset,mode:st.mode,asset_revision:st.data.asset.revision,revision:st.data.revision,action:type,confirm:true};if(type==='reverse')payload.entry_id=st.editor.entry_id;
 busy=true;f.querySelectorAll('input,select,button').forEach(x=>x.disabled=true);try{await post(path,payload);if(!live(token))return;notify('Observație privată salvată.');await load(st.client,st.asset)}catch(x){if(live(token))f.querySelector('[data-ae-error]').textContent=x.message}finally{busy=false;if(f.isConnected)f.querySelectorAll('input,select,button').forEach(x=>x.disabled=false)}
 };
 draw();return ()=>{alive=false;++seq;root.onclick=null;root.onchange=null;root.onsubmit=null};
}
