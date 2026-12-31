export function receiptScopeMatches(batch,client,period){
 return Boolean(client && period && batch?.company?.id===client && batch.period===period);
}
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=String(text);if(cls)e.className=cls;return e};
const btn=(text,cls='btn secondary',type='button')=>{const e=make('button',text,cls);e.type=type;return e};
const opt=(text,value)=>{const e=make('option',text);e.value=value;return e};
const field=(title,control)=>{const e=make('label',undefined,'saga-receipt-field');e.append(make('span',title),control);return e};
const check=title=>{const i=make('input');i.type='checkbox';i.required=true;const e=make('label',undefined,'saga-receipt-check');e.append(i,make('span',title));return {i,e}};
const fmt=x=>typeof x==='number'&&Number.isFinite(x)?x.toFixed(2):'—';
const status={review:'De verificat',rejected:'De corectat',approved:'Aprobat',exported:'Fișier generat'};
const generatedName=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}(?:\.[a-z0-9]{1,8})?$/i;
export const receiptTitle=x=>x.number?'Bon '+x.number:x.name&&!generatedName.test(x.name.trim())?x.name:'Bon fără număr';
export const receiptStage=(r,pending=false)=>r.status==='exported'?'done':r.status==='review'||r.status==='rejected'?'review':r.issues.length?'blocked':pending||!r.classification?'classify':r.ready?'ready':'blocked';
const stages=[['review','De verificat'],['classify','De clasificat'],['ready','Pregătite'],['blocked','De rezolvat'],['done','Cu fișier']];
const label=x=>[x.type==='C'?'C · cu CUI beneficiar':'B · fără CUI beneficiar',x.account,x.vat_rate+'% TVA',x.deduction==='normal'?'Fără cod special':x.deduction].join(' · ');
export function mountSagaReceiptFlow(el,{api,post,clients=[],period,initial={},notify,openDocument,onSelection,onCreated,onResults,sharedScope=null}){
 let disposed=false,epoch=0,busy=false,data=null,preview=null,result=initial.result||null,page=1,selection=new Set(),pending=new Map(),stage='';
 const live=()=>!disposed&&el.isConnected;
 const wrap=make('section',undefined,'panel saga-receipt-wrap'),head=make('div',undefined,'saga-receipt-header');
 head.append(make('span','FLUX SAGA · BONURI','eyebrow'),make('h2','Pregătește bonurile pentru SAGA'),make('p','Verifică, clasifică și pregătește un singur fișier pentru maximum 40 de bonuri.'));
 const guide=make('details',undefined,'saga-receipt-guide');guide.append(make('summary','Ce bonuri pot fi incluse?'),make('p','Achiziții în RON, o singură cotă TVA, tratament normal confirmat și un cont ales de contabil. Cotele multiple, retururile, facturile aferente deja în dosar și cazurile neclare se operează separat. Nu generăm plăți sau note contabile.'));
 const filters=sharedScope?.form||make('form',undefined,'saga-receipt-filter'),firm=sharedScope?.firm||make('select'),month=sharedScope?.month||make('input');
 if(!sharedScope){firm.name='client';firm.required=true;firm.append(opt('Alege firma',''));for(const c of clients)firm.append(opt(c.name+(c.cui?' · '+c.cui:''),c.id));month.type='month';month.required=true;month.name='period';filters.append(field('Firmă',firm),field('Luna documentului',month),btn('Deschide sesiunea','btn','submit'));}
 firm.value=initial.client||'';month.value=initial.period||period||'';
 const error=sharedScope?.error||make('p',undefined,'error');error.setAttribute('role','alert');error.hidden=true;
 const resultBox=make('div'),progress=make('div',undefined,'saga-receipt-progress'),tools=make('div',undefined,'saga-receipt-toolbar'),list=make('div',undefined,'saga-receipt-list'),previewBox=make('div',undefined,'saga-receipt-preview');
 wrap.append(head,guide);if(!sharedScope)wrap.append(filters,error);wrap.append(resultBox,progress,tools,list,previewBox);el.replaceChildren(wrap);
 const msg=(m='')=>{error.textContent=m;error.hidden=!m;if(m&&sharedScope)error.scrollIntoView?.({block:'nearest'});};
 function setBusy(v){busy=v;for(const x of [...wrap.querySelectorAll('button,input,select,textarea'),...(sharedScope?filters.querySelectorAll('button,input,select,textarea'):[])])if(v){if(!x.disabled){x.disabled=true;x.dataset.sagaBusy='1'}}else if(x.dataset.sagaBusy==='1'){x.disabled=false;delete x.dataset.sagaBusy}}
 function checkScope(batch){
  if(!live())return false;
  if(receiptScopeMatches(batch,firm.value,month.value))return true;
  resetPreview();
  msg('Firma sau luna s-a schimbat. Revino la dosarul inițial pentru a continua sau deschide noul dosar.');
  return false;
 }
 function resetPreview(){preview=null;previewBox.replaceChildren()}
 function showResult(){resultBox.replaceChildren();if(!result)return;
  const box=make('div',undefined,'saga-receipt-result');box.append(make('strong','Lot XML generat · '+result.count+' bonuri'),make('p','Fișier pregătit, nu import sau contabilizare confirmată. Pentru desktop: backup → Diverse → Import date → verificare → validare în SAGA.'));
  const a=make('a','Descarcă XML SAGA','btn');a.href='/api/exports/'+encodeURIComponent(result.id);const verify=btn('Consemnează rezultatul din SAGA');verify.onclick=()=>onResults?.(result.client,result.id);box.append(a,verify,make('p','Pentru SAGA WEB, trimite explicit din Istoric exporturi în coada de import, apoi verifică lotul în SAGA.','mini'));resultBox.append(box);
 }
 function drawProgress(){
  progress.replaceChildren();tools.replaceChildren();if(!data)return;const rows=data.documents;
  const counts=Object.fromEntries(stages.map(([key])=>[key,rows.filter(r=>receiptStage(r,pending.has(r.id))===key).length]));
  if(!stage)stage=stages.find(([key])=>counts[key])?.[0]||'review';
  const ready=counts.ready;
  for(const [key,t] of stages){const x=btn(undefined,'saga-receipt-step'+(stage===key?' active':''));x.dataset.sagaStage=key;x.setAttribute('aria-pressed',String(stage===key));x.append(make('b',counts[key]),make('span',t));x.onclick=()=>{stage=key;draw()};progress.append(x)}
  const actions=make('div',undefined,'saga-receipt-actions'),save=btn('Salvează clasificările ('+pending.size+')','btn'),discard=btn('Renunță'),all=btn('Selectează toate pregătite (max. '+data.batch_limit+')'),none=btn('Deselectează'),prev=btn('Previzualizează lotul ('+selection.size+')','btn');
  save.disabled=!pending.size;save.onclick=savePending;discard.disabled=!pending.size;discard.onclick=()=>{pending.clear();resetPreview();draw();msg()};all.disabled=!ready;all.onclick=()=>{selection=new Set(rows.filter(r=>r.ready&&!pending.has(r.id)).slice(0,data.batch_limit).map(r=>r.id));resetPreview();draw()};none.disabled=!selection.size;none.onclick=()=>{selection.clear();resetPreview();draw()};prev.disabled=!selection.size||pending.size>0;prev.onclick=previewSelected;
  const guides={review:'Verifică originalul și aprobă documentul înainte de clasificare.',classify:'Alege tratamentul fiecărui bon și salvează clasificările într-un singur pas.',ready:'Selectează bonurile verificate pentru același fișier XML.',blocked:'Verifică informațiile care împiedică includerea în lot.',done:'Fișierele create se găsesc în Istoric. Verificarea importului rămâne în SAGA.'};
  tools.append(make('p',guides[stage],'saga-stage-guide'));
  if(pending.size)actions.append(save,discard);
  if(stage==='ready'||selection.size){const subtotal=rows.filter(r=>selection.has(r.id)&&r.ready).reduce((a,r)=>a+Math.round(r.total*100),0);tools.append(make('strong','Selectate '+selection.size+' / '+data.batch_limit+' · Total '+(subtotal/100).toFixed(2)+' RON'));actions.append(all,none,prev)}
  if(actions.childNodes.length)tools.append(actions);
  if(data.more||data.page>1){const pager=make('div',undefined,'saga-receipt-actions'),back=btn('Pagina precedentă'),next=btn('Pagina următoare');back.disabled=data.page<=1||pending.size>0;next.disabled=!data.more||pending.size>0;const move=delta=>{if(pending.size)return;page=data.page+delta;firm.value=data.company.id;month.value=data.period;load()};back.onclick=()=>move(-1);next.onclick=()=>move(1);pager.append(back,make('p','Pagina '+data.page+' · maximum 100 documente','mini'),next);tools.append(pager,make('p','Selecția lotului se resetează la schimbarea paginii. Clasificările salvate rămân.','mini'))}
  if(data.unassigned)tools.append(make('p',data.unassigned+' bonuri fără dată și fără lună. Atribuie data corectă în Documente.','notice'));
 }
 function draw(){
  drawProgress();list.replaceChildren();if(!data){list.append(make('p','Alege firma și luna bonurilor pentru a începe.','mini'));return;}
  if(!data.documents.length){list.append(make('p','Niciun bon pentru firma și luna selectate. Primește documente și verifică originalele în Documente.','empty'));return}
  const shown=data.documents.filter(r=>receiptStage(r,pending.has(r.id))===stage);
  if(!shown.length){list.append(make('p','Niciun bon în această etapă.','mini'));return;}
  for(const r of shown){
   const row=make('article',undefined,'saga-receipt-card');row.dataset.sagaReceipt=r.id;
   const title=make('div',undefined,'saga-receipt-card-head'),left=make('div'),amt=make('div',undefined,'saga-receipt-amount');
   left.append(make('h3',receiptTitle(r)+' · '+(r.date||'Dată neconfirmată')),make('p',(r.seller_name||'Furnizor de verificat')+(r.seller_cui?' · CUI '+r.seller_cui:''),'mini'));
   amt.append(make('b',fmt(r.total)+' '+(r.currency||'')),make('span','Bază '+fmt(r.net)+' · TVA '+fmt(r.vat)));title.append(left,amt);row.append(title);
   const actions=make('div',undefined,'saga-receipt-card-actions');
   actions.append(make('span',pending.has(r.id)?'Clasificare nesalvată':r.ready?'Pregătit pentru lot':status[r.status]||'Indisponibil','pill '+(r.ready?'':'amber')));
   const original=make('a','Original','btn secondary small');original.href='/api/documents/'+encodeURIComponent(r.id)+'/file';const review=btn('Verifică documentul','btn secondary small');review.onclick=()=>{if(pending.size){msg('Salvează sau renunță la clasificările locale înainte de a deschide dosarul.');return}openDocument?.(r.id,data.company.id)};actions.append(original,review);
   if(r.ready&&!pending.has(r.id)){const x=check('Include în lot');x.i.required=false;x.i.checked=selection.has(r.id);x.i.onchange=()=>{if(x.i.checked&&selection.size>=data.batch_limit){x.i.checked=false;msg('Maximum '+data.batch_limit+' bonuri per fișier.');return}x.i.checked?selection.add(r.id):selection.delete(r.id);resetPreview();drawProgress()};actions.append(x.e)}
   row.append(actions);
   if(r.issues.length||r.status==='exported'){if(r.status!=='exported'){const details=make('details',undefined,'saga-receipt-why'),ul=make('ul',undefined,'saga-receipt-reasons');details.append(make('summary','De ce nu este pregătit? · '+r.issues.length+' '+(r.issues.length===1?'motiv':'motive')));for(const reason of r.issues)ul.append(make('li',reason));details.append(ul);row.append(details)}list.append(row);continue}
   if(r.classification)row.append(make('p',label(r.classification),'mini'));if(r.stale)row.append(make('p','Clasificarea veche nu mai corespunde sursei. Confirmă din nou.','notice'));
   const editor=make('details',undefined,'saga-receipt-editor');editor.append(make('summary',r.classification?'Modifică tratamentul contabil':'Clasifică pentru SAGA'));
   const form=make('form',undefined,'saga-receipt-fields'),init=pending.get(r.id)?.classification||r.classification;
   const typ=make('select');typ.required=true;typ.append(opt('Alege tipul',''),opt('B · Bon fără CUI beneficiar','B'),opt('C · Bon cu CUI beneficiar','C'));typ.value=init?.type||'';
   const desc=make('input');desc.required=true;desc.maxLength=180;desc.placeholder='Descriere confirmată';desc.value=init?.description||'';
   const cont=make('input');cont.required=true;cont.maxLength=20;cont.pattern='[0-9][0-9.]{1,19}';cont.value=init?.account||'';cont.placeholder='Cont ales de contabil';
   const rate=make('input');rate.type='number';rate.required=true;rate.min='0';rate.max='100';rate.step='0.01';rate.value=init?.vat_rate??r.vat_rate??'';
   const ded=make('select');ded.required=true;ded.append(opt('Alege deducerea',''),opt('Fără cod special – confirmat de contabil','normal'),opt('N50 – limitată la 50%','N50'),opt('I – nedeductibilitate integrală','I'));ded.value=init?.deduction||'';
   const single=check('Am verificat o singură cotă TVA; baza, TVA și totalul se aplică unui singur cont.'),normal=check('Confirm că nu există taxare inversă sau TVA la încasare pentru bon.'),purchase=check('Confirm achiziția firmei, contul și deducerea; nu dublează factură sau înregistrare.');
   single.i.checked=!!init?.confirm_single_rate;normal.i.checked=!!init?.confirm_normal;purchase.i.checked=!!init?.confirm_purchase;
   form.append(field('Tip SAGA',typ),make('p',r.receipt_buyer_cui?'CUI beneficiar salvat din bon: '+r.receipt_buyer_cui:'Fără CUI beneficiar salvat. Tipul B folosește CUI-ul firmei selectate doar pentru rutare.','mini'),field('Descriere linie agregată',desc),field('Cont contabil',cont),field('Cota TVA (%)',rate),field('Tratament deducere',ded),single.e,normal.e,purchase.e,btn('Adaugă clasificarea în sesiune','btn','submit'));
   form.onsubmit=e=>{e.preventDefault();if(busy||!form.reportValidity())return;if(!pending.has(r.id)&&pending.size>=data.batch_limit){msg('Salvează mai întâi clasificările din sesiune.');return}
    pending.set(r.id,{id:r.id,revision:r.revision,classification:{type:typ.value,description:desc.value.trim(),account:cont.value.trim(),deduction:ded.value,vat_rate:Number(rate.value),confirm_single_rate:single.i.checked,confirm_normal:normal.i.checked,confirm_purchase:purchase.i.checked}});selection.delete(r.id);resetPreview();draw();msg()};
   editor.append(form);row.append(editor);list.append(row);
  }
 }
 async function load(keep=false){
  if(!firm.value||!month.value)return;const n=++epoch,c=firm.value,p=month.value;msg();if(data&&(data.company.id!==c||data.period!==p)){data=null;selection.clear();draw();}setBusy(true);resetPreview();onSelection?.(c,p);
  try{const next=await api('/saga-receipts?'+new URLSearchParams({client:c,period:p,page:String(page)}));if(!live()||n!==epoch)return;data=next;pending.clear();if(stage&&!data.documents.some(r=>receiptStage(r)===stage))stage='';selection=keep?new Set([...selection].filter(id=>data.documents.some(r=>r.id===id&&r.ready))):new Set();draw();setBusy(false)}
  catch(e){if(!live()||n!==epoch)return;data=null;selection.clear();draw();msg(e.message||'Sesiunea nu poate fi citită.');setBusy(false)}
 }
 async function savePending(){
  if(busy||!data||!pending.size||!checkScope(data))return;msg();setBusy(true);const n=++epoch;
  try{const items=[...pending.values()],r=await post('/saga-receipts/classify',{client_id:data.company.id,period:data.period,items});if(!live()||n!==epoch)return;for(const x of items)selection.add(x.id);selection=new Set([...selection].slice(0,data.batch_limit));notify?.(r.saved+' clasificări salvate.');firm.value=data.company.id;month.value=data.period;await load(true)}
  catch(e){if(!live()||n!==epoch)return;msg(e.message||'Clasificările nu au fost salvate.');setBusy(false)}
 }
 async function previewSelected(){
  if(busy||!data||pending.size||!selection.size||!checkScope(data))return;msg();setBusy(true);resetPreview();const n=++epoch;
  try{const v=await post('/saga-receipts/preview',{client_id:data.company.id,period:data.period,ids:[...selection]});if(!live()||n!==epoch)return;preview=v;drawPreview();setBusy(false)}
  catch(e){if(!live()||n!==epoch)return;msg(e.message||'Previzualizare indisponibilă.');setBusy(false)}
 }
 function drawPreview(){
  previewBox.replaceChildren();if(!preview)return;const v=preview;previewBox.append(make('h3','Verifică lotul · '+v.documents.length+' bonuri'),make('p',v.company.name+' · CUI '+v.company.cui+' · '+v.period),make('strong','Total '+v.totals.total+' RON · Bază '+v.totals.net+' · TVA '+v.totals.vat),make('p','O linie agregată per bon, tip B/C și tratamentul ales. Nu conține plăți sau articole contabile suplimentare.','notice'));
  const lines=make('div',undefined,'saga-receipt-preview-rows');for(const r of v.documents)lines.append(make('p',r.number+' · '+r.date+' · '+r.seller_name+' · '+fmt(r.total)+' RON · '+label(r.classification)));
  const form=make('form'),ack=check('Confirm lista exactă, firma, luna, conturile și tratamentul. Voi importa o singură dată în SAGA și verifica rezultatul.');
  form.append(ack.e,btn('Generează un singur fișier XML','btn','submit'));form.onsubmit=async e=>{e.preventDefault();if(busy||!form.reportValidity()||preview!==v||!checkScope(data)||!checkScope(v))return;msg();setBusy(true);const n=++epoch;
   try{const r=await post('/saga-receipts/confirm',{client_id:v.company.id,period:v.period,ids:v.ids,preview_sha256:v.preview_sha256,confirm:true});if(!live()||n!==epoch)return;result={id:r.id,count:r.count,client:v.company.id,period:v.period};selection.clear();resetPreview();showResult();notify?.('Lot XML creat · '+r.count+' bonuri.');if(onCreated)await onCreated(result);else await load()}
   catch(e){if(!live()||n!==epoch)return;msg(e.message||'Lotul nu a fost confirmat.');setBusy(false)}
  };
  previewBox.append(lines,form);previewBox.scrollIntoView?.({block:'start',behavior:'smooth'});
 }
 filters.onsubmit=e=>{e.preventDefault();if(busy||!filters.reportValidity())return;if(pending.size){msg('Salvează clasificările sau renunță la ele înainte de schimbarea firmei/lunii.');if(data){firm.value=data.company.id;month.value=data.period;}return}result=null;page=1;stage='';showResult();load()};
 showResult();draw();if(firm.value&&month.value)load();return ()=>{disposed=true;epoch++};
}
