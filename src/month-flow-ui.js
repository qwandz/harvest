import {pathStages} from './month-path-stages.js';
import {mountPaperRequests} from './paper-requests-ui.js';
import {folderSupported,savedFolder,chooseFolder,allowFolder,putFile} from './pc-folder.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const btn=(text,cls='btn')=>{const b=make('button',text,cls);b.type='button';return b};
const count=(n,one,many)=>n===1?'1 '+one:n+(n%100>=20||n%100===0&&n?' de ':' ')+many;
const money=n=>Number.isFinite(n)?new Intl.NumberFormat('ro-RO',{minimumFractionDigits:2,maximumFractionDigits:2}).format(n)+' lei':'';
/** Until the 25th an accountant is still closing the previous month. */
export function workMonth(today){const [y,m,d]=today.split('-').map(Number);return d>25?today.slice(0,7):m===1?(y-1)+'-12':y+'-'+String(m-1).padStart(2,'0')}
/** One line per supplier for all firms; a firm's own sales stay separate. */
export function teachGroups(items){
 const map=new Map();for(const x of items.filter(i=>i.state==='teach')){const k=x.own?x.client_id+'|own':x.seller;if(!map.has(k))map.set(k,{key:k,seller:x.seller,own:x.own,name:x.own?'Vânzări · '+x.firm:x.partner,n:0,firms:new Map()});const g=map.get(k);g.n++;g.firms.set(x.client_id,x.firm)}
 return [...map.values()].sort((a,b)=>b.n-a.n||a.name.localeCompare(b.name,'ro'));
}
const fold=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
/** Every client of the cabinet, the ones that need something first. */
export function clientRows(clients,items,news=[]){
 const by=new Map(clients.map(c=>[c.id,{id:c.id,name:c.name,cui:c.cui||'',teach:0,check:0,clean:0,ready:0,news:''}]));
 for(const x of items)if(by.has(x.client_id))by.get(x.client_id)[x.state]++;
 for(const n of news)if(by.has(n.client))by.get(n.client).news=n.text;
 return [...by.values()].map(r=>({...r,open:r.teach+r.check+r.clean+r.ready})).sort((a,b)=>!!b.news-!!a.news||b.open-a.open||a.name.localeCompare(b.name,'ro',{numeric:true}));
}
export function mountMonthFlow(root,{clients=[],owner='',api,post,notify,period,onPeriod,live,onDraw,resume=null,onLeave,onResumed}){
 let paths=new Map(),pathState='wait',items=[],hint={},step=resume?.step||'',epoch=0,busy=false,done=[],news=[],query=resume?.query||'',allClients=!!resume?.all,loading=true,error='',sagaReady=false,folder=null;
 const only=s=>items.filter(x=>x.state===s),firms=l=>new Set(l.map(x=>x.client_id)).size;
 const STEPS=[['teach','Decizii','Cont și TVA la furnizor nou'],['check','De verificat','Cer ochiul tău'],['clean','Curate','Trec toate controalele'],['ready','Gata de SAGA','Aprobate, nepredate']];
 async function load(keep=false){
  const k=++epoch;void loadPaths(k);loading=true;error='';if(!keep){items=[];done=[]}draw();const all=[],hints={};let after='';
  try{do{const r=await api('/month-flow?period='+period+(after?'&after='+encodeURIComponent(after):''));if(k!==epoch||!live())return;all.push(...r.items);Object.assign(hints,r.hint);after=r.next||''}while(after)}catch(e){if(k===epoch&&live()){loading=false;error=e.message;draw()}return}
  items=all;hint=hints;loading=false;if(!step||!only(step).length)step=['teach','clean','ready','check'].find(s=>only(s).length)||'clean';draw();
 }
 async function loadPaths(k){
  const all=new Map();let after='';pathState='wait';
  try{do{const r=await api('/month-path?period='+period+(after?'&after='+encodeURIComponent(after):''));if(k!==epoch||!live())return;for(const x of r.rows)all.set(x.id,x);after=r.next||''}while(after);paths=all;pathState='ready'}catch{if(k!==epoch||!live())return;paths=new Map();pathState='error'}
  if(!busy)redrawClients();
 }
 // Coming back from a stage puts the same firm, month and place on the screen again.
 const onPath=path=>[...root.querySelectorAll('.mf-path button')].find(x=>x.dataset.path===path);
 function settle(){
  if(!resume||loading||pathState==='wait'||!live())return;const r=resume;resume=null;onResumed?.();if(r.period!==period)return;
  // The list may be redrawn before the next frame, so the row is looked up only then.
  requestAnimationFrame(()=>{const b=onPath(r.path);if(!b)return;b.focus({preventScroll:true});window.scrollBy(0,b.getBoundingClientRect().top-r.top)});
 }
 const row=(title,small,...rest)=>{const r=make('div',undefined,'mf-row'),t=make('div');t.append(make('strong',title),make('small',small));r.append(t,...rest);return r};
 const run=async(b,fn)=>{if(busy)return;busy=true;b.disabled=true;b.setAttribute('aria-busy','true');try{await fn(b)}catch(e){if(live())notify(e.message)}finally{busy=false;if(live())await load(true)}};
 const confirmBox=(text,b)=>{const l=make('label',undefined,'flex'),c=make('input');c.type='checkbox';b.disabled=true;c.onchange=()=>{b.disabled=!c.checked};l.append(c,text);return l};
 const panels={
  teach(box){
   const groups=teachGroups(items);box.append(make('p','Alegi o dată. Harvest aplică regula la toate firmele de mai jos, luna aceasta și lunile următoare.'));
   for(const g of groups.slice(0,40)){
    const h=hint[g.seller],f=make('form',undefined,'mf-rule'),add=(label,el)=>{const l=make('label',label);l.append(el);f.append(l);return el},sel=(label,opts)=>{const s=make('select');for(const [v,t] of opts){const o=make('option',t);o.value=v;s.append(o)}return add(label,s)};
    const acc=add('Cont',make('input'));acc.required=true;acc.inputMode='decimal';acc.pattern='[0-9][0-9.]{1,24}';acc.value=!g.own&&h?h.account:'';acc.placeholder=g.own?'704':'628';
    const ded=sel('Deducere TVA',[['','Integrală'],['N50','50%'],['I','Fără']]),rev=sel('Taxare inversă',[['no','Nu'],['yes','Da']]),cash=sel('TVA la încasare',[['no','Nu'],['yes','Da']]),save=make('button','Salvează regula','btn secondary small');f.append(save);
    f.onsubmit=e=>{e.preventDefault();void run(save,async()=>{await post('/month-flow/rules',{supplier_cui:g.seller,account:acc.value.trim(),deduction:ded.value,reverse:rev.value,cash_vat:cash.value,clients:[...g.firms.keys()],confirm:true});notify('Regula este salvată pentru '+count(g.firms.size,'firmă','firme')+'.')})};
    const names=[...g.firms.values()];box.append(row(g.name,'CUI '+g.seller+' · '+count(g.n,'factură','facturi')+' · '+names.slice(0,3).join(', ')+(names.length>3?' și încă '+(names.length-3):'')+(!g.own&&h?' · contul '+h.account+' este folosit deja la '+count(h.firms,'firmă','firme'):''),make('span'),f));
   }
   if(groups.length>40)box.append(make('p','Primele 40 din '+groups.length+'. Următoarele apar pe măsură ce salvezi.'));
  },
  check(box){
   const list=only('check');for(const x of list.slice(0,60)){const b=btn('Verifică','btn secondary small');b.dataset.act='review:'+x.id;b.setAttribute('aria-label','Verifică factura '+x.number+' de la '+x.firm);box.append(row(x.firm+' · '+x.partner,x.number+(money(x.total)?' · '+money(x.total):'')+' · '+x.reason,b))}
   if(list.length>60)box.append(make('p','Primele 60 din '+list.length+'.'));
  },
  clean(box){
   const list=only('clean'),by=new Map();for(const x of list){const g=by.get(x.firm)||{n:0,t:0};g.n++;g.t+=x.total||0;by.set(x.firm,g)}
   box.append(make('p','Facturi electronice cu firma, liniile, TVA-ul și totalul verificate, fără duplicate, la furnizori pentru care ai decis deja contul.'));
   for(const [firm,g] of [...by].slice(0,100))box.append(row(firm,count(g.n,'factură','facturi')+' · '+money(g.t)));
   const b=btn('Aprobă '+count(list.length,'factură','facturi')),act=make('div',undefined,'mf-actions');b.onclick=()=>run(b,async()=>{let ok=0,skip=0;for(let i=0;i<list.length;i+=40){const r=await post('/month-flow/approve',{items:list.slice(i,i+40).map(({id,version})=>({id,version})),confirm:true});ok+=r.approved;skip+=r.skipped;b.textContent='Se aprobă… '+(ok+skip)+' din '+list.length}step='ready';notify(count(ok,'factură aprobată','facturi aprobate')+(skip?' · '+skip+' s-au schimbat și rămân în listă':'')+'.')});
   act.append(confirmBox('Confirm facturile de mai sus',b),b);box.append(act);
  },
  ready(box){
   const list=only('ready'),by=new Map();for(const x of list){if(!by.has(x.client_id))by.set(x.client_id,[]);by.get(x.client_id).push(x)}
   for(const l of by.values())box.append(row(l[0].firm,count(l.length,'factură','facturi')));
   const usePC=!sagaReady&&!!folder,label=usePC?'Pune în folderul SAGA · '+count(by.size,'firmă','firme'):sagaReady?'Trimite în SAGA WEB · '+count(by.size,'firmă','firme'):'Pregătește fișierele SAGA · '+count(by.size,'firmă','firme'),b=btn(label),act=make('div',undefined,'mf-actions');
   b.onclick=()=>run(b,async()=>{if(usePC&&!await allowFolder(folder))throw Error('Browserul nu a primit acces la folder. Încearcă din nou și alege „Permite”.');let n=0;for(const [client,l] of by)for(let i=0;i<l.length;i+=100){b.textContent='Se pregătește… '+(++n);const out={firm:l[0].firm};done.push(out);
    try{const r=await post('/month-flow/prepare',{period,client_id:client,ids:l.slice(i,i+100).map(({id,version})=>({id,version})),confirm:true});out.id=r.id;out.text=count(r.count,'factură','facturi')+' · fișier creat';if(usePC){try{const f=await fetch('/api/exports/'+r.id);if(!f.ok)throw Error('descarcă-l de aici');const name=/filename="?([^";]+)/.exec(f.headers.get('Content-Disposition')||'')?.[1]||'saga-'+r.id+'.xml';out.text=count(r.count,'factură','facturi')+' · în folder: '+await putFile(folder,clients.find(c=>c.id===client)||{cui:'',name:l[0].firm},name,await f.blob())}catch(e){out.text+=' · nu a ajuns în folder: '+e.message}}else if(sagaReady){try{const s=await post('/exports/'+r.id+'/saga',{confirm:true});out.text+=s.state==='queued'?' · în coada SAGA':s.state==='rejected'?' · respins de SAGA':' · verifică în SAGA înainte de retrimitere';if(s.state!=='queued')sagaReady=false}catch(e){out.text+=' · netrimis: '+e.message;sagaReady=false}}}catch(e){out.text=e.message}}});
   if(!sagaReady){
    if(folderSupported()){const p=make('div',undefined,'mf-actions'),c=btn(folder?'Schimbă folderul':'Alege folderul SAGA','btn secondary small');c.onclick=async()=>{try{folder=await chooseFolder(owner);draw()}catch(e){if(e.name!=='AbortError')notify('Folderul nu a putut fi deschis.')}};p.append(make('p',folder?'Folder pe acest calculator: '+folder.name+'. Fiecare firmă are subfolderul ei.':'Lucrezi în SAGA C? Alege o dată un folder de pe calculator, iar Harvest pune acolo fișierele, pe firme.'),c);box.append(p)}
    else box.append(make('p','Lucrezi în SAGA C? Deschide Harvest în Chrome sau Edge pe calculator ca să pună fișierele direct într-un folder.'));
   }
   act.append(confirmBox('Confirm predarea pentru aceste firme',b),b);box.append(act);
  }
 };
 const empty={teach:'Nicio decizie de luat.',check:'Nimic de verificat.',clean:'Nicio factură curată în așteptare.',ready:'Totul este predat.'};
 function draw(){
  if(!live())return;const head=make('div',undefined,'mf-head'),t=make('div'),l=make('label','Luna'),m=make('input');m.type='month';m.value=period;m.min='2000-01';m.onchange=()=>{if(m.value&&m.value!==period){root.querySelector('.mf-papers')?.remove();period=m.value;onPeriod(period);step='';void load()}};l.append(m);
  t.append(make('h2','Facturile lunii'),make('p',loading?'Se citesc toate firmele…':error||(!items.length?'Nicio factură de lucrat acum.':'')||count(items.length,'factură','facturi')+' de lucrat la '+count(firms(items),'firmă','firme')));if(error)t.lastChild.setAttribute('role','alert');head.append(t,l);
  const steps=make('div',undefined,'mf-steps');steps.setAttribute('role','group');steps.setAttribute('aria-label','Pașii lunii');
  // Four boxes with zero say nothing; they appear when there is an invoice to work on.
  steps.hidden=!items.length&&!done.length;
  STEPS.forEach(([id,title,sub],i)=>{const n=id==='teach'?teachGroups(items).length:only(id).length,b=btn('','');b.setAttribute('aria-pressed',step===id);b.append(make('b',(i+1)+'. '+title),make('strong',loading&&!items.length?'…':String(n)),make('small',sub));b.onclick=()=>{step=id;draw();root.querySelector('.mf-steps [aria-pressed=true]')?.focus({preventScroll:true})};steps.append(b)});
  const box=make('div',undefined,'mf-body');box.dataset.step=step;if(step&&only(step).length)panels[step](box);else if(!loading&&!error){if(items.length||done.length)box.append(make('p',empty[done.length&&!items.length?'ready':step]));else box.hidden=true}else if(loading)box.hidden=!items.length;else if(error){const b=btn('Încearcă din nou');b.onclick=()=>load();box.append(b)}
  if(done.length){const d=make('section');d.append(make('h3','Loturi pregătite acum'));if(!sagaReady)d.append(make('p','În SAGA C: fă un backup, deschide firma, apoi Diverse → Import date, alege fișierul din folderul firmei și verifică înainte de validare.'));for(const x of done){const a=make('a','Descarcă XML','btn secondary small');if(x.id)a.href='/api/exports/'+x.id;d.append(row(x.firm,x.text,x.id?a:make('span')))}box.append(d)}
  const papers=root.querySelector('.mf-papers'),held=root.contains(document.activeElement)&&document.activeElement.dataset.path;root.replaceChildren(head,steps,box,papers||clientList());if(held)onPath(held)?.focus({preventScroll:true});onDraw?.();settle();
 }
 function clientList(){
  const wrap=make('section',undefined,'mf-clients'),top=make('div',undefined,'mf-head'),l=make('label','Caută client'),q=make('input'),body=make('div');q.type='search';q.value=query;q.placeholder='Nume sau CUI';l.append(q);
  const add=btn('Adaugă client','btn secondary small');add.dataset.act='client-add';const ask=btn('Cere actele lipsă'),both=make('div',undefined,'mf-links');ask.className='btn secondary small mf-ask';ask.onclick=()=>{const p=make('section');wrap.replaceWith(p);mountPaperRequests(p,{api,post,period,live,onClose:()=>{p.replaceWith(clientList());onDraw?.()}});p.scrollIntoView({block:'start'})};both.append(ask,add);top.append(make('h2','Clienții mei · '+clients.length),l,both);
  const fill=()=>{
   const needle=fold(query).trim(),todo=r=>paths.has(r.id)?pathStages(paths.get(r.id),items).reduce((n,s)=>n+(s.urgent?1000:0)+(s.count||0),0):0;
   const rows=clientRows(clients,items,news).filter(r=>!needle||fold(r.name+' '+r.cui).includes(needle)).map(r=>({...r,todo:todo(r)})).sort((a,b)=>b.todo-a.todo);
   // Firms with nothing to do stay one press away instead of filling the screen.
   const shown=allClients||needle?rows:rows.slice(0,Math.max(8,Math.min(20,rows.filter(r=>r.todo||r.news).length)));body.replaceChildren();
   for(const r of shown){
    const acts=make('div',undefined,'mf-links');
    for(const [act,label] of [['client-hub','Mesaje'],['client-intake','Încarcă'],['client-funding','Finanțări']]){const b=btn(label,'btn secondary small');b.dataset.act=act+':'+r.id;b.setAttribute('aria-label',label+' · '+r.name);acts.append(b)}
    const line=row(r.name,pathState==='wait'?'Se citește…':pathState==='error'?'Starea lunii nu a putut fi citită. Reîncarcă pagina.':'',acts);if(pathState==='ready'&&paths.has(r.id))line.firstChild.append(stages(r));const open=make('a',r.name);open.href='#view=clients&firm='+encodeURIComponent(r.id);line.querySelector('strong').replaceChildren(open);if(r.news)line.firstChild.append(make('span',r.news,'mf-new'));body.append(line);
   }
   if(!rows.length)body.append(make('p','Niciun client găsit.'));
   if(shown.length<rows.length){const b=btn('Arată toți cei '+rows.length,'btn secondary');b.onclick=()=>{allClients=true;fill()};body.append(b)}
   if(wrap.isConnected)onDraw?.();
  };
  const stages=r=>{
   const g=make('div',undefined,'mf-path'),list=pathStages(paths.get(r.id),items),first=list.find(s=>s.state==='todo');g.setAttribute('role','group');g.setAttribute('aria-label','Luna la '+r.name);
   for(const s of list){
    const b=btn('','');b.dataset.path=r.id+'|'+s.id;b.dataset.state=s.state;b.title=s.text;b.setAttribute('aria-label',s.label+' · '+r.name+' · '+s.text);if(s===first)b.dataset.next='';if(s.urgent)b.dataset.urgent='';
    b.append(make('span',s.label),make('b',s.state==='todo'?String(s.count):s.state==='done'?'✓':'–'));
    if(s.act){b.dataset.act=s.act;b.dataset.month=period;if(s.statement)b.dataset.statement=s.statement}
    b.onclick=()=>{if(s.step){step=s.step;draw();root.querySelector('.mf-steps [aria-pressed=true]')?.focus();root.querySelector('.mf-steps')?.scrollIntoView({block:'start'})}else onLeave?.({path:b.dataset.path,firm:r.name,period,query,all:allClients,step,top:b.getBoundingClientRect().top})};
    g.append(b);
   }
   return g;
  };
  q.oninput=()=>{query=q.value;fill()};fill();wrap.append(top,body);return wrap;
 }
 const redrawClients=()=>{const old=root.querySelector('.mf-clients');if(live()&&old&&!old.contains(document.activeElement)){old.replaceWith(clientList());onDraw?.();settle()}};
 root.classList.add('mf');void load();if(folderSupported())void savedFolder(owner).then(h=>{if(h&&live()){folder=h;if(step==='ready'&&!busy)draw()}});void api('/notifications').then(r=>{news=r.items.filter(i=>i.group==='clients');if(!busy)redrawClients()}).catch(()=>{});void api('/saga/status').then(s=>{sagaReady=s.state==='ready'&&!s.retryAt;if(step==='ready'&&!busy)draw()}).catch(()=>{});
 return ()=>{epoch++};
}
