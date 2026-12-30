import {presentCommerceWorkflow} from './commerce-workflow-ui.js';
import {COMMERCIAL_PLAN_CURRENCIES} from './commercial-plans-work.js';
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const exact=(n,d)=>Number.isSafeInteger(n)?Math.floor(n/10**d)+','+String(n%10**d).padStart(d,'0'):'—';
const money=(n,c)=>exact(n,2)+' '+c,qty=(n,u)=>exact(n,3)+' '+u;
const labels={orders:['Comenzi clienți · evidență privată','Evidență manuală, pe un articol per fișă, a comenzilor declarate și a cantităților îndeplinite. Nu rezervă stoc, nu livrează, nu facturează și nu transmite comenzi.'],prices:['Prețuri speciale și simulări','Prețuri declarate pe partener, articol, monedă și perioadă. Simulările nu modifică niciun catalog, document sau ciornă și nu calculează TVA.']};
const panel=(title,x)=>'<section class="panel"><header class="panelhead"><h2>'+esc(title)+'</h2></header><div class="section">'+x+'</div></section>';
const btn=(act,label,disabled=false)=>'<button type="button" class="btn '+(['new','fulfill','simulate'].includes(act)?'cp-primary':'secondary small')+'" data-commercial-plan-act="'+esc(act)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const field=(name,label,v='',type='text',attrs='')=>'<div class="field"><label>'+esc(label)+'<input name="'+esc(name)+'" type="'+type+'" value="'+esc(v)+'" '+attrs+'></label></div>';
const select=(name,label,list,v='',required=true)=>'<div class="field"><label>'+esc(label)+'<select name="'+esc(name)+'" '+(required?'required':'')+'>'+list.map(([k,x])=>'<option value="'+esc(k)+'"'+(String(k)===String(v)?' selected':'')+'>'+esc(x)+'</option>').join('')+'</select></label></div>';
const form=(type,content,confirmation,label='Salvează în evidență')=>'<form data-commercial-plan-form="'+esc(type)+'">'+content+'<label class="cp-confirm"><input type="checkbox" name="confirm" required>'+esc(confirmation)+'</label><p role="alert" class="error" data-cp-error></p><div class="cp-actions"><button class="btn">'+esc(label)+'</button>'+btn('close-editor','Renunță')+'</div></form>';
const cap=(a,b)=>'<dt>'+esc(a)+'</dt><dd>'+esc(b)+'</dd>';
const label=p=>p.product_name+' · '+p.sku+' · '+p.unit;
const discountLabel=p=>p.discount_kind==='bps'?exact(p.discount_value,2)+'% din totalul estimat':p.discount_kind==='fixed'?money(p.discount_value,p.currency)+' reducere fixă din total':'Fără reducere';
function card(p,i,mode,today){
 const order=mode==='orders';
 let status=p.archived?'Arhivată':order?(p.remaining_milli===0?'Cantitate declarată îndeplinită':p.due_on<today?'Data declarată depășită':'În evidență'):(today<p.valid_from?'Valabilitate viitoare':today>p.valid_until?'Valabilitate încheiată':'În perioada declarată');
 return '<article class="cp-card"><span class="pill '+(p.archived?'amber':'')+'">'+esc(status)+'</span><h3>'+esc(label(p))+'</h3><p>'+esc(p.partner)+' · '+esc(p.reference)+'</p><dl>'+cap('Preț unitar net declarat',money(p.unit_price_minor,p.currency))+(order?cap('Cantitate',qty(p.quantity_milli,p.unit))+cap('Net estimat',money(p.total_minor,p.currency))+cap('Data declarată',p.due_on)+cap('Îndeplinită declarat',qty(p.fulfilled_milli,p.unit))+cap('Rămasă',qty(p.remaining_milli,p.unit)):cap('Valabil de la',p.valid_from)+cap('Valabil până la',p.valid_until)+cap('Reducere',discountLabel(p)))+'</dl>'+(p.estimate_id?'<p class="mini">Context ciornă: '+esc(p.estimate_title)+' · '+(p.estimate_current?'Sursa coincide cu versiunea salvată':'Sursa s-a schimbat sau este arhivată')+'. Nu preluăm articole sau cantități.</p>':'')+btn('detail:'+i,order?'Istoric și îndeplinire':'Detalii și simulare')+'</article>';
}
function editCreate(d,mode){
 const order=mode==='orders';
 let fields='<div class="cp-fields">'+field('partner','Partener / client declarat','','text','maxlength="160" required')+field('reference','Referință manuală','','text','maxlength="100" required')+select('product_id','Articol existent',[['','Alege articolul'],...d.products.map(p=>[p.id,p.name+' · '+p.sku+' · '+p.unit])])+select('currency','Monedă',COMMERCIAL_PLAN_CURRENCIES.map(c=>[c,c]),'RON')+field('unit_price','Preț unitar net declarat (max. 2 zecimale)','','text','inputmode="decimal" maxlength="11" required');
 if(order)fields+=field('quantity','Cantitate (max. 3 zecimale)','','text','inputmode="decimal" maxlength="10" required')+field('due_on','Data îndeplinirii declarată','','date','required')+select('estimate_id','Ciornă comercială ca referință (opțional)',[['','Fără ciornă'],...d.estimates.map(x=>[x.id,x.title])],'',false);
 else fields+=field('valid_from','Valabil de la','','date','required')+field('valid_until','Valabil până la','','date','required')+select('discount_kind','Tip reducere',[['none','Fără reducere'],['bps','Procent în puncte de bază'],['fixed','Sumă fixă din total']],'none')+field('discount_value','Valoare reducere (vezi explicația)','','text','inputmode="decimal" maxlength="11"');
 fields+='</div><p class="mini">'+(order?'Unitatea este cea a articolului din registrul intern. O ciornă selectată este numai referință și nu determină cantitatea ori prețul.':'Puncte de bază: 100 = 1%, 10000 = 100%. Sumă fixă: în aceeași monedă, din totalul simulării, nu per unitate. Pentru „fără reducere” lasă valoarea goală. Intervalul este inclusiv; nu suprapune reguli active pentru același partener/articol/monedă.')+'</p>';
 return panel(order?'Comandă declarată':'Preț special declarat',form('create',fields,order?'Confirm evidența privată; nu transmit comanda și nu rezerv stoc.':'Confirm prețul privat; nu modific catalogul sau documentele existente.'));
}
function details(st){
 const {plan:p,events}=st.data.detail,order=st.mode==='orders',active=!p.archived&&p.event_count<st.data.limits.events;
 const rev=new Set(events.filter(e=>e.kind==='reverse').map(e=>e.reversal_of));
 let html='<p>'+esc(label(p))+' · '+esc(p.partner)+' · '+esc(p.reference)+'</p><div class="cp-actions">'+btn('close-detail','Închide detaliile')+(order?btn('fulfill','Declară cantitate îndeplinită',!active||p.remaining_milli===0):btn('simulate','Simulează cantitate',p.archived))+btn('archive','Arhivează planul',!active)+'</div>';
 if(order)html+='<p class="mini">Rămasă în evidență: '+esc(qty(p.remaining_milli,p.unit))+'. Aceste observații nu creează livrări sau stocuri.</p>';
 if(st.editor?.type==='fulfill')html+=form('fulfill','<h3>Cantitate îndeplinită observată</h3><div class="cp-fields">'+field('quantity','Cantitate îndeplinită acum','','text','maxlength="10" inputmode="decimal" required')+field('observed_on','Data observată',st.data.today,'date','required max="'+esc(st.data.today)+'"')+field('reference','Referință manuală','','text','maxlength="120" required')+'</div>','Confirm cantitatea observată efectiv; nu se realizează mișcări de stoc.');
 if(st.editor?.type==='archive'||st.editor?.type==='reverse')html+=form(st.editor.type,'<h3>'+esc(st.editor.type==='archive'?'Arhivează cu motiv':'Corectează cu istoric')+'</h3>'+field('reason','Motivul explicit','','text','maxlength="180" required'),'Confirm modificarea în evidență; istoricul rămâne disponibil.');
 if(st.editor?.type==='simulate')html+=form('simulate','<h3>Simulare preț special</h3><div class="cp-fields">'+field('quantity','Cantitate simulată','','text','maxlength="10" inputmode="decimal" required')+field('date','Data din valabilitate',st.data.today>=p.valid_from&&st.data.today<=p.valid_until?st.data.today:p.valid_from,'date','required min="'+esc(p.valid_from)+'" max="'+esc(p.valid_until)+'"')+'</div><p class="mini">'+esc(discountLabel(p))+' · '+esc(money(p.unit_price_minor,p.currency))+' / '+esc(p.unit)+'. Rotunjire la ban (jumătate în sus) pentru total, apoi reducere.</p>','Confirm calculul orientativ, fără TVA sau salvarea comercială.','Calculează');
 if(st.result){const r=st.result;html+='<article class="cp-card"><h3>Rezultat estimativ</h3><dl>'+cap('Data',r.date)+cap('Cantitate',qty(r.quantity_milli,r.unit))+cap('Total înainte de reducere',money(r.gross_minor,r.currency))+cap('Reducere',money(r.discount_minor,r.currency))+cap('Total după reducere, fără TVA',money(r.net_minor,r.currency))+'</dl><p class="notice">Nu reprezintă ofertă, preț facturat sau modificare de catalog.</p></article>'}
 html+='<h3>Istoric</h3>'+(events.length?'<div class="cp-grid">'+events.slice().reverse().map(e=>'<article class="cp-card"><span class="pill">'+esc(e.kind==='archive'?'Arhivare':e.kind==='reverse'?'Corecție':rev.has(e.id)?'Observație corectată':'Observație activă')+'</span><p>'+esc(e.created_at)+'</p>'+(e.kind==='fulfill'?'<p>'+esc(qty(e.quantity_milli,p.unit))+' · '+esc(e.observed_on)+' · '+esc(e.reference)+'</p>':'<p>'+esc(e.reason)+'</p>')+(e.kind==='fulfill'&&!rev.has(e.id)&&active?btn('reverse:'+e.ordinal,'Corectează observația'):'')+'</article>').join('')+'</div>':'<p class="empty">Fără observații ulterioare. Termenii inițiali sunt păstrați.</p>');
 return panel('Detaliu · '+p.reference,html);
}
export function commercialPlansHTML(clients,st){
 const [title,intro]=labels[st.mode]||labels.orders,d=st.data,order=st.mode==='orders';
 let html='<section class="cp-hero"><span class="cp-kicker">PLANIFICARE COMERCIALĂ · PRIVAT</span><h2>'+esc(title)+'</h2><p>'+esc(intro)+'</p></section>'+
 panel('1 · Alege firma','<form data-commercial-plan-form="filter">'+select('client','Firmă',[['','Alege firma'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])],st.client)+'<button class="btn" '+(st.loading?'disabled':'')+'>Actualizează evidența</button></form>');
 if(st.loading)html+=panel('Se încarcă…','<p role="status">Se citesc planurile private.</p>');
 if(st.error)html+=panel('Date indisponibile','<p role="alert" class="error">'+esc(st.error)+'</p>');
 if(!d)return '<div class="commercial-plans-work">'+html+'</div>';
 const active=d.plans.map((p,i)=>({p,i})).filter(x=>!x.p.archived),archived=d.plans.map((p,i)=>({p,i})).filter(x=>x.p.archived);
 html+='<section class="cp-next"><div><span class="cp-kicker">2 · PASUL URMĂTOR</span><h3>'+esc(order?'Consemnează o comandă':'Definește un preț special')+'</h3><p>'+esc(order?'Selectează articolul, partenerul și cantitatea declarată.':'Selectează articolul și intervalul de valabilitate.')+'</p>'+(!d.products.length?'<p class="cp-help">Adaugă mai întâi articole în registrul de stoc.</p>':'')+'</div><div class="cp-actions">'+(!d.products.length?'<button type="button" class="btn secondary" data-act="nav:stock-work">Deschide gestiunea stocurilor</button>':'')+btn('new',order?'Comandă nouă':'Preț special nou',!d.products.length||d.plans.length>=d.limits.plans)+'</div></section>';
 if(st.editor?.type==='create')html+=editCreate(d,st.mode);
 if(d.detail)html+=details(st);
 const grid=items=>'<div class="cp-grid">'+items.map(({p,i})=>card(p,i,st.mode,d.today)).join('')+'</div>';
 html+=panel('3 · Planuri declarate','<p class="cp-help">'+active.length+' active · '+archived.length+' arhivate · '+d.plans.length+' / '+d.limits.plans+' fișe</p>'+(active.length?grid(active):'<p class="empty">Nu există planuri active.</p>')+(archived.length?'<details class="cp-fold"><summary>Planuri arhivate · '+archived.length+'</summary>'+grid(archived)+'</details>':''));
 return '<div class="commercial-plans-work">'+html+'</div>';
}
export function mountCommercialPlansWork(root,{api,post,clients=[],notify=()=>{},mode='orders'}){
 const st={mode:mode==='prices'?'prices':'orders',client:'',data:null,editor:null,result:null,error:'',loading:false},path='/commercial-plans-work';
 let seq=0,alive=true,busy=false;const live=n=>alive&&root.isConnected&&seq===n,draw=()=>{if(alive&&root.isConnected){root.innerHTML=commercialPlansHTML(clients,st);presentCommerceWorkflow(root,st.mode==='orders'?'customer-orders':'partner-price-lists',{phase:!st.data?1:st.result||st.data.detail&&!st.editor?3:2,context:'[data-commercial-plan-form=filter]',focus:st.editor?['[data-commercial-plan-form='+st.editor.type+']']:st.data?.detail?['[data-commercial-plan-act=close-detail]']:[],fold:['[data-commercial-plan-act^=detail]'],primary:st.editor?'[data-commercial-plan-form='+st.editor.type+'] button.btn:not([data-commercial-plan-act])':st.data?.detail?(st.mode==='orders'?'[data-commercial-plan-act=fulfill]':'[data-commercial-plan-act=simulate]'):'[data-commercial-plan-act=new]'})}};
 async function load(client,plan=''){
  const token=++seq;st.client=client;st.data=null;st.editor=null;st.result=null;st.error='';st.loading=!!client;draw();if(!client)return;
  try{const d=await api(path+'?client='+encodeURIComponent(client)+'&mode='+st.mode+(plan?'&plan='+encodeURIComponent(plan):''));if(live(token))st.data=d}catch(e){if(live(token))st.error=e.message}finally{if(live(token)){st.loading=false;draw()}}
 }
 root.onchange=e=>{if(!busy&&e.target.name==='client'&&e.target.closest('[data-commercial-plan-form="filter"]'))void load(e.target.value)};
 root.onclick=e=>{const b=e.target.closest('[data-commercial-plan-act]');if(!b||busy||!root.contains(b)||!st.data)return;const [act,i]=b.dataset.commercialPlanAct.split(':');
 if(act==='detail'){const p=st.data.plans[Number(i)];if(p)void load(st.client,p.id);return}
 if(act==='close-detail'){void load(st.client);return}
 if(act==='close-editor'){st.editor=null;st.result=null}else if(act==='new'){st.editor={type:'create'};st.result=null}else if(act==='reverse'){const event=st.data.detail?.events.find(e=>e.ordinal===Number(i));if(event)st.editor={type:'reverse',entry_id:event.id}}else if(['fulfill','archive','simulate'].includes(act)){st.editor={type:act};st.result=null}
 ++seq;draw();root.querySelector('[data-commercial-plan-form="'+(st.editor?.type||'none')+'"] input:not([type=checkbox]),[data-commercial-plan-form="'+(st.editor?.type||'none')+'"] select')?.focus();
 };
 root.onsubmit=async e=>{const f=e.target,type=f.dataset.commercialPlanForm;if(!type)return;e.preventDefault();if(busy)return;const v=Object.fromEntries(new FormData(f));if(type==='filter')return load(v.client);if(!v.confirm)return;delete v.confirm;if(!v.estimate_id)delete v.estimate_id;
 const token=++seq,payload={...v,client:st.client,mode:st.mode,action:type,confirm:true},p=st.data?.detail?.plan;
 if(type!=='create'){if(!p)return;payload.plan=p.id;payload.revision=p.revision;if(type==='reverse')payload.entry_id=st.editor.entry_id}
 busy=true;f.querySelectorAll('input,select,button').forEach(x=>x.disabled=true);
 try{const r=await post(path,payload);if(!live(token))return;if(type==='simulate'){st.result=r.result;draw()}else{notify('Evidență privată salvată.');await load(st.client,type==='create'?r.id:p.id)}}catch(x){if(live(token)){const out=f.querySelector('[data-cp-error]');if(out)out.textContent=x.message}}finally{busy=false;if(f.isConnected)f.querySelectorAll('input,select,button').forEach(x=>x.disabled=false)}
 };
 draw();return ()=>{alive=false;++seq;root.onclick=null;root.onchange=null;root.onsubmit=null};
}
