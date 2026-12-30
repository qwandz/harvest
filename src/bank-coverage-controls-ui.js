import {financeFlow,financeScope,financeEmpty,financeFold} from './finance-flow-ui.js';
const E=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;for(const [k,v] of Object.entries(attrs))if(v!=null)n.setAttribute(k,String(v));return n};
const B=(label,type='button')=>E('button',label,{type,class:'btn'});
const F=(name,label,type,value='',attrs={})=>{const l=E('label',label),i=E('input',null,{type,name,...attrs});i.value=value??'';l.append(i);return l};
const P=(root,title)=>{const p=E('section',null,{class:'bank-control-panel card'});p.append(E('h2',title));root.append(p);return p};
const money=n=>{if(n==null)return '—';const sign=n<0?'-':'';n=Math.abs(n);return sign+Math.floor(n/100)+','+String(n%100).padStart(2,'0')};
const range=(r)=>r.from+' – '+r.to;
function currentRange(){const p=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit'}).formatToParts(new Date()),y=p.find(i=>i.type==='year').value,m=p.find(i=>i.type==='month').value;return {from:y+'-'+m+'-01',to:y+'-'+m+'-'+new Date(Date.UTC(Number(y),Number(m),0)).getUTCDate()}}
export function mountBankCoverageControls(root,{api,post,clients=[],notify=()=>{},mode='accounts'}){
 const controls=mode==='controls',endpoint='/bank-coverage-controls/'+(controls?'controls':'accounts');
 let client='',dates=currentRange(),data=null,detail=null,editor=null,loading=false,busy=false,error='',alive=true,seq=0;
 const live=n=>alive&&root.isConnected&&seq===n;
 function draw(){
  if(!alive||!root.isConnected)return;
  root.replaceChildren();const wrap=E('div',null,{class:'bank-coverage-controls'});root.append(wrap);
  const stage=controls&&detail?2:data?1:0;
  wrap.insertAdjacentHTML('beforeend',financeFlow({steps:['Firma și intervalul',controls?'Alege extrasul':'Conturi așteptate',controls?'Compară soldurile':'Verifică acoperirea'],stage,heading:stage===0?'Selectează firma și intervalul':stage===2?'Consemnează soldurile din surse independente':controls?'Alege extrasul care necesită control':'Verifică intervalele așteptate și declară conturile lipsă',copy:stage===0?'Deschide doar datele firmei pentru perioada aleasă.':stage===2?'Introdu sumele independente; egalitatea aritmetică nu confirmă soldul bancar.':controls?'Deschide controlul unui extras pentru a vedea ce lipsește.':'Intervalele fără observații nu dovedesc că lipsesc tranzacții.'}));
  const filter=P(wrap,controls?'Control aritmetic pe extras':'Conturi bancare așteptate');
  filter.append(E('p',controls?'Verificare privată pe un extras selectat: suma inițială declarată + încasări − plăți, comparată cu suma finală declarată independent. Nu este sold contabil sau confirmare bancară.':'Registru manual. Acoperirea arată doar intervalele dintre prima și ultima dată a tranzacțiilor stocate, nu dovedește existența tuturor zilelor sau tranzacțiilor. Monedele în afară de RON nu sunt acoperite de importul bancar actual.',{class:'notice'}));
  const form=E('form',null,{class:'bank-control-fields'}),label=E('label','Firmă'),select=E('select',null,{name:'client',required:'required'});select.append(E('option','Selectează firma',{value:''}));for(const c of clients)select.append(E('option',c.name+(c.cui?' · '+c.cui:''),{value:c.id}));select.value=client;label.append(select);form.append(label,F('from','De la','date',dates.from,{required:'required'}),F('to','Până la','date',dates.to,{required:'required'}),B('Actualizează','submit'));filter.append(form);
  form.onsubmit=e=>{e.preventDefault();if(busy)return;client=select.value;dates={from:form.elements.from.value,to:form.elements.to.value};void load()};
  select.onchange=()=>{if(!busy){client=select.value;dates={from:form.elements.from.value,to:form.elements.to.value};void load()}};
  if(loading)filter.append(E('p','Se citesc datele private…',{role:'status'}));if(error)filter.append(E('p',error,{role:'alert',class:'error'}));if(!data)return;
  const panel=P(wrap,controls?'Extrase și controale existente':'Acoperire observată pe cont');
  panel.append(E('p','Limite explicite: '+data.limits.accounts+' conturi, '+data.limits.statements+' extrase în perioada selectată. Dacă limita este depășită, restrânge intervalul.',{class:'mini'}));
  if(!controls){
   const add=B('Declară cont așteptat');add.classList.add('finance-primary-action');add.onclick=()=>{if(!busy){editor={};draw()}};panel.append(add);
   for(const a of data.accounts){
    const row=E('article',null,{class:'bank-control-record'});row.append(E('h3',a.account_key+' · '+a.currency),E('p','Așteptat: '+a.expected_from+' – '+(a.expected_to||'Fără termen declarat')+' · Revizie '+a.version));
    if(!a.active)row.append(E('p','În afara perioadei așteptate.'));
    else if(!a.supported)row.append(E('p','Monedă nesuportată de import: acoperire necunoscută.',{class:'notice'}));
    else {const c=a.coverage;row.append(E('p',a.statement_count+' extrase cu interval intersectat · '+c.observed_days+' zile în intervale observate.'));row.append(E('p',c.gaps.length?'Fără interval observat: '+c.gaps.map(range).join('; '):'Fără goluri între intervalele observate; completitudinea rămâne neconfirmată.',{class:c.gaps.length?'notice':'mini'}));row.append(E('p',c.overlaps.length?'Suprapuneri: '+c.overlaps.map(range).join('; '):'Nu sunt suprapuneri între intervalele observate.',{class:c.overlaps.length?'notice':'mini'}));if(c.invalid)row.append(E('p',c.invalid+' metadate de date nevalide.',{class:'notice'}))}
    const edit=B('Corectează perioada');edit.onclick=()=>{if(!busy){editor=a;draw()}};row.append(edit);panel.append(row);
   }
   if(!data.accounts.length)panel.append(E('p','Nu sunt conturi declarate.'));
   if(data.unregistered.length){const unknown=P(wrap,'Extrase fără cont RON așteptat');for(const x of data.unregistered)unknown.append(E('p',x.account+' · '+x.date_from+' – '+x.date_to))}
   if(data.outside_expected.length){const outside=P(wrap,'Extrase cu date în afara intervalului așteptat');for(const x of data.outside_expected)outside.append(E('p',x.account+' · '+x.date_from+' – '+x.date_to))}
   if(editor){const a=editor,p=P(wrap,a.id?'Corectează intervalul':'Cont așteptat nou'),f=E('form',null,{class:'bank-control-fields'});wrap.insertBefore(p,panel);
    f.append(F('account_key','Identificator exact din extras','text',a.account_key??'',{required:'required',maxlength:64,readonly:a.id?'readonly':null}));
    const l=E('label','Monedă'),ccy=E('select',null,{name:'currency',required:'required'});for(const c of ['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN','JPY'])ccy.append(E('option',c,{value:c}));ccy.value=a.currency||'RON';if(a.id)ccy.disabled=true;l.append(ccy);f.append(l,F('expected_from','Așteptat de la','date',a.expected_from||dates.from,{required:'required'}),F('expected_to','Așteptat până la (opțional)','date',a.expected_to||''));
    p.append(f);bindSave(f,v=>{const payload={client,confirm:true,data:{account_key:v.account_key,currency:a.currency||v.currency,expected_from:v.expected_from,expected_to:v.expected_to||null}};if(a.id){payload.id=a.id;payload.version=a.version}return payload});
   }
  }else{
   const records=new Map(data.statements.map(s=>[s.id,{st:s,c:null}]));
   for(const c of data.saved){const r=records.get(c.statement_id)||{st:null};r.c=c;records.set(c.statement_id,r)}
   for(const [id,r] of records){const row=E('article',null,{class:'bank-control-record'});row.append(E('h3',r.st?r.st.account+' · '+r.st.name:'Control cu extras neafișat în perioada selectată'),E('p',r.st?r.st.date_from+' – '+r.st.date_to+' · '+r.st.row_count+' tranzacții':r.c.period_from+' – '+r.c.period_to),E('p',r.c?'Control declarat; deschide pentru verificarea actualității.':'Control nedeclarat.',{class:'mini'}));const select=B('Deschide control');select.onclick=()=>{if(!busy)void loadDetail(id)};row.append(select);panel.append(row)}
   if(!records.size)panel.append(E('p','Nu există extrase sau controale în interval.'));
   if(detail){
    const d=detail,p=P(wrap,'Control selectat'),s=d.statement,c=d.control;wrap.insertBefore(p,panel);
    if(!s)p.append(E('p','Extrasul importat a fost eliminat sau nu mai este disponibil. Controlul păstrat este neactual.',{class:'notice'}));
    else p.append(E('p',s.account+' · '+s.date_from+' – '+s.date_to+' · RON'),E('p','Încasări stocate '+money(s.credit)+' RON · Plăți stocate '+money(s.debit)+' RON'));
    if(c){p.append(E('p','Suma inițială declarată '+money(c.opening_cents)+' · Suma finală declarată '+money(c.closing_cents)+' · Diferență '+money(c.difference_cents)+' RON'),E('p','Referințe: '+c.opening_reference+' / '+c.source_reference),E('p',d.stale?'Control neactual; sursa sau contul s-a modificat.':c.difference_cents===0?'Egalitate aritmetică a sumelor declarate; nu confirmă soldul.':'Diferență aritmetică de verificat.',{class:'notice'}))}
    if(!d.source_valid||!d.account){p.append(E('p','Control indisponibil: înregistrează contul așteptat RON exact și verifică integritatea extrasului.',{class:'notice'}));const a=E('button','Deschide conturile așteptate',{type:'button','data-act':'nav:bank-expected-accounts',class:'btn secondary small'});p.append(a)}
    if(s&&d.source_valid&&d.account){
     const f=E('form',null,{class:'bank-control-fields'});p.append(f);
     f.append(F('period_from','Început perioadă din sursă','date',c?.period_from||'',{required:'required'}),F('period_to','Sfârșit perioadă din sursă','date',c?.period_to||'',{required:'required'}),F('opening','Sumă inițială declarată (RON)','text',c?money(c.opening_cents):'',{required:'required',inputmode:'decimal',maxlength:17}),F('opening_reference','Referință manuală sursă inițială','text',c?.opening_reference||'',{required:'required',maxlength:180}),F('closing','Sumă finală independent declarată (RON)','text',c?money(c.closing_cents):'',{required:'required',inputmode:'decimal',maxlength:17}),F('source_reference','Referință manuală sursă finală','text',c?.source_reference||'',{required:'required',maxlength:180}));
     f.append(E('p','Transcrie sumele din evidență independentă; nu folosi totalul calculat ca sursă finală. Datele tranzacțiilor stocate nu stabilesc singure perioada extrasului.',{class:'mini'}));
     bindSave(f,v=>{const payload={client,statement_id:s.id,account_id:d.account.id,account_version:d.account.version,source_hash:d.source_hash,confirm:true,data:{period_from:v.period_from,period_to:v.period_to,opening:v.opening,closing:v.closing,opening_reference:v.opening_reference,source_reference:v.source_reference}};if(c){payload.id=c.id;payload.version=c.version}return payload},s.id);
    }
   }
  }
 }
 function bindSave(f,make,statement){
  const l=E('label','Confirm datele declarate și verificarea manuală; nu creează note contabile.',{class:'bank-control-check'}),check=E('input',null,{type:'checkbox',name:'confirm',required:'required'});l.prepend(check);f.append(l);
  const status=E('p','',{role:'alert',class:'error'}),buttons=E('div',null,{class:'bank-control-actions'}),save=B('Salvează','submit'),cancel=B('Închide');buttons.append(save,cancel);f.append(status,buttons);
  cancel.onclick=()=>{if(!busy){editor=null;detail=null;draw()}};
  f.onsubmit=async e=>{e.preventDefault();if(busy||!check.checked)return;const payload=make(Object.fromEntries(new FormData(f)));const t=++seq;busy=true;save.disabled=true;cancel.disabled=true;
   try{await post(endpoint,payload);if(!live(t))return;notify('Date private salvate.');await load();if(statement&&alive&&root.isConnected)await loadDetail(statement)}
   catch(e){if(live(t))status.textContent=e.message}
   finally{busy=false;if(f.isConnected){save.disabled=false;cancel.disabled=false}}
  };
 }
 async function load(){const t=++seq;data=null;detail=null;editor=null;error='';loading=!!client;draw();if(!client)return;
  try{const q=new URLSearchParams({client,...dates});const d=await api(endpoint+'?'+q);if(live(t))data=d}catch(e){if(live(t))error=e.message}finally{if(live(t)){loading=false;draw()}}
 }
 async function loadDetail(statement){const t=++seq;detail=null;error='';loading=true;draw();
  try{const q=new URLSearchParams({client,statement});const d=await api(endpoint+'?'+q);if(live(t))detail=d}catch(e){if(live(t))error=e.message}finally{if(live(t)){loading=false;draw()}}
 }
 draw();return ()=>{alive=false;++seq;root.replaceChildren()};
}
