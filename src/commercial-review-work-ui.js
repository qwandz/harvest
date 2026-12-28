import {PROSPECT_STATES,normalizeProposal} from './commercial-review-work.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmt=n=>Number.isSafeInteger(n)?Math.floor(n/100)+','+String(n%100).padStart(2,'0'):'—';
const btn=(a,t,disabled=false)=>'<button type="button" class="btn secondary small" data-cr="'+esc(a)+'" '+(disabled?'disabled':'')+'>'+esc(t)+'</button>';
const input=(n,t,v='',type='text',attrs='')=>'<div class="field"><label>'+esc(t)+'<input name="'+esc(n)+'" value="'+esc(v)+'" type="'+type+'" '+attrs+'></label></div>';
const select=(n,t,opts,v='')=>'<div class="field"><label>'+esc(t)+'<select name="'+esc(n)+'">'+opts.map(([k,l])=>'<option value="'+esc(k)+'" '+(String(k)===String(v)?'selected':'')+'>'+esc(l)+'</option>').join('')+'</select></label></div>';
const panel=(title,inside)=>'<section class="panel commercial-review-panel"><div class="panelhead"><h2>'+esc(title)+'</h2></div><div class="section">'+inside+'</div></section>';
const states={new:'Inițială',followup:'Contact planificat',review:'În analiză',closed:'Încheiată intern'};
const blankline=()=>({document_id:'',amount:''});
function description(pay,r,clients){
 const d=r.data;
 if(pay)return '<h3>'+esc(d.reference)+' · '+esc(d.party)+' · ID '+esc(d.partner_key)+'</h3><p>Sumă propusă: <b>'+esc(fmt(d.total_minor)+' '+d.currency)+'</b> · Capturată '+esc(d.captured_on)+'</p>'+(r.source_stale?'<p class="notice">Sursa sau plățile s-au modificat ori nu pot fi verificate integral. Sumele sunt istorice; nu reprezintă un sold curent.</p>':'')+d.lines.map(l=>'<div class="task-row"><div class="task-main"><b>'+esc(l.number||l.id)+'</b> · '+esc(l.date)+'<p class="mini">Scadență urmărită '+esc(l.due)+' · Sumă rămasă la captură '+esc(fmt(l.remaining_minor)+' '+d.currency)+'</p><p>Propunere '+esc(fmt(l.proposed_minor)+' '+d.currency)+'</p></div></div>').join('');
 return '<h3>'+esc(d.label)+' · '+esc(d.reference)+'</h3><p>'+esc(states[d.status])+' · Data etapei '+esc(d.observed_date)+'</p><p class="mini">Context firmă existentă: '+esc(r.client_id?(r.client_name||clients.find(c=>c.id===r.client_id)?.name||'Firmă indisponibilă'):'Fără asociere')+'</p><p class="mini">Următor contact planificat manual: '+esc(d.next_contact_date||'Nespecificat')+'</p>'+(d.notes?'<p class="mini">'+esc(d.notes)+'</p>':'');
}
export function mountCommercialReviewWork(root,{api,clients,notify,mode}){
 const pay=mode==='payments',title=pay?'Propuneri de plată':'Relații prospective';
 const intro=pay?'Lot intern de verificare. Numai facturi urmărite eligibile de plătit, același furnizor și aceeași monedă. Nu inițiază transferuri, ordine de plată, export bancar sau achitare. Propunerile active exclud o factură din alte propuneri până la anulare.':'Fișe interne pentru posibile relații profesionale sau comerciale. Folosește denumiri de lucru și referințe generale, fără date personale sensibile, detalii de speță sau informații confidențiale. Nu confirmă conflicte de interese, nu creează clienți și nu contactează pe nimeni.';
 let disposed=false,epoch=0,client='',data=null,editor=null,history=null,loading=false,err='',busy=false;const endpoint='/commercial-review-work',alive=()=>!disposed&&root.isConnected;
 const firms=[['',pay?'Alege firma':'Toate fișele'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])];
 function render(){
  if(!alive())return;
  let html=panel(title,'<p class="notice">'+esc(intro)+'</p><form data-cr-filter>'+select('client','Firmă',firms,client)+'<button class="btn" '+(loading?'disabled':'')+'>Actualizează</button></form>'+(err?'<p role="alert" class="error">'+esc(err)+'</p>':'')+(loading?'<p role="status">Se încarcă…</p>':''));
  if(data){
   html+=panel('Fișe private',btn('new',pay?'Propunere nouă':'Adaugă relație',pay&&data.over_limit)+(data.over_limit?'<p class="notice">Sursa depășește limita; lista de facturi este indisponibilă. Nu se afișează selecții parțiale.</p>':'')+'<p class="mini">'+(pay?'Revizuită înseamnă doar verificare internă, nu aprobare bancară.':'Etapa este declarată manual, nu există automatizări de contact.')+'</p>'+(!data.records.length?'<p class="muted">Nu există fișe salvate.</p>':data.records.map((r,i)=>'<div class="task-row"><div class="task-main"><span class="pill '+(r.state==='cancelled'||r.source_stale?'amber':'')+'">'+(r.state==='cancelled'?'Anulată':r.state==='reviewed'?'Revizuită intern':pay?'Propunere':'Fișă activă')+'</span>'+description(pay,r,clients)+'</div><div class="task-controls">'+(r.state==='cancelled'?'':(pay?(r.state==='draft'?btn('review:'+i,'Marchează revizuită',r.source_stale):''):btn('edit:'+i,'Corectează'))+btn('cancel:'+i,'Anulează'))+btn('history:'+i,'Istoric')+'</div></div>').join('')));
   if(editor){
    const d=editor.draft,action=editor.action;let fields='';
    if(action==='create'||action==='edit'){
     if(pay){
      const group=editor.group===''?null:data.groups[Number(editor.group)],opts=[['','Alege furnizor și monedă'],...data.groups.map((g,i)=>[String(i),g.party+' · ID '+g.key+' · '+g.currency])];
      const docs=[['','Alege factura'],...(group?.documents||[]).map(x=>[x.id,(x.number||x.id)+' · '+x.date+' · rămas '+fmt(x.remaining_minor)+' '+group.currency])];
      fields=input('reference','Referință propunere',d.reference,'text','maxlength="120" required')+select('group','Furnizor și monedă',opts,editor.group)+d.lines.map((l,i)=>'<div class="line-row">'+select('line_document','Factură '+(i+1),docs,l.document_id)+input('line_amount','Sumă propusă',l.amount,'text','inputmode="decimal" required')+btn('remove:'+i,'Elimină')+'</div>').join('')+btn('add','Adaugă factură')+btn('preview','Verifică suma propusă')+(editor.preview?'<p class="notice" data-cr-preview>Total propus: '+esc(fmt(editor.preview.total_minor)+' '+editor.preview.currency)+'</p>':'')+'<p class="mini">Pentru fiecare factură, suma trebuie să fie pozitivă și să nu depășească suma rămasă.</p>';
     }else{
      fields=(action==='create'?select('context','Context firmă opțional',[['','Fără asociere'],...firms.slice(1)],editor.context):'')+input('label','Denumire de lucru',d.label,'text','maxlength="120" required')+input('reference','Referință internă',d.reference,'text','maxlength="100" required')+select('status','Etapă declarată',PROSPECT_STATES.map(s=>[s,states[s]]),d.status)+input('observed_date','Data etapei',d.observed_date,'date','max="'+data.today+'" required')+input('next_contact_date','Contact planificat (opțional)',d.next_contact_date,'date')+input('notes','Notă generică (opțional)',d.notes,'text','maxlength="500"');
     }
    }else fields='<p class="notice">'+(action==='review'?'Marchează verificarea internă; nicio plată nu este inițiată sau confirmată.':'Fișa rămâne în istoric. Anularea nu modifică plăți sau clienți.')+'</p>'+description(pay,editor.record,clients);
    const label=action==='review'?'Revizuiește':action==='cancel'?'Anulează fișa':action==='edit'?'Corectează fișa':'Fișă nouă';
    html+=panel(label,'<form data-cr-editor class="section">'+fields+(action!=='create'?input('reason','Motiv',editor.reason||'','text','maxlength="180" required'):'')+'<label class="flex mini"><input type="checkbox" name="confirm" required> Confirm operațiunea exclusiv internă, fără efect extern.</label><p class="error" role="alert">'+esc(editor.error||'')+'</p><div class="flex"><button class="btn" '+(busy?'disabled':'')+'>'+esc(action==='review'?'Confirm revizuirea':action==='cancel'?'Confirm anularea':'Salvează')+'</button>'+btn('close','Renunță')+'</div></form>');
   }
   if(history)html+=panel('Istoric fișă',btn('close-history','Închide')+history.map(v=>'<div class="task-row"><div class="task-main"><span class="pill">Versiune '+v.version_no+' · '+esc(v.snapshot.state==='cancelled'?'Anulată':v.snapshot.state==='reviewed'?'Revizuită intern':'Activă')+'</span><p class="mini">'+esc(v.changed_at)+' · '+esc(v.reason)+'</p>'+description(pay,v.snapshot,clients)+'</div></div>').join(''));
  }
  root.innerHTML=html;
 }
 async function load(){const key=++epoch;loading=true;err='';data=null;editor=null;history=null;render();try{if(client||!pay){const query=new URLSearchParams({mode});if(client)query.set('client',client);const out=await api(endpoint+'?'+query);if(alive()&&key===epoch)data=out}}catch(e){if(alive()&&key===epoch)err=e.message||'Registru indisponibil.'}finally{if(alive()&&key===epoch){loading=false;render()}}}
 function read(){const f=root.querySelector('[data-cr-editor]');if(!f||!editor)return;const values=new FormData(f);editor.reason=values.get('reason')||'';if(editor.action!=='create'&&editor.action!=='edit')return;
  const d=editor.draft;
  for(const k of Object.keys(d))if(k!=='lines')d[k]=values.get(k)||'';
  if(pay){editor.group=values.get('group')||'';d.lines=values.getAll('line_document').map((document_id,i)=>({document_id,amount:values.getAll('line_amount')[i]}))}
  else if(editor.action==='create')editor.context=values.get('context')||'';
 }
 function open(action,record=null){++epoch;editor={action,record,group:'',context:client,draft:pay?{reference:'',lines:[blankline()]}:(record?{...record.data,next_contact_date:record.data.next_contact_date||''}:{label:'',reference:'',status:'new',observed_date:data.today,next_contact_date:'',notes:''}),reason:''};history=null;render();root.querySelector('[data-cr-editor]')?.scrollIntoView({block:'nearest'});}
 const click=async e=>{const button=e.target.closest('[data-cr]');if(!button||busy||!data)return;const [a,i]=button.dataset.cr.split(':');if(a==='new')open('create');else if(['edit','review','cancel'].includes(a))open(a,data.records[Number(i)]);else if(a==='close'){++epoch;editor=null;render()}else if(a==='close-history'){++epoch;history=null;render()}else if(a==='history'){
  const key=++epoch;try{const out=await api(endpoint+'/'+data.records[Number(i)].id+'/history');if(alive()&&key===epoch){history=out.versions;render();}}catch(e){notify?.(e.message||'Istoric indisponibil.')}
 }else if(editor){read();editor.error='';editor.preview=null;if(a==='preview'&&pay){try{const byId=new Map(data.groups.flatMap(g=>g.documents.map(x=>[x.id,{...x,key:g.key,party:g.party,direction:g.direction,currency:g.currency}])));editor.preview=normalizeProposal(editor.draft,{byId,over_limit:data.over_limit},data.today)}catch(e){editor.error=e.message}}if(a==='add'&&editor.draft.lines.length<25)editor.draft.lines.push(blankline());if(a==='remove'&&editor.draft.lines.length>1)editor.draft.lines.splice(Number(i),1);render()}};
 const invalidate=e=>{if(!editor||busy||!e.target.closest('[data-cr-editor]')||e.target.name==='confirm')return;editor.preview=null;root.querySelector('[data-cr-preview]')?.remove();const confirm=root.querySelector('[data-cr-editor] [name=confirm]');if(confirm)confirm.checked=false;};
 const change=e=>{if(busy)return;if(e.target.name==='client'&&e.target.closest('[data-cr-filter]')){client=e.target.value;void load();return}if(!editor)return;invalidate(e);if(pay&&e.target.name==='group'){read();editor.draft.lines=[blankline()];render()}};
 const submit=async e=>{if(e.target.matches('[data-cr-filter]')){e.preventDefault();if(busy)return;client=new FormData(e.target).get('client');await load();return}
  if(!e.target.matches('[data-cr-editor]')||!editor)return;e.preventDefault();if(busy)return;read();if(!new FormData(e.target).get('confirm'))return;
  const key=epoch,r=editor.record,action=editor.action,body=action==='create'?{mode,client:pay?client:editor.context||null,data:editor.draft,confirm:true}:{revision:r.revision,reason:editor.reason,confirm:true,...(action==='edit'?{data:editor.draft}:{})};busy=true;editor.error='';render();
  try{await api(endpoint+(r?'/'+r.id+(['review','cancel'].includes(action)?'/'+action:''):''),{method:action==='edit'?'PATCH':'POST',body:JSON.stringify(body)});if(alive()&&key===epoch){notify?.('Fișă privată salvată.');await load()}}catch(e){if(alive()&&key===epoch&&editor){editor.error=e.message||'Salvare indisponibilă.';render()}}finally{busy=false;if(alive()&&key===epoch)render()}
 };
 root.addEventListener('click',click);root.addEventListener('submit',submit);root.addEventListener('change',change);root.addEventListener('input',invalidate);render();if(!pay)load();
 return()=>{disposed=true;epoch++;root.removeEventListener('click',click);root.removeEventListener('submit',submit);root.removeEventListener('change',change);root.removeEventListener('input',invalidate)};
}
