import {presentCommerceWorkflow} from './commerce-workflow-ui.js';
// Private procurement records; no order transmission, stock movement or accounting posting.
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const exact=(n,d)=>Number.isSafeInteger(n)?(n<0?'−':'')+Math.floor(Math.abs(n)/10**d)+','+String(Math.abs(n)%10**d).padStart(d,'0'):'—';
export const procurementQuantity=n=>exact(n,3);
export const procurementMoney=n=>exact(n,2);
const q=(n,u)=>procurementQuantity(n)+(u?' '+u:'');
const money=(n,c)=>procurementMoney(n)+(c?' '+c:'');
const modes={
 quote:['Oferte de la furnizori','Compară prețuri declarate pentru același articol, aceeași cantitate, unitate și monedă. Nu cerem oferte furnizorilor.'],
 commitment:['Angajamente de achiziție','Notează intenții sau angajamente externe confirmate manual. Harvest nu lansează comenzi.'],
 receipt:['Recepții și diferențe','Înregistrează ce ai observat ca acceptat sau respins; nu este NIR și nu modifică stocul.'],
 match:['Verificare comandă · recepție · factură','Leagă explicit linii din facturi aprobate și verifică diferențele de cantitate și valoare netă. Nu certificăm factura sau plata.']
};
const btn=(act,label,disabled=false)=>'<button type="button" class="btn secondary small" data-proc-act="'+esc(act)+'" '+(disabled?'disabled':'')+'>'+esc(label)+'</button>';
const field=(name,label,value='',type='text',attrs='')=>'<div class="field"><label>'+esc(label)+'<input name="'+esc(name)+'" type="'+esc(type)+'" value="'+esc(value)+'" '+attrs+'></label></div>';
const select=(name,label,choices,value='')=>'<div class="field"><label>'+esc(label)+'<select name="'+esc(name)+'" required>'+choices.map(([id,label])=>'<option value="'+esc(id)+'"'+(String(id)===String(value)?' selected':'')+'>'+esc(label)+'</option>').join('')+'</select></label></div>';
const panel=(title,body)=>'<section class="panel"><header class="panelhead"><h2>'+esc(title)+'</h2></header><div class="section">'+body+'</div></section>';
const form=(type,content,confirmation)=>'<form data-proc-form="'+esc(type)+'">'+content+'<label class="proc-confirm"><input type="checkbox" name="confirm" required>'+esc(confirmation)+'</label><p role="alert" data-proc-error class="error"></p><div class="proc-actions"><button class="btn">Salvează în registrul privat</button>'+btn('close','Renunță')+'</div></form>';
const itemName=x=>x.product_name+' · '+x.sku;
const empty=label=>'<p class="empty">'+esc(label)+'</p>';
const rows=(list,render,none)=>list.length?'<div class="proc-grid">'+list.map(render).join('')+'</div>':empty(none);
const caption=(label,value)=>'<dt>'+esc(label)+'</dt><dd>'+esc(value)+'</dd>';
const status=(label)=>'<p class="proc-status">'+esc(label)+'</p>';
const currencies=['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN'].map(x=>[x,x]);
const amountFields=(d)=>field('quantity','Cantitate (max. 3 zecimale)',d?.quantity_milli!=null?procurementQuantity(d.quantity_milli):'','text','required maxlength="10" inputmode="decimal"')+field('unit_price','Preț unitar net declarat (max. 2 zecimale)',d?.unit_price_minor!=null?procurementMoney(d.unit_price_minor):'','text','required maxlength="11" inputmode="decimal"');
const products=(data)=>[['','Alege articolul'],...data.products.map(x=>[x.id,x.name+' · '+x.sku+' · '+x.unit])];
const terms=(data,d)=>select('product_id','Articol',products(data),d?.product_id)+field('supplier','Furnizor declarat',d?.supplier||'','text','maxlength="160" required')+field('reference','Referință externă',d?.reference||'','text','maxlength="100" required')+select('currency','Monedă',currencies,d?.currency||'RON')+amountFields(d);
function offerCard(o,i){
 return '<article class="proc-card">'+status(o.selected?'Folosită în angajament':o.expired?'Valabilitate depășită':'Ofertă în evidență')+'<h3>'+esc(itemName(o))+'</h3><p>'+esc(o.supplier)+' · '+esc(o.reference)+'</p><dl>'+caption('Cantitate',q(o.quantity_milli,o.unit))+caption('Preț net / unitate',money(o.unit_price_minor,o.currency))+caption('Total net estimat',money(o.total_minor,o.currency))+caption('Valabilă până la',o.valid_until)+'</dl>'+btn('offer:'+i,'Pregătește angajament',o.selected||o.expired)+'</article>';
}
function commitCard(c,i,mode){
 return '<article class="proc-card">'+status(c.state==='cancelled'?'Anulat':c.remaining_milli===0?'Cantitate acceptată integral':'În evidență')+'<h3>'+esc(itemName(c))+'</h3><p>'+esc(c.supplier)+' · '+esc(c.reference)+'</p><dl>'+caption('Cantitate declarată',q(c.quantity_milli,c.unit))+caption('Net estimat',money(c.total_minor,c.currency))+caption('Data așteptată',c.expected_on)+caption('Acceptată',q(c.accepted_milli,c.unit))+caption('Respinsă (observată)',q(c.rejected_milli,c.unit))+caption('Rămasă de acceptat',q(c.remaining_milli,c.unit))+caption('Facturată (linii asociate)',q(c.billed_milli,c.unit))+caption('Net asociat',money(c.billed_net_minor,c.currency))+'</dl>'+btn('detail:'+i,mode==='receipt'?'Recepții și diferențe':mode==='match'?'Verifică facturi':'Detalii și istoric')+'</article>';
}
function compareHTML(data,product){
 let offers=data.offers.filter(x=>!product||x.product_id===product),groups=new Map();
 for(const o of offers){const key=JSON.stringify([o.product_id,o.quantity_milli,o.unit,o.currency]);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(o)}
 return Array.from(groups.values(),g=>'<section class="proc-line"><h3>'+esc(itemName(g[0]))+' · '+esc(q(g[0].quantity_milli,g[0].unit))+' · '+esc(g[0].currency)+'</h3>'+rows(g.slice().sort((a,b)=>a.total_minor-b.total_minor).map(x=>({x,i:data.offers.indexOf(x)})),({x,i})=>offerCard(x,i),'')+'</section>').join('')||empty('Nu există oferte în selecție.');
}
export function procurementHTML(clients,st){
 const mode=modes[st.mode]||modes.quote,d=st.data;
 let html=panel(mode[0],'<p class="notice">'+esc(mode[1])+'</p><form data-proc-form="filter">'+select('client','Firmă',[['','Alege firma'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])],st.client)+'<div class="proc-actions"><button class="btn" '+(st.loading?'disabled':'')+'>Actualizează evidența</button></div></form><p class="mini">Date private de lucru, fără transmitere, plăți, rezervare sau postare contabilă.</p>');
 if(st.loading)return '<div class="procurement-work">'+html+panel('Se încarcă…','<p role="status">Se citesc datele firmei.</p>')+'</div>';
 if(st.error)html+=panel('Date indisponibile','<p role="alert" class="error">'+esc(st.error)+'</p>');
 if(!d)return '<div class="procurement-work">'+html+'</div>';
 const ed=st.editor;
 if(st.mode==='quote'){
 html+=panel('Comparație oferte', '<div class="proc-actions">'+btn('new-offer','Ofertă nouă',!d.products.length)+'</div><p class="mini">Ofertele sunt comparabile numai în grupurile cu același articol, cantitate, unitate și monedă; ordonarea după net nu recomandă un furnizor.</p>'+select('product-filter','Filtrează articol',[['','Toate articolele'],...products(d).slice(1)],st.product)+'<div>'+compareHTML(d,st.product)+'</div>');
 }else{
 html+=panel('Angajamente urmărite',(st.mode==='commitment'?'<div class="proc-actions">'+btn('new-commitment','Angajament nou',!d.products.length)+'</div>':'')+rows(d.commitments,(c)=>commitCard(c,d.commitments.indexOf(c),st.mode),'Nu există angajamente în evidență.'));
 }
 if(ed?.type==='offer'||ed?.type==='commitment'){
 const isOffer=ed.type==='offer',chosen=ed.offer;
 html+=panel(isOffer?'Ofertă declarată':'Angajament declarat',form(ed.type,'<div class="proc-fields">'+(chosen?'<p class="notice">Oferta selectată: '+esc(itemName(chosen))+' · '+esc(chosen.supplier)+' · '+esc(q(chosen.quantity_milli,chosen.unit))+' · '+esc(money(chosen.unit_price_minor,chosen.currency))+' / unitate. Termenii se preiau exact.</p>'+field('reference','Referință angajament',chosen.reference,'text','maxlength="100" required'):terms(d))+field(isOffer?'valid_until':'expected_on',isOffer?'Valabilă până la':'Data așteptată','','date','required')+'</div>',isOffer?'Confirm înregistrarea ofertei primite, exclusiv pentru comparație privată.':'Confirm evidența angajamentului privat; Harvest nu comandă și nu plătește.'));
 }
 if(st.detail)html+=detailHTML(st);
 return '<div class="procurement-work">'+html+'</div>';
}
function detailHTML(st){
 const {commitment:c,receipts,matches}=st.detail,open=c.state==='open',ed=st.editor;
 const header='<p class="mini">'+esc(itemName(c))+' · '+esc(c.supplier)+' · '+esc(c.reference)+'</p><div class="proc-actions">'+btn('close-detail','Închide detaliile')+btn('new-receipt','Adaugă recepție observată',!open)+btn('new-match','Asociază linie factură',!open)+btn('cancel','Anulează angajamentul',!open||receipts.some(x=>!x.reversed&&!x.reversal_of)||matches.some(x=>!x.reversed&&!x.reversal_of))+'</div>';
 let html=header;
 html+='<h3>Recepții observate</h3>'+rows(receipts,(r,i)=>'<article class="proc-card">'+status(r.reversal_of?'Corecție':r.reversed?'Corectată':'Observație activă')+'<h3>'+esc(r.reference||'Corecție')+'</h3><p>'+esc(r.date)+' · Acceptat '+esc(q(r.accepted_milli,c.unit))+' · Respins '+esc(q(r.rejected_milli,c.unit))+'</p>'+(r.document_id?'<p class="mini">Document asociat: '+esc(st.data.documents?.find(x=>x.id===r.document_id)?.number||'referință păstrată în dosar')+'</p>':'')+(r.reason?'<p class="proc-note">'+esc(r.reason)+'</p>':'')+btn('reverse-receipt:'+i,'Corectează observația',!open||r.reversed||!!r.reversal_of)+'</article>','Nicio recepție observată.');
 html+='<h3>Linii facturi asociate</h3>'+rows(matches,(r,i)=>'<article class="proc-card">'+status(r.reversal_of?'Corecție':r.reversed?'Corectată':r.net_minor!==r.expected_net_minor?'Diferență netă de verificat':'Netul declarat coincide')+'<h3>'+esc(r.number)+' · '+esc(r.date)+'</h3><p>'+esc(r.description)+'</p><dl>'+caption('Cantitate asociată',q(r.quantity_milli,c.unit))+caption('Net factură',money(r.net_minor,c.currency))+caption('Net așteptat',money(r.expected_net_minor,c.currency))+caption('Diferență netă',money(Number.isSafeInteger(r.net_minor)&&Number.isSafeInteger(r.expected_net_minor)?r.net_minor-r.expected_net_minor:null,c.currency))+'</dl>'+(r.reason?'<p class="proc-note">'+esc(r.reason)+'</p>':'')+btn('reverse-match:'+i,'Corectează asocierea',!open||r.reversed||!!r.reversal_of)+'</article>','Nicio linie de factură asociată.');
 const historyEnd=html.length;
 if(ed?.type==='receipt')html+=form('receipt','<h3>Recepție observată</h3><div class="proc-fields">'+field('reference','Referință actuală','','text','required maxlength="100"')+field('date','Data observată',st.data.today,'date','required')+field('accepted','Cantitate acceptată','0','text','inputmode="decimal" required maxlength="10"')+field('rejected','Cantitate respinsă','0','text','inputmode="decimal" required maxlength="10"')+'</div><div class="field"><label>Document sursă (opțional)<select name="document_id"><option value="">Numai referința manuală</option>'+((st.data.documents||[]).map(x=>'<option value="'+esc(x.id)+'">'+esc([x.name,x.number,x.document_date].filter(Boolean).join(' · '))+'</option>').join(''))+'</select></label></div><p class="mini">Documentele disponibile sunt din firma selectată, în limita listei recente. Cantități în '+esc(c.unit)+'. Cantitatea respinsă nu înseamnă comandă îndeplinită.</p>','Confirm observația manuală; nu este notă de intrare-recepție și nu modifică stocul.');
 if(ed?.type==='match'){
 html+='<h3>Asociază o linie de factură</h3><form data-proc-form="bill-period"><div class="proc-fields">'+field('period','Luna facturii',st.billPeriod,'month','required')+'</div><button class="btn secondary">Caută linii verificate</button></form>';
 if(st.billOverLimit)html+='<p class="notice warn">Lista este prea mare: verifică perioada sau limitele afișate. Nu presupunem că toate facturile sunt disponibile.</p>';
 if(st.billLines)html+=form('match','<p class="mini">Verifică manual identitatea furnizorului (inclusiv CUI dacă este disponibil), descrierea, unitatea, moneda și cantitatea. Nu asociem automat după denumire.</p>'+select('line','Linie factură verificată',[['','Alege linia'],...st.billLines.map((x,i)=>[String(i),x.number+' · '+x.date+' · '+x.supplier+(x.supplier_id?' · ID '+x.supplier_id:'')+' · '+x.description+' · '+q(x.quantity_milli,x.unit)+' · '+money(x.net_minor,x.currency)])]),'Confirm că linia selectată corespunde articolului și angajamentului; nu confirm fiscalitatea, plata sau stocul.');
 }
 if(ed?.type==='reverse'||ed?.type==='cancel')html+=form(ed.type,'<h3>'+esc(ed.type==='cancel'?'Anulare angajament':'Corecție cu istoric')+'</h3>'+field('reason','Motivul explicit','','text','maxlength="180" required'),'Confirm modificarea exclusiv în evidența privată, cu păstrarea istoricului.');
 if(ed&&html.length>historyEnd)html=header+html.slice(historyEnd)+'<details class="commerce-workflow-support"><summary>Recepții și facturi asociate · consultă evidența</summary><div class="section">'+html.slice(header.length,historyEnd)+'</div></details>';
 return panel('Detaliu angajament',html);
}
export function mountProcurementWork(root,{api,post,clients=[],notify=()=>{},mode='quote',navigate}){
 const st={mode:modes[mode]?mode:'quote',client:'',product:'',data:null,detail:null,editor:null,loading:false,error:'',billPeriod:'',billLines:null,billOverLimit:false};
 let seq=0,alive=true,busy=false;const live=n=>alive&&root.isConnected&&seq===n;
 const draw=()=>{if(alive&&root.isConnected){root.innerHTML=procurementHTML(clients,st);presentCommerceWorkflow(root,({quote:'supplier-quotes',commitment:'purchase-commitments',receipt:'purchase-receipts',match:'procurement-match'})[st.mode],{phase:!st.data?1:st.detail&&!st.editor?3:2,context:'[data-proc-form=filter]',focus:st.editor?['[data-proc-form='+st.editor.type+']','[data-proc-form=bill-period]']:st.detail?['[data-proc-act=close-detail]']:[],fold:['[data-proc-act=new-offer]','[data-proc-act=new-commitment]','[data-proc-act^=detail]'],primary:st.editor?'[data-proc-form='+st.editor.type+'] button.btn:not([data-proc-act])':st.detail?(st.mode==='match'?'[data-proc-act=new-match]':'[data-proc-act=new-receipt]'):st.mode==='quote'?'[data-proc-act=new-offer]':st.mode==='commitment'?'[data-proc-act=new-commitment]':'[data-proc-act^=detail]'})}};
 const path='/procurement-work',clientPath=()=>path+'?client='+encodeURIComponent(st.client);
 const reset=()=>{st.detail=null;st.editor=null;st.billLines=null;st.billPeriod='';st.billOverLimit=false};
 async function load(id){const token=++seq;st.client=id;st.data=null;st.error='';reset();st.loading=!!id;draw();if(!id)return;try{const d=await api(clientPath());if(!live(token))return;st.data=d;st.billPeriod=d.today.slice(0,7)}catch(e){if(live(token))st.error=e.message}finally{if(live(token)){st.loading=false;draw()}}}
 async function detail(id){const token=++seq;reset();st.error='';draw();try{const d=await api(path+'/'+encodeURIComponent(id));if(live(token)){st.detail=d;st.billPeriod=st.data.today.slice(0,7);draw()}}catch(e){if(live(token)){st.error=e.message;draw()}}}
 async function refreshAndDetail(id,token){const data=await api(clientPath());if(!live(token))return;st.data=data;reset();if(id){const d=await api(path+'/'+encodeURIComponent(id));if(!live(token))return;st.detail=d}st.billPeriod=data.today.slice(0,7);draw()}
 function editor(type,extra={}){++seq;st.editor={type,...extra};st.error='';st.billLines=null;draw();root.querySelector('[data-proc-form="'+type+'"] input:not([type=checkbox]),[data-proc-form="'+type+'"] select')?.focus()}
 root.onclick=e=>{const b=e.target.closest('[data-proc-act]');if(!b||busy||!root.contains(b))return;const [act,i]=b.dataset.procAct.split(':'),d=st.data;if(act==='close'){++seq;st.editor=null;draw()}else if(act==='close-detail'){++seq;reset();draw()}else if(act==='new-offer')editor('offer');else if(act==='new-commitment')editor('commitment');else if(act==='offer'){const o=d?.offers[Number(i)];if(o&&!o.expired&&!o.selected)editor('commitment',{offer:o})}else if(act==='detail'){const c=d?.commitments[Number(i)];if(c)void detail(c.id)}else if(act==='new-receipt')editor('receipt');else if(act==='new-match')editor('match');else if(act==='cancel')editor('cancel');else if(act==='reverse-receipt'||act==='reverse-match'){const kind=act==='reverse-receipt'?'receipt':'match',r=st.detail?.[kind==='receipt'?'receipts':'matches'][Number(i)];if(r&&!r.reversal_of&&!r.reversed)editor('reverse',{entry_kind:kind,entry_id:r.id})}};
 root.onchange=e=>{if(busy)return;if(e.target.name==='client'&&e.target.closest('[data-proc-form="filter"]')){st.product='';void load(e.target.value)}else if(e.target.name==='product-filter'){st.product=e.target.value;draw()}else if(e.target.name==='period'&&e.target.closest('[data-proc-form="bill-period"]')){++seq;st.billPeriod=e.target.value;st.billLines=null;st.billOverLimit=false;draw()}};
 root.onsubmit=async e=>{const f=e.target,type=f.dataset.procForm;if(!type)return;e.preventDefault();if(busy)return;const v=Object.fromEntries(new FormData(f));if(type==='filter'){st.product='';return load(v.client)}const token=++seq,ed=st.editor,c=st.detail?.commitment;
 if(type==='bill-period'){st.billPeriod=v.period;st.billLines=null;try{const d=await api(path+'/bill-lines?client='+encodeURIComponent(st.client)+'&period='+encodeURIComponent(v.period));if(live(token)){st.billLines=d.lines;st.billOverLimit=d.over_limit;draw()}}catch(x){if(live(token)){st.error=x.message;draw()}}return}
 if(!v.confirm)return;delete v.confirm;let endpoint=path,payload={...v,confirm:true},id=null;
 if(type==='offer'||type==='commitment'){endpoint+='/'+(type==='offer'?'offers':'commitments');payload.client=st.client;if(ed?.offer){const o=ed.offer;Object.assign(payload,{offer_id:o.id,product_id:o.product_id,supplier:o.supplier,currency:o.currency,quantity:procurementQuantity(o.quantity_milli),unit_price:procurementMoney(o.unit_price_minor)})}}
 else if(c){id=c.id;endpoint+='/'+encodeURIComponent(id)+'/'+({receipt:'receipts',match:'matches',reverse:'reverse',cancel:'cancel'}[type]);payload.revision=c.revision;if(type==='receipt'&&!payload.document_id)delete payload.document_id;
 if(type==='match'){const line=st.billLines?.[Number(v.line)];if(!line)return;payload={revision:c.revision,document_id:line.document_id,line_index:line.line_index,source_hash:line.source_hash,confirm:true}}
 if(type==='reverse')Object.assign(payload,{entry_kind:ed.entry_kind,entry_id:ed.entry_id})}else return;
 busy=true;f.querySelectorAll('button,input,select').forEach(el=>el.disabled=true);
 try{const result=await post(endpoint,payload);if(!live(token))return;notify('Evidență privată salvată.');await refreshAndDetail(id||(type==='commitment'?result.id:null),token)}catch(x){if(live(token)){const out=f.querySelector('[data-proc-error]');if(out&&f.isConnected)out.textContent=x.message;else{st.error=x.message;draw()}}}finally{busy=false;if(f.isConnected)f.querySelectorAll('button,input,select').forEach(el=>el.disabled=false)}
 };
 draw();return ()=>{alive=false;++seq;root.onclick=null;root.onsubmit=null;root.onchange=null};
}
