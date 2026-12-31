// The D406 screen: choose the firm and the file from the computer, see what to correct, then ANAF's report on the same file.
import './saft-review.css';
import {reviewSaft,compareBalance,guessBalance,BALANCE_COLUMNS,REVIEW_BYTES} from './saft-review.js';
import {parseReport,locateReport,compareRuns,openParts,reportKey,REPORT_BYTES} from './saft-report.js';
import {versionPicker} from './validator-version-ui.js';
import {parseTable,cellCents} from './saga-compare.js';
import {mountSaftSource} from './saft-source-ui.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const field=(t,...els)=>{const l=make('label',t,'field');l.append(...els);return l},plural=(n,one,many)=>n+' '+(n===1?one:many);
const day=d=>d.split('-').reverse().join('.');
const STATES={ok:['ok','Completă'],empty:['check','Goală'],missing:['bad','Lipsește'],no_tag:['bad','Lipsește eticheta'],only_totals:['bad','Numai totaluri'],extra:['check','Neașteptată'],not_due:['','Nu se cere'],unknown:['check','Neverificată']};
const VERIFIER='https://static.anaf.ro/static/10/Anaf/Declaratii_R/406.html';
export function mountSaftReview(root,{api,post,clients,notify,initialClient=''}){
 let live=true,xml='',file=null,sha='',review=null,report=null,current='',runs=[],loading=null,epoch=0;
 const box=make('section',undefined,'panel section saft-review'),out=make('div'),after=make('div'),history=make('div'),error=make('p','','error');error.setAttribute('role','alert');
 const who=make('select'),pick=make('input'),form=make('div',undefined,'sr-form'),status=make('p');status.setAttribute('role','status');
 who.append(new Option('Alege firma',''),...clients.map(c=>new Option(c.name+' · '+c.cui,c.id)));who.value=clients.some(c=>c.id===initialClient)?initialClient:clients.length===1?clients[0].id:'';
 pick.type='file';pick.accept='.xml,text/xml,application/xml';form.append(field('Firma',who),field('Fișierul D406 (XML) din SAGA sau alt program',pick));
 box.append(make('h2','Verifică D406 înainte de ANAF'),make('p','Fișierul rămâne pe calculatorul tău. Harvest arată ce lipsește și ce nu se potrivește.'),form,status,error,out,after,history);
 const old=make('details',undefined,'panel section'),oldBody=make('div');old.append(make('summary','Dovezi păstrate în dosarul declarației'),oldBody);let stopOld=null;old.ontoggle=()=>{if(old.open&&!stopOld)stopOld=mountSaftSource(oldBody,{api,post,clients,notify,initialClient:who.value})||(()=>{})};root.replaceChildren(box,old);
 const client=()=>clients.find(c=>c.id===who.value),ok=n=>live&&root.isConnected&&n===epoch;
 function problems(list){
  const ul=make('ul',undefined,'sr-list');
  for(const p of list.slice(0,60)){const li=make('li');li.dataset.level=p.level;li.append(make('strong',p.title+(p.examples.length?' · '+p.count:'')));
   if(p.examples.length){const d=make('details');d.append(make('summary','Arată unde'));for(const e of p.examples)d.append(make('p','Rândul '+e.line+(e.what?' · '+e.what:'')));if(p.count>p.examples.length)d.append(make('p','Sunt arătate primele '+p.examples.length+'.'));li.append(d)}ul.append(li)}
  return ul;
 }
 function draw(){
  out.replaceChildren();after.replaceChildren();if(!review)return;const r=review,res=make('div',undefined,'sr-result');res.dataset.level=r.bad?'bad':r.check?'check':'ok';
  res.append(make('h3',r.bad?plural(r.bad,'problemă de corectat','probleme de corectat'):r.check?plural(r.check,'lucru de confirmat','lucruri de confirmat'):'Nicio problemă găsită de Harvest'),make('p',r.label+(r.period?' · '+day(r.period.start)+' – '+day(r.period.end):'')+' · '+plural(r.totals.transactions,'notă','note')+' · '+plural(r.totals.accounts,'cont','conturi')),make('p',r.bad?'Corectează în programul de contabilitate și exportă din nou.':'Urmează programul ANAF: numai el spune dacă fișierul poate fi depus.'));out.append(res);
  if(r.problems.length)out.append(problems(r.problems));
  const s=make('details'),ul=make('ul',undefined,'sr-sections');s.append(make('summary','Secțiunile raportului'));for(const x of r.sections){const [level,t]=STATES[x.state],li=make('li');li.dataset.state=level;li.append(make('span',x.label),make('strong',x.state==='ok'?String(x.records):t));ul.append(li)}s.append(ul);out.append(s);
  if(r.accounts.length)balance();
  duk();
 }
 function balance(){
  const d=make('details'),area=make('textarea'),map=make('div',undefined,'sr-form'),res=make('div'),err=make('p','','error');err.setAttribute('role','alert');area.rows=5;area.spellcheck=false;let rows=null,cols=null;
  const show=()=>{res.replaceChildren();err.textContent='';if(!rows)return;try{const c=compareBalance(review,rows.slice(1),cols,cellCents);res.append(make('h3',c.differences.length?plural(c.differences.length,'cont diferă','conturi diferă'):'Balanța corespunde: '+plural(c.same,'cont','conturi')));if(c.partial)res.append(make('p','Coloanele alese nu acoperă soldul inițial și rulajele, deci acelea nu sunt verificate.'));const ul=make('ul',undefined,'sr-list');for(const x of c.differences.slice(0,100)){const li=make('li');li.dataset.level='bad';li.append(make('strong',x.account),make('p',x.what));ul.append(li)}res.append(ul);if(c.differences.length>100)res.append(make('p','Primele 100 din '+c.differences.length+'.'))}catch(e){err.textContent=e.message}};
  area.oninput=()=>{if(!area.value.trim()){rows=null;map.replaceChildren();show();return}try{rows=parseTable(area.value)}catch(e){rows=null;map.replaceChildren();res.replaceChildren();err.textContent=e.message;return}cols=guessBalance(rows[0]);map.replaceChildren(...BALANCE_COLUMNS.map(([k,name])=>{const s=make('select');s.append(new Option('Nu există','-1'),...rows[0].map((h,i)=>new Option(h||'Coloana '+(i+1),i)));s.value=String(cols[k]);s.onchange=()=>{cols={...cols,[k]:Number(s.value)};show()};return field(name,s)}));show()};
  d.append(make('summary','Compară cu balanța din SAGA'),field('Copiază balanța aceleiași perioade din Excel, cu titlurile coloanelor',area),map,err,res);out.append(d);
 }
 function duk(){
  const h=make('h3','Rezultatul programului ANAF'),how=make('p','Deschide fișierul în DUKIntegrator, apoi alege aici raportul creat de el (.txt).'),link=make('a','Programul ANAF pentru D406 ↗','btn secondary'),f=make('input'),res=make('div'),err=make('p','','error'),save=make('button','Salvează verificarea','btn');err.setAttribute('role','alert');
  link.href=VERIFIER;link.target='_blank';link.rel='noopener noreferrer';f.type='file';f.accept='.txt,text/plain';save.type='button';report=null;
  let v=versionPicker(current,'Versiunea validatorului D406');
  const grid=make('div',undefined,'sr-form');grid.append(field('Raportul validatorului',f),v.node);
  // The file can be read before the firm's history arrives; offer the current version then, unless one was typed.
  if(!current)loading?.then(()=>{if(!live||!current||!v.node.isConnected||v.value())return;const next=versionPicker(current,'Versiunea validatorului D406');v.node.replaceWith(next.node);v=next});
  const same=()=>runs.find(x=>x.outcome!=='none'&&x.report===review.report&&x.starts===review.period?.start&&x.ends===review.period?.end&&x.segment===review.segment);
  f.onchange=async()=>{const x=f.files[0];res.replaceChildren();err.textContent='';report=null;if(!x)return;
   try{if(x.size>REPORT_BYTES)throw Error('Raportul este prea mare.');const b=await x.arrayBuffer();let t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(b)}catch{t=new TextDecoder('windows-1250').decode(b)}const got=locateReport(xml,parseReport(t));if(!live||!f.isConnected)return;
    if(got.unplaced&&got.unplaced===got.items.length)throw Error('Raportul nu se potrivește cu acest fișier. Alege raportul făcut pentru „'+file.name+'”.');report=got;
    const r=make('div',undefined,'sr-result');r.dataset.level=got.ok?'ok':'bad';r.append(make('h3',got.ok?'Programul ANAF: fără erori':plural(got.items.length,'eroare găsită de programul ANAF','erori găsite de programul ANAF')));
    const before=same();if(before&&!got.ok&&before.outcome==='errors'&&before.errors===before.items.length){const c=compareRuns(got.items.map(i=>({key:reportKey(i)})),before.items);r.append(make('p','Față de verificarea trecută: '+c.fixed+' rezolvate · '+c.left+' rămase · '+c.fresh+' noi.'))}
    if(before&&current&&before.validator!==current)r.append(make('p','Verificarea trecută a folosit '+before.validator+'; versiunea actuală este '+current+'.'));
    if(got.unplaced)r.append(make('p',plural(got.unplaced,'eroare nu are','erori nu au')+' loc în acest fișier. Verifică dacă raportul este al ultimei variante.'));res.append(r);
    const ul=make('ul',undefined,'sr-list');for(const i of got.items.slice(0,100)){const li=make('li');li.dataset.level=i.level==='warning'?'check':'bad';li.append(make('strong',(i.line?'Rândul '+i.line:'Fără rând')+(i.record?' · '+i.record:'')),make('p',i.message));ul.append(li)}res.append(ul);if(got.items.length>100||got.truncated)res.append(make('p','Sunt arătate primele 100.'));
   }catch(e){if(f.isConnected)err.textContent=e.message}};
  save.onclick=async()=>{err.textContent='';if(!review.report||!review.period||!review.segment||!review.segments||review.segment>review.segments){err.textContent='Fișierul nu spune ce raport sau ce perioadă conține. Corectează-l întâi.';return}if(review.problems.some(p=>p.id==='company')){err.textContent='Fișierul nu este confirmat ca fiind al acestei firme.';return}if(report&&!v.value()){err.textContent='Alege versiunea validatorului.';return}
   save.disabled=true;const items=(report?.items||[]).slice(0,300).map(i=>({key:reportKey(i).slice(0,900),message:i.message,record:i.record,line:i.line}));
   try{await post('/saft-runs',{client_id:who.value,report:review.report,starts:review.period.start,ends:review.period.end,segment:review.segment,segments:review.segments,file_name:file.name.slice(0,200),sha256:sha,bad:review.bad,checks:review.check,outcome:!report?'none':report.ok?'ok':'errors',validator:report?v.value():'',errors:report?.items.length||0,items,confirm:true});if(!live)return;notify('Verificarea este în istoricul firmei.');await loadRuns()}catch(e){if(save.isConnected)err.textContent=e.message}if(save.isConnected)save.disabled=false};
  const acts=make('div',undefined,'sr-actions');acts.append(save,link);after.append(h,how,grid,res,err,acts);
 }
 async function loadRuns(){
  const id=who.value;runs=[];history.replaceChildren();if(!id)return;try{const r=await api('/saft-runs?client='+encodeURIComponent(id));if(!live||id!==who.value)return;runs=r.runs;current=r.validator}catch{return}
  if(!runs.length)return;const d=make('details'),ul=make('ul',undefined,'sr-list');d.append(make('summary','Istoric · '+runs.length));
  for(const x of runs){const li=make('li');li.dataset.level=x.outcome==='errors'||x.bad?'bad':x.outcome==='ok'?'ok':'check';li.append(make('strong','D406 '+x.report+' · '+day(x.starts)+' – '+day(x.ends)+(x.segments>1?' · partea '+x.segment+' din '+x.segments:'')),make('p',(x.outcome==='none'?'Fără raport ANAF':x.outcome==='ok'?'ANAF: fără erori, '+x.validator:'ANAF: '+plural(x.errors,'eroare','erori')+', '+x.validator)+' · Harvest: '+plural(x.bad,'problemă','probleme')),make('p',x.file_name+' · '+new Date(x.created_at.replace(' ','T')+'Z').toLocaleString('ro-RO',{timeZone:'Europe/Bucharest',dateStyle:'short',timeStyle:'short'})+' · '+x.author));ul.append(li)}
  const last=runs[0];if(last.segments>1){const left=openParts(runs,last);history.append(make('p',left.length?'Părți fără verificare ANAF reușită: '+left.slice(0,20).join(', ')+(left.length>20?' și altele':'')+' din '+last.segments+'.':'Toate cele '+last.segments+' părți sunt fără erori în programul ANAF.'))}
  d.append(ul);history.append(d);
 }
 async function check(){
  const n=++epoch,f=pick.files[0];review=null;xml='';error.textContent='';draw();if(!f)return;if(!client()){error.textContent='Alege întâi firma.';return}
  if(f.size>REVIEW_BYTES){error.textContent='Fișierul depășește 120 MB. Exportă raportul pe părți.';return}
  status.textContent='Se verifică fișierul…';
  try{const b=await f.arrayBuffer(),hash=[...new Uint8Array(await crypto.subtle.digest('SHA-256',b))].map(x=>x.toString(16).padStart(2,'0')).join('');let t;try{t=new TextDecoder('utf-8',{fatal:true}).decode(b)}catch{throw Error('Fișierul nu este în format UTF-8.')}
   await new Promise(r=>setTimeout(r));if(!ok(n))return;const r=reviewSaft(t,{cui:client().cui});xml=t;file=f;sha=hash;review=r;draw()}
  catch(e){if(ok(n))error.textContent=e.message}finally{if(ok(n))status.textContent=''}
 }
 pick.onchange=check;who.onchange=()=>{void (loading=loadRuns());void check()};void (loading=loadRuns());
 return()=>{live=false;epoch++;xml='';stopOld?.()};
}
