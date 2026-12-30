import {financeFlow,financeScope,financeEmpty,financeFold} from './finance-flow-ui.js';
import './annual-finance-ui.css';
const kinds={'opening-items-migration':'opening','annual-centre-budget':'budget','pfa-classified-evidence':'pfa'};
const currencies=['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN'];
const states={pending:'În lucru',reviewed:'Revizuită intern',cancelled:'Anulată'};
const sides={receivable:'De încasat',payable:'De plătit'},categories={activity:'Activitate declarată',transfer:'Transfer declarat',financing:'Finanțare declarată',personal:'Personal declarat',unclassified:'Neclasificat'},channels={cash:'Numerar',bank:'Bancă',other:'Alt canal'},directions={receipt:'Încasare',payment:'Plată'},statusNames={missing_control:'Lipsește controlul',zero_control:'Control zero, fără poziții',missing_items:'Lipsesc pozițiile',match:'Concordanță',difference:'Diferență'};
const titles={opening:'Solduri deschise la migrare',budget:'Buget pe mai multe luni · centru / proiect',pfa:'Încasări și plăți clasificate · PFA'};
const intros={opening:'Compară pozițiile deschise declarate din exportul vechi cu totaluri independente pe partener, sens și monedă. Nu importă facturi în contabilitate.',budget:'Planifică veniturile și cheltuielile pe 2–12 luni și compară cu valori actuale declarate. Nu generează note contabile.',pfa:'Pregătește dovezi interne clasificate pentru operațiuni în numerar, bancă și alte canale. Nu reprezintă registru statutar, venit impozabil ori cheltuială deductibilă.'};
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=n=>typeof n==='number'?(n<0?'−':'')+Math.floor(Math.abs(n)/100)+','+String(Math.abs(n)%100).padStart(2,'0'):'—';
const money=(n,c)=>num(n)+(typeof n==='number'?' '+c:'');
const raw=n=>typeof n==='number'?Math.floor(n/100)+'.'+String(n%100).padStart(2,'0'):'';
const opt=(k,v,s)=>'<option value="'+esc(k)+'"'+(String(k)===String(s)?' selected':'')+'>'+esc(v)+'</option>';
const choices=(items,v)=>items.map(x=>opt(x,x,v)).join('');
const input=(name,label,attrs='',v='')=>'<label class="field">'+esc(label)+'<input name="'+esc(name)+'" '+attrs+' value="'+esc(v)+'"></label>';
const select=(name,label,opts)=>'<label class="field">'+esc(label)+'<select name="'+esc(name)+'">'+opts+'</select></label>';
const named=(items,v)=>Object.entries(items).map(([k,x])=>opt(k,x,v)).join('');
const button=(action,label)=>'<button class="btn secondary small" type="button" data-af="'+esc(action)+'">'+esc(label)+'</button>';
const panel=(title,desc,body)=>'<section class="panel"><header class="panelhead"><div><h2>'+esc(title)+'</h2><p class="muted">'+esc(desc)+'</p></div></header><div class="section">'+body+'</div></section>';
const error='<p class="error" role="alert" data-af-error></p>';
const amountField=(n,l,v='',required=true)=>input(n,l,'inputmode="decimal" maxlength="13" '+(required?'required':''),v);
const rowTitle=(i,t)=>'<div class="af-row-title"><b>'+esc(t+' '+(i+1))+'</b>'+button('remove:'+i,'Elimină')+'</div>';
function groupDetail(s,k){
 const item=(name,value)=>'<div><b>'+esc(value)+'</b><span>'+esc(name)+'</span></div>';
 const metrics=(items)=>'<div class="af-metrics">'+items.join('')+'</div>';
 if(k==='opening')return '<p class="mini">Data migrării: '+esc(s.cutover)+' · export: '+esc(s.invoice_source)+' · control: '+esc(s.control_source)+'</p>'+metrics([item('Grupuri concordante',s.matched),item('Grupuri de clarificat',s.unresolved)])+s.comparison.map(x=>'<div class="af-summary"><h3>'+esc(x.party)+' · '+esc(sides[x.side])+' · '+esc(x.currency)+'</h3><span class="pill">'+esc(statusNames[x.status])+'</span><p>Poziții '+esc(money(x.items_minor,x.currency))+' · control '+esc(money(x.declared_minor,x.currency))+' · diferență '+esc(money(x.difference_minor,x.currency))+'</p></div>').join('');
 if(k==='budget')return '<p class="mini">'+esc(s.target_title)+' · '+esc(s.start)+' — '+esc(s.end)+' · sursă plan: '+esc(s.plan_source)+'</p>'+metrics([item('Venit plan',money(s.totals.plan_revenue,s.currency)),item('Cheltuieli plan',money(s.totals.plan_expense,s.currency)),item('Rezultat plan',money(s.totals.plan_net,s.currency)),item('Luni cu actual declarat',s.totals.complete+' / '+s.totals.expected),item('Rezultat actual (numai dacă complet)',money(s.totals.actual_net,s.currency)),item('Diferență netă',money(s.totals.net_difference,s.currency))])+s.months.map(x=>'<div class="af-summary"><h3>'+esc(x.month)+'</h3><p>Venit plan / actual: '+esc(money(x.plan_revenue,s.currency))+' / '+esc(money(x.actual_revenue,s.currency))+' · cheltuieli plan / actual: '+esc(money(x.plan_expense,s.currency))+' / '+esc(money(x.actual_expense,s.currency))+'</p><p class="mini">'+esc(x.actual_source?x.actual_source+' · la '+x.actual_on:'Actual necunoscut')+'</p></div>').join('');
 return '<p class="mini">'+esc(s.period)+' · sursă declarată: '+esc(s.source)+'</p>'+metrics([item('Poziții',s.lines.length),item('Neclasificate',s.unclassified),item('Originale asociate (metadata)',s.documents.length)])+s.summary.map(x=>'<div class="af-summary"><h3>'+esc(categories[x.category]+' · '+channels[x.channel]+' · '+x.currency)+'</h3><p>Încasări '+esc(money(x.receipts_minor,x.currency))+' · plăți '+esc(money(x.payments_minor,x.currency))+' · '+esc(x.count)+' poziții</p></div>').join('');
}
function blank(k,today){
 if(k==='opening')return {cutover:today,invoice_source:'',control_source:'',items:[{party:'',side:'receivable',currency:'RON',invoice:'',invoice_date:today,due:null,outstanding:''}],controls:[{party:'',side:'receivable',currency:'RON',balance:''}]};
 if(k==='budget'){const start=today.slice(0,4)+'-01';return {target_type:'',target_id:'',start,currency:'RON',plan_source:'',months:monthsFor(start,2,[])}}
 return {period:today.slice(0,7),source:'',lines:[{date:today,direction:'receipt',channel:'cash',category:'unclassified',currency:'RON',amount:'',reference:'',description:'',document_id:null}]};
}
function monthsFor(start,count,old){const [y,m]=start.split('-').map(Number);if(!y||m<1||m>12)return old;return Array.from({length:count},(_,i)=>{const n=y*12+m-1+i,month=Math.floor(n/12)+'-'+String(n%12+1).padStart(2,'0');return old.find(r=>r.month===month)||{month,plan_revenue:'',plan_expense:'',actual_revenue:null,actual_expense:null,actual_source:null,actual_on:null}})}
function toDraft(s,k){
 if(k==='opening')return {cutover:s.cutover,invoice_source:s.invoice_source,control_source:s.control_source,items:s.items.map(x=>({...x,outstanding:raw(x.outstanding)})),controls:s.controls.map(x=>({...x,balance:raw(x.balance)}))};
 if(k==='budget')return {target_type:s.target_type,target_id:s.target_id,start:s.start,currency:s.currency,plan_source:s.plan_source,months:s.months.map(({month,plan_revenue,plan_expense,actual_revenue,actual_expense,actual_source,actual_on})=>({month,plan_revenue:raw(plan_revenue),plan_expense:raw(plan_expense),actual_revenue:actual_revenue===null?null:raw(actual_revenue),actual_expense:actual_expense===null?null:raw(actual_expense),actual_source,actual_on}))};
 return {period:s.period,source:s.source,lines:s.lines.map(x=>({...x,amount:raw(x.amount)}))};
}

// Local spreadsheet paste: tab-delimited plain text, exact fixed column order,
// no file/network submission, no inferred dates, categories or tax treatment.
export function annualFinancePaste(text,group){
 const keys={
  items:['party','side','currency','invoice','invoice_date','due','outstanding'],
  controls:['party','side','currency','balance'],
  lines:['date','direction','channel','category','currency','amount','reference','description']
 }[group];if(!keys||typeof text!=='string'||text.length>50000)throw Error('Text prea mare sau tip nevalid.');
 let lines=text.replace(/\r\n/g,'\n').trimEnd().split('\n');
 const headers={items:['partener','sens','monedă','factură','data','scadență','rest'],controls:['partener','sens','monedă','sold'],lines:['data','sens','canal','categorie','monedă','sumă','referință','explicație']}[group];
 const header=lines[0]?.split('\t').map(x=>x.trim().toLocaleLowerCase('ro-RO')).join('|');
 if(header===keys.join('|')||header===headers.join('|'))lines=lines.slice(1);
 if(!lines.length||lines.length>100)throw Error('Lipește 1–100 rânduri separate prin tabulator.');
 return lines.map((line,i)=>{
  const cells=line.split('\t');if(cells.length!==keys.length)throw Error('Rândul '+(i+1)+' are alt număr de coloane.');
  const row=Object.fromEntries(keys.map((k,j)=>[k,cells[j].trim()]));
  const translate=(v,map)=>map[v.toLocaleLowerCase('ro-RO')]||v;
  if(group==='items'||group==='controls')row.side=translate(row.side,{'de încasat':'receivable','de plătit':'payable'});
  if(group==='items')row.due=row.due||null;
  if(group==='lines'){
   row.document_id=null;row.direction=translate(row.direction,{'încasare':'receipt','plată':'payment'});row.channel=translate(row.channel,{'numerar':'cash','bancă':'bank','alt canal':'other'});row.category=translate(row.category,{'activitate declarată':'activity','transfer declarat':'transfer','finanțare declarată':'financing','personal declarat':'personal','neclasificat':'unclassified'});
  }
  return row;
 });
}
function pasteBox(group,columns){
 return '<div class="af-paste"><label class="field">Lipește tabelul (opțional, coloane separate prin TAB)<textarea rows="3" data-af-paste="'+esc(group)+'" placeholder="'+esc(columns)+'"></textarea></label><p class="mini">'+esc(columns)+'</p>'+button('paste-'+group,'Înlocuiește rândurile din formular')+'</div>';
}
function editor(st,k){
 const d=st.draft,today=st.data.today,edit=!!st.edit;
 let content=input('sheet_ref','Referință fișă','required maxlength="120" '+(edit?'readonly':''),st.reference||'');
 if(k==='opening'){
  content+=input('cutover','Data migrării','type="date" required max="'+esc(today)+'" '+(edit?'readonly':''),d.cutover)+input('invoice_source','Referință export poziții deschise','required maxlength="160"',d.invoice_source)+input('control_source','Referință control solduri independent','required maxlength="160"',d.control_source);
  const section=(rows,isControl)=>rows.map((x,i)=>'<div class="af-row" data-af-group="'+(isControl?'controls':'items')+'" data-index="'+i+'"><div class="af-row-title"><b>'+esc((isControl?'Control ':'Factură ')+(i+1))+'</b>'+button('remove-'+(isControl?'controls':'items')+':'+i,'Elimină')+'</div><div class="af-grid">'+input('party','Cod / identificator partener','required maxlength="100"',x.party)+select('side','Sens',named(sides,x.side))+select('currency','Monedă',choices(currencies,x.currency))+(isControl?amountField('balance','Sold extern declarat',x.balance):input('invoice','Referință factură','required maxlength="100"',x.invoice)+input('invoice_date','Data facturii','type="date" required max="'+esc(today)+'"',x.invoice_date)+input('due','Scadență (opțional)','type="date"',x.due)+amountField('outstanding','Rest la migrare',x.outstanding))+'</div></div>').join('');
  content+='<h3>Poziții deschise</h3><p class="mini">Folosește identificatorul partenerului consecvent în ambele liste și restul neachitat, nu neapărat valoarea facturii.</p>'+pasteBox('items','Partener | Sens (De încasat/De plătit) | Monedă | Factură | Data | Scadență (sau gol) | Rest')+section(d.items,false)+button('add-items','Adaugă factură')+'<h3>Control solduri independent</h3>'+pasteBox('controls','Partener | Sens (De încasat/De plătit) | Monedă | Sold')+section(d.controls,true)+button('add-controls','Adaugă control');
 }else if(k==='budget'){
  content+=select('target','Centru de cost sau proiect',opt('','Alege obiectul',d.target_type+':'+d.target_id)+st.data.targets.map(x=>opt(x.type+':'+x.id,(x.type==='centre'?'Centru: ':'Proiect: ')+x.title,d.target_type+':'+d.target_id)).join(''))+input('start','Prima lună','type="month" required '+(edit?'readonly':''),d.start)+select('currency','Monedă',choices(currencies,d.currency))+input('count','Număr luni','type="number" min="2" max="12" required',d.months.length)+input('plan_source','Sursă plan declarată','required maxlength="160"',d.plan_source)+button('generate','Actualizează lunile')+'<p class="mini">Actualul poate rămâne necunoscut; completează ambele valori și sursa numai când sunt declarate.</p>';
  content+=d.months.map((x,i)=>'<div class="af-row" data-af-group="months" data-index="'+i+'"><div class="af-row-title"><b>'+esc(x.month)+'</b></div><div class="af-grid">'+amountField('plan_revenue','Venit planificat',x.plan_revenue)+amountField('plan_expense','Cheltuieli planificate',x.plan_expense)+amountField('actual_revenue','Venit actual',x.actual_revenue,false)+amountField('actual_expense','Cheltuieli actuale',x.actual_expense,false)+input('actual_source','Sursa actualului','maxlength="160"',x.actual_source)+input('actual_on','Actual declarat la','type="date" max="'+esc(today)+'"',x.actual_on)+'</div></div>').join('');
  if(st.data.targets_truncated)content+='<p class="notice">Lista obiectelor este limitată; nu se presupune că lista este completă.</p>';
  if(!st.data.targets.length)content+='<p class="notice">Creează întâi un centru de cost sau un proiect în Instrumente; nu există obiecte disponibile în această firmă.</p>';
 }else{
  content+=input('period','Luna','type="month" required max="'+esc(today.slice(0,7))+'" '+(edit?'readonly':''),d.period)+input('source','Sursă lunară declarată','required maxlength="160"',d.source);
  content+=pasteBox('lines','Data | Sens (Încasare/Plată) | Canal (Numerar/Bancă/Alt canal) | Categorie (Activitate declarată/Transfer declarat/Finanțare declarată/Personal declarat/Neclasificat) | Monedă | Sumă | Referință | Explicație')+d.lines.map((x,i)=>'<div class="af-row" data-af-group="lines" data-index="'+i+'">'+rowTitle(i,'Poziție').replace('remove:','remove-lines:')+'<div class="af-grid">'+input('date','Data','type="date" required max="'+esc(today)+'"',x.date)+select('direction','Sens',named(directions,x.direction))+select('channel','Canal',named(channels,x.channel))+select('category','Categorie internă (nu fiscală)',named(categories,x.category))+select('currency','Monedă',choices(currencies,x.currency))+amountField('amount','Sumă pozitivă',x.amount)+input('reference','Referință unică operațiune','required maxlength="100"',x.reference)+input('description','Explicație','required maxlength="160"',x.description)+select('document_id','Original asociat opțional',opt('','Fără original',x.document_id||'')+st.data.documents.map(v=>opt(v.id,v.name,x.document_id)).join(''))+'</div></div>').join('')+button('add-lines','Adaugă poziție');
  if(st.data.documents_truncated)content+='<p class="notice">Sunt disponibile ultimele 100 originale; referința manuală rămâne explicită.</p>';
 }
 if(edit)content+=input('reason','Motivul corecției','required maxlength="180"',st.reason||'');
 content+=error+'<div class="af-actions"><button class="btn">Previzualizează verificarea</button> '+(edit?button('new','Renunță la corecție'):'')+'</div>';
 return '<form id="af-editor">'+content+'</form>';
}
function collect(f,st,k){
 const val=(q)=>f.elements.namedItem(q)?.value??'',rows=(name)=>[...f.querySelectorAll('[data-af-group="'+name+'"]')].map((el,i)=>{const read=n=>el.querySelector('[name="'+n+'"]')?.value??'';if(name==='items')return {party:read('party'),side:read('side'),currency:read('currency'),invoice:read('invoice'),invoice_date:read('invoice_date'),due:read('due')||null,outstanding:read('outstanding')};if(name==='controls')return {party:read('party'),side:read('side'),currency:read('currency'),balance:read('balance')};if(name==='months')return {month:st.draft.months[i].month,plan_revenue:read('plan_revenue'),plan_expense:read('plan_expense'),actual_revenue:read('actual_revenue')||null,actual_expense:read('actual_expense')||null,actual_source:read('actual_source')||null,actual_on:read('actual_on')||null};return {date:read('date'),direction:read('direction'),channel:read('channel'),category:read('category'),currency:read('currency'),amount:read('amount'),reference:read('reference'),description:read('description'),document_id:read('document_id')||null};});
 st.reference=val('sheet_ref');st.reason=val('reason');
 if(k==='opening')return {cutover:val('cutover'),invoice_source:val('invoice_source'),control_source:val('control_source'),items:rows('items'),controls:rows('controls')};
 if(k==='budget'){const [target_type,target_id]=val('target').split(':');return {target_type,target_id,start:val('start'),currency:val('currency'),plan_source:val('plan_source'),months:rows('months')}}
 return {period:val('period'),source:val('source'),lines:rows('lines')};
}
const csvCell=v=>{let s=String(v??'');if(typeof v!=='number'&&(/^[\s\uFEFF]*[=+\-@]/.test(s)||/^[\t\r\n]/.test(s)))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'};
export function annualFinanceCSV(row){const s=row.snapshot,head=[['Fișă privată, fără efect contabil/fiscal',row.kind,row.reference,row.state],['Revizie',row.revision]];
 let rows;
 if(row.kind==='opening')rows=[['Data',s.cutover],['Sursa poziții',s.invoice_source],['Sursa control',s.control_source],['Partener','Sens','Monedă','Referință','Data','Scadență','Rest (unități minore)'],...s.items.map(x=>[x.party,x.side,x.currency,x.invoice,x.invoice_date,x.due,x.outstanding]),['Partener','Sens','Monedă','Poziții (unități minore)','Control (unități minore)','Diferență (unități minore)','Stare'],...s.comparison.map(x=>[x.party,x.side,x.currency,x.items_minor,x.declared_minor,x.difference_minor,x.status])];
 else if(row.kind==='budget')rows=[['Obiect',s.target_title,s.target_id],['Sursa plan',s.plan_source],['Luna','Monedă','Venit plan (unități minore)','Cheltuieli plan','Venit actual','Cheltuieli actual','Sursa actual','Data actual'],...s.months.map(x=>[x.month,s.currency,x.plan_revenue,x.plan_expense,x.actual_revenue,x.actual_expense,x.actual_source,x.actual_on])];
 else rows=[['Luna',s.period],['Sursa',s.source],['Data','Sens','Canal','Categorie internă','Monedă','Sumă (unități minore)','Referință','Explicație','Original ID'],...s.lines.map(x=>[x.date,x.direction,x.channel,x.category,x.currency,x.amount,x.reference,x.description,x.document_id]),['Original ID','SHA-256 declarat în metadate','Stare'],...s.documents.map(x=>[x.id,x.sha256,x.status])];
 return '\uFEFF'+[...head,...rows].map(x=>x.map(csvCell).join(';')).join('\r\n');
}
function download(row){const url=URL.createObjectURL(new Blob([annualFinanceCSV(row)],{type:'text/csv;charset=utf-8'})),a=document.createElement('a');a.href=url;a.download='Harvest-fisa-privata.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function render(clients,st,k){
 const stage=st.preview||st.review||st.history?2:st.data?1:0,labels=k==='opening'?['Firma','Poziții și controale','Compară și salvează']:k==='budget'?['Firma','Plan și realizări','Compară și salvează']:['Firma','Încasări și plăți','Verifică și salvează'];
 const flow=financeFlow({steps:labels,stage,heading:stage===0?'Alege firma de lucru':stage===1?(st.edit?'Corectează fișa existentă':'Completează informațiile declarate'):st.preview?'Verifică diferențele din previzualizare':'Consultă istoricul sau actualizează starea',copy:stage===0?'Nu amestecăm informațiile firmelor.':stage===1?'Folosește surse distincte, apoi previzualizează.':st.preview?'Confirmă numai când sursele și valorile sunt corecte.':'Revizuirile păstrează fișa privată și versiunile sale.'});
 let html='<div class="intel-header"><span class="eyebrow">CABINET · DOVEZI FINANCIARE</span><h2>'+esc(titles[k])+'</h2><p>'+esc(intros[k])+'</p></div>'+flow+panel('1 · Alege firma','Pilot: numai informații fictive sau anonimizate. Fișele sunt private.', '<label class="field">Firmă<select id="af-client">'+opt('','Alege firma',st.client)+clients.map(c=>opt(c.id,c.name+' · '+c.cui,st.client)).join('')+'</select></label>');
 if(st.loading)return html+'<p class="panel section muted" role="status">Se încarcă…</p>';
 if(st.err)return html+'<p class="panel section error" role="alert">'+esc(st.err)+'</p>';
 if(!st.data)return html;
 if(!st.review&&!st.history)html+=panel(st.edit?'Corectează fișa':'Fișă nouă','Previzualizarea este necesară înaintea salvării. Nicio operațiune nu modifică documente, solduri sau declarații.',editor(st,k));
 if(st.preview&&!st.review&&!st.history)html+=panel('Verificare înainte de salvare','Compară informațiile. Acestea sunt valori declarate, nu confirmate de un terț.',groupDetail(st.preview.snapshot,k)+'<form id="af-save"><label class="flex mini"><input type="checkbox" name="confirm" required> Confirm datele și efectul exclusiv intern.</label>'+error+'<button class="btn">Salvează fișa</button> '+button('dismiss','Revino la date')+'</form>');
 const saved=panel('Fișe salvate','Revizuirea și corecțiile păstrează versiunile private.',st.data.rows.map(x=>'<article class="af-record"><div class="af-row-title"><h3>'+esc(x.reference)+'</h3><span class="pill">'+esc(states[x.state])+'</span></div>'+(x.stale?'<p class="notice">Sursa s-a modificat; actualizează fișa înainte de verificare.</p>':'')+financeFold('Vezi valori și surse',groupDetail(x.snapshot,k))+'<div class="af-actions">'+button('history:'+x.id,'Istoric')+' '+button('csv:'+x.id,'CSV')+' '+(x.state==='pending'?button('edit:'+x.id,'Corecție'):'')+' '+(x.state!=='cancelled'?button('review:'+x.id,'Schimbă starea'):'')+'</div></article>').join('')||'<p class="empty">Nicio fișă salvată.</p>');
 html+=financeFold('Fișe salvate · '+st.data.rows.length,saved+'<div class="af-actions">'+(st.data.page>0?button('prev','Pagina anterioară'):'')+(st.data.next!==null?button('next','Pagina următoare'):'')+'</div>',{open:!!st.review||!!st.history});
 if(st.review)html+=panel('Stare · '+st.review.reference,'Revizuire internă, nu atestare de conformitate. Anularea păstrează istoricul.','<form id="af-review">'+select('state','Stare nouă',Object.entries(states).filter(([key])=>key!==st.review.state&&!(st.review.stale&&key==='reviewed')).map(([key,v])=>opt(key,v,'')).join(''))+input('reason','Motiv','required maxlength="180"')+'<label class="flex mini"><input name="confirm" type="checkbox" required> Confirm schimbarea stării.</label>'+error+'<button class="btn">Confirmă</button> '+button('close','Renunță')+'</form>');
 if(st.history)html+=panel('Istoric · '+st.history.row.reference,'Fiecare revizie păstrează datele și motivul.',st.history.versions.map(x=>'<details class="af-summary"><summary>Versiunea '+x.version_no+' · '+esc(states[x.state])+' · '+esc(x.changed_at)+'</summary><p>'+esc(x.reason||'Creare')+'</p>'+groupDetail(x.snapshot,k)+'</details>').join('')+button('close','Închide'));
 return html;
}
export function mountAnnualFinanceWork(root,{api,clients,notify,mode}){
 const k=kinds[mode]||'opening';let st={client:'',data:null},epoch=0,disposed=false;
 const live=()=>!disposed&&root.isConnected,draw=()=>{if(live()){root.classList.add('annual-finance-work');root.innerHTML=render(clients,st,k)}};
 const post=(path,body)=>api(path,{method:'POST',body:JSON.stringify(body)});
 async function load(client,page=0){const t=++epoch;st={client,data:null,loading:!!client};draw();if(!client)return;try{const data=await api('/annual-finance-work?'+new URLSearchParams({client,kind:k,page}));if(live()&&t===epoch){st={client,data,draft:blank(k,data.today),reference:'',reason:''};draw()}}catch(e){if(live()&&t===epoch){st.loading=false;st.err=e.message;draw()}}}
 const submit=async e=>{const f=e.target;if(!['af-editor','af-save','af-review'].includes(f.id))return;e.preventDefault();const t=epoch,err=f.querySelector('[data-af-error]'),controls=[...f.elements].map(x=>[x,x.disabled]);err.textContent='';
  try{const data=new FormData(f);controls.forEach(([x])=>x.disabled=true);
   if(f.id==='af-editor'){st.draft=collect(f,st,k);if(k==='budget'&&Number(data.get('count'))!==st.draft.months.length)throw Error('Actualizează lunile înainte de previzualizare.');const p={client:st.client,reference:st.reference,data:st.draft};const preview=await post('/annual-finance-work/'+k+'/preview',p);if(live()&&t===epoch){st.preview=preview;st.payload=structuredClone(p);draw();root.querySelector('#af-save')?.scrollIntoView({block:'center'})}}
   else if(f.id==='af-save'){if(data.get('confirm')!=='on'||!st.preview||!st.payload)throw Error('Confirmă previzualizarea.');const common={data:st.payload.data,preview_digest:st.preview.preview_digest,confirm:true};if(st.edit)await post('/annual-finance-work/'+st.edit.id+'/edit',{...common,revision:st.edit.revision,reason:st.reason});else await post('/annual-finance-work/'+k,{...st.payload,...common});if(live()&&t===epoch){notify?.('Fișă privată salvată.');await load(st.client,st.data.page)}}
   else{if(data.get('confirm')!=='on')throw Error('Confirmă schimbarea stării.');await post('/annual-finance-work/'+st.review.id+'/review',{revision:st.review.revision,state:data.get('state'),reason:data.get('reason'),confirm:true});if(live()&&t===epoch){notify?.('Starea a fost actualizată.');await load(st.client,st.data.page)}}
  }catch(e){if(live()&&f.isConnected)err.textContent=e.message||'Operațiune nereușită.'}finally{if(f.isConnected)controls.forEach(([x,d])=>x.disabled=d)}
 };
 const change=e=>{if(e.target.id==='af-client'){if(e.type==='change')void load(e.target.value);return}if(e.target.closest('#af-editor')&&st.preview){st.preview=null;st.payload=null;root.querySelector('#af-save')?.closest('.panel')?.remove()}};
 const click=async e=>{const b=e.target.closest('[data-af]');if(!b||b.disabled||!root.contains(b)||!st.data)return;const [act,id]=b.dataset.af.split(':');
  if(act==='prev'||act==='next'){void load(st.client,st.data.page+(act==='prev'?-1:1));return}
  if(act==='close'){st.review=null;st.history=null;draw();return}
  if(act==='new'){st.edit=null;st.preview=null;st.payload=null;st.reference='';st.reason='';st.draft=blank(k,st.data.today);draw();return}
  if(act==='dismiss'){st.preview=null;st.payload=null;draw();return}
  if(act.startsWith('paste-')){
   const f=root.querySelector('#af-editor'),group=act.slice(6);if(!f)return;
   try{const parsed=annualFinancePaste(f.querySelector('[data-af-paste="'+group+'"]').value,group);
    st.draft=collect(f,st,k);st.draft[group]=parsed;st.preview=null;st.payload=null;draw();notify?.('Rânduri încărcate local. Verifică formularul înainte de salvare.');
   }catch(e){f.querySelector('[data-af-error]').textContent=e.message}
   return;
  }
  if(act.startsWith('add-')||act.startsWith('remove-')||act==='generate'){
   const f=root.querySelector('#af-editor');if(!f)return;let count=Number(f.elements.namedItem('count')?.value);st.draft=collect(f,st,k);st.preview=null;st.payload=null;
   if(act==='generate'){if(Number.isInteger(count)&&count>=2&&count<=12)st.draft.months=monthsFor(st.draft.start,count,st.draft.months)}
   else {const group=act.split('-')[1],rows=st.draft[group];if(act.startsWith('add-')&&rows.length<100)rows.push({...blank(k,st.data.today)[group][0]});if(act.startsWith('remove-')&&rows.length>1)rows.splice(Number(id),1)}
   draw();return;
  }
  const row=st.data.rows.find(x=>x.id===id);if(!row)return;
  if(act==='csv'){download(row);return}
  if(act==='edit'){st.edit=row;st.draft=toDraft(row.snapshot,k);st.reference=row.reference;st.reason='';st.preview=null;st.payload=null;draw();root.querySelector('#af-editor')?.scrollIntoView({block:'start'});return}
  if(act==='review'){st.preview=null;st.payload=null;st.review=row;st.history=null;draw();root.querySelector('#af-review')?.scrollIntoView({block:'start'});return}
  if(act==='history'){const t=epoch;b.disabled=true;try{const history=await api('/annual-finance-work/'+id+'/history');if(live()&&t===epoch){st.preview=null;st.payload=null;st.history=history;st.review=null;draw()}}catch(e){if(live())notify?.(e.message)}finally{if(b.isConnected)b.disabled=false}}
 };
 root.addEventListener('submit',submit);root.addEventListener('click',click);root.addEventListener('change',change);root.addEventListener('input',change);void load(st.client);return ()=>{disposed=true;epoch++;root.classList.remove('annual-finance-work');root.removeEventListener('submit',submit);root.removeEventListener('click',click);root.removeEventListener('change',change);root.removeEventListener('input',change)};
}
