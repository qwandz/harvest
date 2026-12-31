import {covers} from './fiscal-coverage.js';
import {versionPicker} from './validator-version-ui.js';
import {generateAnafDeclaration} from './anaf-declaration-generation.js';
import {calculateD300ReviewTotals} from './operational-declaration-ui.js';
import {preflightAnafDeclaration} from './anaf-form-preflight.js';
import {attributes,unknown} from './tax-vector.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(text,cls='btn')=>{const b=make('button',text,cls);b.type='button';return b};
const ro=d=>d.split('-').reverse().join('.');
const link=(text,href)=>{const a=make('a',text,'btn secondary small');a.href=href;a.target='_blank';a.rel='noopener noreferrer';return a};
const labelled=(text,el)=>{const l=make('label'),s=make('span',text);if(!el.hasAttribute('aria-label'))el.setAttribute('aria-label',text);l.append(s,el);return l};
const options=(values,first)=>{const s=make('select');if(first!==undefined){const o=make('option',first);o.value='';s.append(o)}for(const [v,t] of values){const o=make('option',t);o.value=v;s.append(o)}return s};
const STATES={planned:'De pregătit',prepared:'Pregătită · neverificată în programul ANAF',submitted:'Depusă · așteaptă recipisa',accepted:'Recipisă confirmată',rejected:'Respinsă · de corectat',not_required:'Neaplicabilă'};
const QUESTION={vat:'Este plătitoare de TVA?',frequency:'Cât de des depune TVA?',regime:'Cum se impozitează?',staff:'Are salariați?',eu:'Lucrează cu firme din UE?',saft:'Depune SAF-T?'};
const IDENTITY=[['address','Adresa din registru'],['bank','Banca'],['iban','IBAN'],['caen','Cod CAEN'],['prorata','Pro-rata TVA (%)'],['surname','Nume declarant'],['given','Prenume declarant'],['role','Funcția']];
const LINES=[['R9','Livrări cu 21%','rd. 9'],['R10','Livrări cu 11%','rd. 10'],['R22','Achiziții cu 21%','rd. 24'],['R23','Achiziții cu 11%','rd. 25']];
/** Evidence number from the ANAF annex: 10 + type + 01 + period + nominal due date + 0000 + check digits. */
export function d300Evidence(month,type){
 const [y,m]=month.split('-').map(Number),p=n=>String(n).padStart(2,'0'),dm=m===12?1:m+1,dy=m===12?y+1:y,stem='10'+{L:'301',T:'302'}[type]+'01'+p(m)+String(y).slice(2)+'25'+p(dm)+String(dy).slice(2)+'0000';
 return stem+p([...stem].reduce((a,n)=>a+Number(n),0)%100);
}
export function buildD300({client,month,quarterly,identity,fields,refund=false}){
 const n=k=>{if(!/^(-?[1-9]\d*|0)$/.test(fields[k]??''))throw Error('Completează cu lei întregi toate sumele.');return Number(fields[k])};
 for(const [r,rate] of [['R9',.21],['R10',.11],['R22',.21],['R23',.11]]){const base=n(r+'_1'),vat=n(r+'_2'),a=Math.round(base*(rate-.01)),b=Math.round(base*(rate+.01));if(vat<Math.min(a,b)-1||vat>Math.max(a,b)+1)throw Error('TVA nu corespunde bazei la '+LINES.find(l=>l[0]===r)[1].toLowerCase()+'.')}
 n('R28_2');n('R35_2');n('R38_2');const collected=n('R9_2')+n('R10_2'),deductible=n('R22_2')+n('R23_2');if(n('R28_2')>deductible)throw Error('TVA dedusă nu poate depăși TVA deductibilă.');
 const f={...fields,R17_1:String(n('R9_1')+n('R10_1')),R17_2:String(collected),R27_1:String(n('R22_1')+n('R23_1')),R27_2:String(deductible)};
 for(const k of ['R29_2','R30_2','R31_2','R36_2','R39_2'])f[k]='0';
 Object.assign(f,calculateD300ReviewTotals(f));
 const total=Object.entries(f).filter(([k])=>/^R\d/.test(k)).reduce((s,[,v])=>s+BigInt(v),0n),type=quarterly?'T':'L';
 return generateAnafDeclaration({form:'D300',period:month,reviewed:true,company:{cui:String(client.cui).replace(/^RO/i,''),name:client.name,address:identity.address},declarant:{surname:identity.surname,givenName:identity.given,role:identity.role},
  fields:{...f,depusReprezentant:'0',bifa_interne:'0',temei:'0',banca:identity.bank,cont:identity.iban,caen:identity.caen,tip_decont:type,pro_rata:identity.prorata,bifa_cereale:'N',bifa_mob:'N',bifa_disp:'N',bifa_cons:'N',solicit_ramb:refund?'D':'N',nr_evid:d300Evidence(month,type),totalPlata_A:String(total)}});
}
export function mountDeclarationDesk(root,{clients,api,post,notify,initial,onOpen,pilot,live}){
 let client=initial.client||'',month=initial.month,data=null,open='',epoch=0,busy=false;const lookups=new Map();
 const company=id=>{if(!lookups.has(id))lookups.set(id,post('/company-lookup',{cui:id}).then(r=>r.company).catch(()=>null));return lookups.get(id)};
 const same=()=>live()&&root.isConnected;
 async function load(){
  const k=++epoch;data=null;draw();if(!client)return;
  try{const r=await api('/declaration-desk?'+new URLSearchParams({client,month}));if(k===epoch&&same()){data=r;draw()}}catch(e){if(k===epoch&&same()){root.querySelector('[data-desk]').textContent=e.message}}
 }
 const run=async(b,fn)=>{if(busy)return;busy=true;b.disabled=true;try{await fn();if(same())await load()}catch(e){if(same()){notify(e.message);b.disabled=false}}finally{busy=false}};
 const month0=()=>data.month;
 async function saveFile(d,file,name){
  let r=data.records.find(x=>x.form_code===d.form&&x.report_period===d.period&&['planned','prepared','rejected'].includes(x.state));
  if(!r){const c=await post('/declaration-work/create',{client,form_code:d.form,report_period:d.period,variant:'initial',work_month:month0(),due_date:d.due,note:'Pregătită din ecranul Declarații',confirm:true});r={id:c.id,revision:c.id,due_date:d.due}}
  const f=new FormData();f.set('file',new File([file],name,{type:/\.pdf$/i.test(name)?'application/pdf':'application/xml'}));f.set('kind','other');f.set('client_id',client);f.set('period',month0());
  const doc=await api('/documents',{method:'POST',body:f});
  const fresh=(await api('/declaration-desk?'+new URLSearchParams({client,month}))).records.find(x=>x.id===r.id);
  await post('/declaration-work/update',{client,record:fresh.id,revision:fresh.revision,state:'prepared',due_date:fresh.due_date,declaration_doc:doc.id,note:'Fișier pregătit: '+name.slice(0,100),confirm:true});
 }
 function questions(box){
  const keys=[...new Set(data.ask.map(x=>x.key))],f=make('form',undefined,'mf-rule');box.append(make('h2','Câteva întrebări, o singură dată'),make('p','Din răspunsuri, Harvest știe ce depune firma în fiecare lună.'));
  const fields=keys.map(k=>{const s=options(attributes[k][1].map(v=>[v,v]),'Alege');s.required=true;f.append(labelled(QUESTION[k],s));return [k,s]});
  const from=make('input');from.type='date';from.required=true;from.value=month.slice(0,4)+'-01-01';from.max=month+'-28';f.append(labelled('Valabil din',from));
  const b=make('button','Salvează','btn');f.append(b);f.onsubmit=e=>{e.preventDefault();void run(b,async()=>{for(const [k,s] of fields)await post('/tax-vector',{client,cui:data.client.cui,attribute:k,value:s.value,seq:data.facts[k].seq,starts:from.value,ends:null,evidence:'Confirmat de contabil',confirm:true})})};box.append(f);
  if(keys.includes('vat')&&!pilot){const hint=make('p','','mini');box.append(hint);void company(data.client.cui).then(r=>{if(!hint.isConnected)return;hint.textContent=r?.vat===true?'Registrul ANAF: înregistrată în scopuri de TVA.':r?.vat===false?'Registrul ANAF: neînregistrată în scopuri de TVA.':''})}
 }
 function identityForm(box,d){
  box.append(make('p','Datele de antet se completează o singură dată pe firmă.'));const f=make('form',undefined,'mf-rule'),old=data.identity||{},els={};
  for(const [k,t] of IDENTITY){const i=make('input');i.required=true;i.value=old[k]||'';if(k==='caen')i.pattern='\\d{4}';els[k]=i;f.append(labelled(t,i))}
  const b=make('button','Salvează','btn');f.append(b);f.onsubmit=e=>{e.preventDefault();void run(b,()=>post('/declaration-desk/identity',{client,cui:data.client.cui,details:Object.fromEntries(Object.entries(els).map(([k,i])=>[k,i.value])),confirm:true}))};box.append(f);
  if(!pilot&&!els.address.value)void company(data.client.cui).then(r=>{if(r&&els.address.isConnected&&!els.address.value)els.address.value=r.address||''});
 }
 function d300(box,d){
  if(!covers('candidate',month)){box.append(make('p','ANAF nu a confirmat încă formularul D300 pentru '+month.slice(0,4)+'. Harvest verifică zilnic și îl completează automat după confirmare. Până atunci poți adăuga fișierul din programul de contabilitate.'));fileBox(box,{...d,note:''});return}
  const x=data.d300;if(x.error){box.append(make('p',x.error));return}
  if(!data.identity){identityForm(box,d);return}
  box.append(make('p',x.used+(x.used===1?' factură aprobată a fost așezată':' facturi aprobate au fost așezate')+' pe rânduri. Verifică și completează soldurile.'));
  const out=[...x.left.map(l=>(l.name||'Fără număr')+(l.partner?' · '+l.partner:'')+' · '+l.reason),...(x.left_total>x.left.length?['și încă '+(x.left_total-x.left.length)]:[]),...(x.z?['Rapoarte Z: '+x.z+'. Adaugă vânzările la rândurile 9 și 10.']:[]),...(x.receipts?['Bonuri: '+x.receipts+'. Adaugă-le dacă au drept de deducere.']:[])];
  if(out.length){const n=make('details',undefined,'mf-left');n.open=true;n.append(make('summary','Neincluse: '+(x.left_total+x.z+x.receipts)+'. Hotărăști tu'));const ul=make('ul');for(const t of out)ul.append(make('li',t));n.append(ul);box.append(n)}
  const f=make('form'),t=make('table',undefined,'mf-table'),els={},cell=(k,v,label)=>{const i=make('input');i.inputMode='numeric';i.required=true;i.pattern='-?[0-9]+';i.value=v;i.setAttribute('aria-label',label);els[k]=i;const c=make('td');c.append(i);return c};
  const head=make('tr');for(const h of ['Rând','Bază (lei)','TVA (lei)']){const c=make('th',h);c.scope='col';head.append(c)}t.append(head);
  for(const [k,name,no] of LINES){const r=make('tr'),h=make('th',name+' · '+no);h.scope='row';r.append(h,cell(k+'_1',x.fields[k+'_1'],name+', bază'),cell(k+'_2',x.fields[k+'_2'],name+', TVA'));t.append(r)}
  for(const [k,name,v] of [['R28_2','TVA dedusă · rd. 32',x.fields.R28_2],['R35_2','TVA de plată neachitată din luna trecută · rd. 39',''],['R38_2','Sumă negativă reportată din luna trecută · rd. 42','']]){const r=make('tr'),h=make('th',name);h.scope='row';r.append(h,make('td'),cell(k,v,name));t.append(r)}
  const result=make('p','','mf-result'),refund=make('input'),ok=make('input');refund.type=ok.type='checkbox';ok.required=true;const line=(i,s)=>{const l=make('label',undefined,'flex');l.append(i,s);return l};
  const values=()=>Object.fromEntries(Object.entries(els).map(([k,i])=>[k,i.value.trim()]));
  const build=()=>buildD300({client:data.client,month,quarterly:d.period.includes('T'),identity:data.identity,fields:values(),refund:refund.checked});
  const live2=()=>{try{const v=values(),r=calculateD300ReviewTotals({...v,R17_2:String(Number(v.R9_2)+Number(v.R10_2)),R29_2:'0',R30_2:'0',R31_2:'0',R36_2:'0',R39_2:'0'});result.textContent=r.R42_2!=='0'?'Sumă negativă la final: '+Number(r.R42_2).toLocaleString('ro-RO')+' lei':'TVA de plată la final: '+Number(r.R41_2).toLocaleString('ro-RO')+' lei'}catch{result.textContent='Completează ambele solduri din luna trecută (0 dacă nu există).'}};f.oninput=live2;
  const b=make('button','Creează declarația','btn'),err=make('p','','error');err.setAttribute('role','alert');
  f.append(t,result,line(refund,'Solicită rambursarea'),line(ok,'Am verificat sumele. Firma nu are operațiuni pe alte rânduri și nici livrări de cereale, telefoane sau dispozitive cu taxare inversă.'),err,b);
  f.onsubmit=e=>{e.preventDefault();err.textContent='';let r;try{r=build()}catch(x){err.textContent=x.message;return}void run(b,async()=>{await saveFile(d,r.xml,r.filename.replace('_CANDIDAT',''));open='';notify('D300 este în dosar. Urmează validarea și semnarea.')})};
  const other=make('details'),edit=make('div');other.append(make('summary','Schimbă datele de antet'),edit);other.ontoggle=()=>{if(other.open&&!edit.childNodes.length)identityForm(edit,d)};box.append(f,other);live2();
 }
 function fileBox(box,d){
  box.append(make('p',d.note));if(d.form==='D406'){const l=make('a','Verifică întâi fișierul','btn secondary small');l.href='#view=saft-source';box.append(l)}const i=make('input'),b=btn('Verifică și pune în dosar'),err=make('p','','error');i.type='file';i.accept='.xml,.pdf';err.setAttribute('role','alert');i.setAttribute('aria-label','Fișier '+d.form);b.onclick=async()=>{const file=i.files[0];err.textContent='';if(!file){err.textContent='Alege fișierul.';return}
   if(/\.xml$/i.test(file.name)&&d.form!=='D406'){const r=preflightAnafDeclaration(await file.text(),{expectedForm:d.form,expectedCui:data.client.cui,expectedPeriod:month});if(r.status!=='recognized'){err.textContent='Fișierul nu este '+d.form+' pentru '+data.client.name+', '+month+'.';return}}
   void run(b,async()=>{await saveFile(d,file,file.name);open='';notify(d.form+' este în dosar.')})};box.append(labelled('Fișier XML sau PDF',i),err,b);
 }
 function filing(box,d,r){
  const k=r.check,acts=make('div',undefined,'mf-actions'),a=make('a','Descarcă fișierul',k?.outcome==='ok'?'btn secondary':'btn');a.href='/api/documents/'+r.declaration_doc+'/file';
  const replace=()=>{const x=make('details');x.open=k?.outcome==='errors';const body=make('div');x.append(make('summary','Înlocuiește fișierul'),body);const fill=()=>{if(x.open&&!body.childNodes.length)d.mode==='auto'?d300(body,d):fileBox(body,d)};x.ontoggle=fill;fill();return x};
  if(k?.outcome!=='ok'){
   const ol=make('ol');for(const s of ['Descarcă fișierul și deschide-l în programul ANAF (DUKIntegrator).','Scrie aici ce rezultat a dat.'])ol.append(make('li',s));acts.append(a,link('Programul ANAF pentru '+d.form,d.url));
   if(k?.outcome==='old'){const e=make('div',undefined,'mf-left');e.append(make('strong','ANAF are o versiune nouă a programului: '+data.validators[d.form]+'.'),make('p','Fișierul a fost verificat cu '+k.version+'. Verifică-l din nou înainte de depunere.'));box.append(e)}
   else if(k){const e=make('div',undefined,'mf-left');e.setAttribute('role','alert');e.append(make('strong','Programul ANAF a găsit erori. Fișierul nu poate fi depus.'),make('p',k.findings));box.append(e)}
   const f=make('form',undefined,'mf-rule'),o=options([['ok','Fără erori'],['errors','Cu erori']],'Alege'),v=versionPicker(data.validators?.[d.form],'Versiunea programului'),t=make('textarea'),tl=labelled('Erorile afișate',t),b=make('button','Salvează rezultatul','btn');o.required=true;t.maxLength=2000;tl.hidden=true;o.onchange=()=>{tl.hidden=o.value!=='errors';t.required=!tl.hidden};
   f.append(labelled('Rezultat',o),v.node,tl,b);f.onsubmit=e=>{e.preventDefault();void run(b,()=>post('/declaration-desk/check',{client,record:r.id,revision:r.revision,outcome:o.value,version:v.value(),findings:t.value,confirm:true}))};box.append(ol,acts,f,replace());return;
  }
  box.append(make('p','✓ Fără erori în DUKIntegrator '+k.version+', consemnat de cabinet la '+ro(k.at.slice(0,10))+'.'));
  const ol=make('ol');for(const s of ['Semnează cu certificatul PDF-ul făcut de programul ANAF.','Încarcă-l în Spațiul Privat Virtual, la depunere declarații.','Scrie aici indexul primit.'])ol.append(make('li',s));
  acts.append(link('Portalul ANAF','https://www.anaf.ro/'),a);
  const f=make('form',undefined,'mf-rule'),i=make('input'),b=make('button','Am depus','btn');i.required=true;i.maxLength=100;i.inputMode='numeric';f.append(labelled('Index de încărcare',i),b);f.onsubmit=e=>{e.preventDefault();void run(b,()=>post('/declaration-work/update',{client,record:r.id,revision:r.revision,state:'submitted',due_date:r.due_date,index_ref:i.value.trim(),note:'Depusă de contabil în portalul ANAF',confirm:true}))};box.append(ol,acts,f,replace());
 }
 function card(d){
  const r=data.records.find(x=>x.form_code===d.form&&x.report_period===d.period),state=r?.state||'planned',usable=['planned','prepared'].includes(state),shown=usable&&open===d.form,late=!['submitted','accepted','not_required'].includes(state)&&d.due<data.today,done=['accepted','not_required'].includes(state);
  const box=make('article',undefined,'mf-decl'),head=make('div',undefined,'mf-row'),t=make('div'),b=btn(shown?'Închide':state==='prepared'?(r.check?.outcome==='ok'?'Semnează și depune':r.check?.outcome==='old'?'Verifică din nou':r.check?'Corectează':'Verifică în programul ANAF'):state==='submitted'?'Adaugă recipisa':state==='rejected'||done?'Deschide fișa':d.mode==='auto'?'Completează automat':'Adaugă fișierul',done||shown?'btn secondary':'btn');
  if(done)box.dataset.done='';if(late)box.dataset.late='';
  t.append(make('strong',d.form+' · '+d.title),make('small',d.period+' · '+(late?'Termen depășit: ':'Termen ')+ro(r?.due_date||d.due)+' · '+(state==='prepared'&&r.check?(r.check.outcome==='ok'?'Fără erori · de semnat și depus':r.check.outcome==='old'?'De verificat cu versiunea nouă':'Cu erori · de corectat'):STATES[state])));if(d.due_note&&!done)t.append(make('small',d.due_note));
  if(usable)b.setAttribute('aria-expanded',shown);b.onclick=()=>{if(r&&['submitted','rejected','accepted','not_required'].includes(state)){void onOpen(client,month,r.id);return}open=open===d.form?'':d.form;draw()};head.append(t,b);box.append(head);
  if(shown){const body=make('div',undefined,'mf-open');box.append(body);if(state==='prepared')filing(body,d,r);else if(d.mode==='auto')d300(body,d);else fileBox(body,d)}
  return box;
 }
 function draw(){
  const head=make('div',undefined,'mf-head'),t=make('div'),c=options(clients.map(x=>[x.id,x.name]),'Alege firma'),m=make('input');t.append(make('h1','Declarații'),make('p','Alegi firma și luna. Harvest arată ce are de depus.'));
  c.value=client;c.onchange=()=>{client=c.value;open='';void load()};m.type='month';m.value=month;m.min='2000-01';m.onchange=()=>{if(m.value){month=m.value;open='';void load()}};const pick=make('div',undefined,'mf-pick');pick.append(labelled('Firma',c),labelled('Luna',m));head.append(t,pick);
  const box=make('div',undefined,'mf-body');box.dataset.desk='';
  if(!client)box.append(make('p',clients.length?'Alege firma ca să vezi declarațiile ei.':'Adaugă mai întâi un client.'));
  else if(!data)box.append(make('p','Se verifică firma…'));
  else{
   if(data.ask.length)questions(box);
   for(const d of data.declarations)box.append(card(d));
   if(!data.ask.length&&!data.declarations.length)box.append(make('p','Nicio declarație periodică pentru luna aceasta, după datele firmei.'));
   const known=data.declarations.map(d=>d.form+'|'+d.period),others=data.records.filter(r=>!known.includes(r.form_code+'|'+r.report_period));
   for(const r of others){const row=make('div',undefined,'mf-row'),a=make('div'),b=btn('Deschide fișa','btn secondary small');a.append(make('strong',r.form_code),make('small',r.report_period+' · termen '+ro(r.due_date)+' · '+STATES[r.state]));b.onclick=()=>void onOpen(client,month,r.id);row.append(a,b);box.append(row)}
   box.append(make('p','Declarațiile anuale și cele ocazionale (D101, D205, D212, situații financiare) nu apar aici: adaugă-le din „Fișa firmei”.','mini'));const b=btn('Fișa firmei','btn secondary small');b.onclick=()=>void onOpen(client,month,'');box.append(b);
  }
  root.replaceChildren(head,box);
 }
 root.classList.add('mf');void load();return ()=>{epoch++};
}
