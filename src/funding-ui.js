// Funding for one firm: answer a few questions, see only what fits, prepare one file to the end.
import './funding.css';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const dmy=d=>String(d||'').split('-').reverse().join('.'),fold=s=>String(s).normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
const plural=(n,a,b)=>n===1?'1 '+a:n+(n%100>=20||n&&n%100===0?' de ':' ')+b;
const button=(t,fn,cls='btn secondary')=>{const b=make('button',t,cls);b.type='button';if(fn)b.onclick=fn;return b};
const field=(label,input,hint='')=>{const l=make('label',undefined,'fu-field');l.append(make('span',label));if(hint)l.append(make('small',hint));l.append(input);return l};
const link=(t,url)=>{const a=make('a',t);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a};
const fail=e=>{const p=make('p',e.message,'error');p.setAttribute('role','alert');return p};
const fold2=(title,...kids)=>{const d=make('details',undefined,'workflow-detail-disclosure fu-more');d.append(make('summary',title),...kids);return d};
/** Every step in order: who to call, which papers, where to file. */
const contactLine=c=>{const p=make('p',undefined,'fu-contact');p.append(make('strong',c.name));if(c.phone){const a=make('a',c.phone);a.href='tel:+4'+c.phone.replace(/\s/g,'');p.append(a)}if(c.email){const a=make('a',c.email);a.href='mailto:'+c.email;p.append(a)}if(c.url)p.append(link('Pagina de contact',c.url));if(c.note)p.append(make('small',c.note));return p};
const stepList=p=>{const o=make('ol',undefined,'fu-steps');for(const s of p.steps){const l=make('li');l.append(make('strong',s.title));if(s.text)l.append(make('p',s.text));if(s.contact)l.append(contactLine(s.contact));if(s.items?.length){const u=make('ul');for(const i of s.items)u.append(make('li',i));l.append(u)}if(s.link)l.append(link('Pagina oficială',s.link.url));o.append(l)}return o};
const KINDS=[['eu','Fonduri europene'],['investment','Investiții'],['credit','Credite'],['hiring','Angajări'],['training','Cursuri']];
const STATE={preparing:'În pregătire',submitted:'Depus',approved:'Aprobat',refused:'Respins',dropped:'Renunțat'},LOCAL={off:'Harvest AI este oprit în setări. Am așezat răspunsurile tale ca text de lucru.',figures:'Harvest AI a scris o cifră pe care nu i-a dat-o nimeni, așa că am păstrat doar răspunsurile tale.',unavailable:'Harvest AI nu a răspuns acum. Am așezat răspunsurile tale ca text de lucru.'};
const blanks=t=>(t.match(/\[de completat/g)||[]).length;
export function mountFunding(root,{api,post,clients,notify=()=>{},firm='',onFirm=()=>{}}){
 let data=null,open='',epoch=0,gone=false,all=false;const wide=new Set();const box=make('div',undefined,'fu');root.replaceChildren(box);
 const live=n=>!gone&&n===epoch&&root.isConnected,top=()=>{window.scrollTo({top:0});box.querySelector('h1')?.focus({preventScroll:true})};
 const title=(t,sub)=>{const h=make('header',undefined,'fu-head'),x=make('h1',t);x.tabIndex=-1;h.append(x);if(sub)h.append(make('p',sub));return h};
 const back=(t,fn)=>button('← '+t,fn,'dash-back');
 const go=id=>{firm=id;open='';all=false;wide.clear();onFirm(id);void load()};
 async function load(){
  const n=++epoch;box.replaceChildren(title('Finanțări'),make('p','Se încarcă…','mini'));
  try{const r=await api('/funding'+(firm?'?client='+encodeURIComponent(firm):''));if(!live(n))return;data=r;draw();top()}catch(e){if(live(n))box.replaceChildren(title('Finanțări'),fail(e),button('Încearcă din nou',()=>void load()))}
 }
 const draw=()=>{const c=firm&&data.cases?.find(c=>c.id===open);firm?c?drawCase(c):drawFirm():drawList()};
 const network=()=>{
  const d=make('div',undefined,'fu-net');
  for(const n of [...data.network].sort((a,b)=>!!a.region-!!b.region)){const r=make('div',undefined,'fu-row'),t=make('div');t.append(link(n.name,n.url),make('small',n.what+(n.region?' · '+n.region:'')));r.append(t,make('span',n.read?'urmărit de Harvest':'se verifică manual','fu-tag'));d.append(r)}
  return fold2('Cine finanțează firmele',d);
 };
 /** Calls read from the EU portal every day. Nobody has checked them for this firm, and the page says so. */
 const euCalls=()=>{
  if(!data.calls.length)return [];const d=make('div');d.append(make('p','Preluate zilnic de pe portalul UE. Nu sunt verificate pentru firmă: citește condițiile înainte.','mini'));
  for(const c of data.calls){
   const r=make('article',undefined,'fu-call'),acts=make('div',undefined,'fu-acts'),told=make('p',c.explained||'','fu-told'),t=make('h3',c.title);t.lang='en';told.hidden=!c.explained;
   r.append(t,make('small','Termen '+dmy(c.closes)+(c.project?' · '+c.project:'')),told);
   if(!c.explained){const b=button('Explică în română');b.setAttribute('aria-label','Explică în română · '+c.title);b.onclick=async()=>{const n=epoch;b.disabled=true;b.textContent='Citesc anunțul…';acts.querySelector('.error')?.remove();try{const x=await post('/funding/explain',{call:c.id});if(!live(n))return;c.explained=x.text;told.textContent=x.text;told.hidden=false;b.remove()}catch(e){if(live(n)){b.disabled=false;b.textContent='Explică în română';acts.append(fail(e))}}};acts.append(b)}
   const a=link('Pagina oficială',c.url);a.setAttribute('aria-label','Pagina oficială · '+c.title);acts.append(a);r.append(acts);d.append(r);
  }
  return [fold2('Apeluri europene noi, de verificat · '+data.calls.length,d)];
 };
 /** The whole list, whatever the firm: open programmes, daily calls and announced ones. */
 const everything=()=>{
  const d=make('div',undefined,'fu-list'),q=make('input'),kind=make('select'),body=make('div');q.type='search';q.placeholder='De exemplu: digital, energie, Cluj';for(const [v,t] of [['','Toate'],['ro','Românești'],['eu','Europene'],['fit','Potrivite unei firme']]){const o=make('option',t);o.value=v;kind.append(o)}
  let wideList=false;const fill=()=>{
   const n=fold(q.value).trim(),rows=data.catalogue.filter(p=>(!n||fold(p.name+' '+p.who+' '+p.benefit).includes(n))&&(!kind.value||(kind.value==='fit'?p.firms>0:p.eu===(kind.value==='eu')))),shown=wideList||n?rows:rows.slice(0,20);body.replaceChildren();
   for(const p of shown){const r=make('article',undefined,'fu-call'),h=make('h3',p.name),b=make('p',undefined,'fu-acts');if(p.eu&&p.lead)h.lang='en';r.append(h,make('small',p.who),make('small',p.benefit+' · Termen: '+p.limit));if(p.demand)r.append(make('small',p.demand,'fu-demand'));if(p.firms)b.append(make('span',plural(p.firms,'firmă potrivită','firme potrivite'),'fu-new'));b.append(make('span',p.lead?'de verificat în ghid':'condiții verificate','fu-tag'));const a=link('Pagina oficială',p.url);a.setAttribute('aria-label','Pagina oficială · '+p.name);b.append(a);r.append(b);body.append(r)}
   if(!rows.length)body.append(make('p','Nicio finanțare găsită.'));if(shown.length<rows.length)body.append(button('Arată toate cele '+rows.length,()=>{wideList=true;fill()}));
  };
  q.oninput=kind.onchange=fill;fill();d.append(field('Caută în listă',q),field('Arată',kind),body);
  if(data.soon.length){const s=make('div');for(const x of data.soon){const r=make('div',undefined,'fu-row'),t=make('div');t.append(make('strong',x.name),make('small',(/\d/.test(x.opens)?'Estimat: ':'Deschidere: ')+x.opens));r.append(t,link('Pagina oficială',x.url));s.append(r)}d.append(fold2('Se deschid în curând · '+data.soon.length,s))}
  return fold2('Toate finanțările deschise · '+data.catalogue.length,d);
 };
 const catalogue=()=>{const b=button('Caută în toate apelurile publice');b.dataset.act='grant-mode:discover';return b};
 function drawList(){
  const q=make('input'),body=make('div',undefined,'fu-list');q.type='search';q.placeholder='Nume sau CUI';
  const fill=()=>{
   const needle=fold(q.value).trim(),rows=data.firms.filter(f=>!needle||fold(f.name+' '+f.cui).includes(needle)).sort((a,b)=>b.fresh-a.fresh||b.cases-a.cases||b.fit-a.fit||b.lead-a.lead),shown=all||needle?rows:rows.slice(0,20);body.replaceChildren();
   for(const f of shown){const b=button('',()=>go(f.id),'fu-firm'),t=make('span');t.append(make('strong',f.name),make('small',[f.fresh&&plural(f.fresh,'nouă','noi'),f.cases&&plural(f.cases,'dosar început','dosare începute'),f.fit&&plural(f.fit,'finanțare se potrivește','finanțări se potrivesc'),f.lead&&plural(f.lead,'apel de verificat','apeluri de verificat')].filter(Boolean).join(' · ')||(f.ask?'Răspunde la câteva întrebări':'Nimic potrivit acum')),...(f.person?[make('small','Se ocupă '+f.person)]:[]));b.append(t,make('span','→'));body.append(b)}
   if(!rows.length)body.append(make('p',clients.length?'Nicio firmă găsită.':'Adaugă întâi o firmă la Clienți.'));
   if(shown.length<rows.length)body.append(button('Arată toate cele '+rows.length,()=>{all=true;fill()}));
  };
  q.oninput=fill;fill();const when=data.scanned?new Intl.DateTimeFormat('ro-RO',{day:'numeric',month:'long',hour:'2-digit',minute:'2-digit',timeZone:'Europe/Bucharest'}).format(new Date(data.scanned*1000)):'';
  box.replaceChildren(title('Finanțări','Harvest caută zilnic finanțări noi și le compară cu fiecare firmă. Când ceva se potrivește, primești o notificare.'),field('Caută firma',q),body,...(when?[make('p','Ultima analiză: '+when+'.','mini')]:[]),everything(),network(),catalogue());
 }
 const answer=async(k,v,el)=>{
  for(const b of el.querySelectorAll('button,select'))b.disabled=true;const n=epoch;
  try{const r=await post('/funding/facts',{client:firm,facts:{[k]:v},revision:data.revision});if(!live(n))return;data=r;draw();(box.querySelector('.fu-ask [data-first]')||box.querySelector('h1'))?.focus({preventScroll:true})}catch(e){if(live(n)){for(const b of el.querySelectorAll('button,select'))b.disabled=false;el.append(fail(e))}}
 };
 function ask(k,head){
  const q=data.options[k],s=make('section',undefined,'fu-ask'),opts=make('div',undefined,'fu-options'),now=data.facts[k];if(head)s.append(make('small',head));s.append(make('h2',q.text));if(q.hint)s.append(make('p',q.hint));opts.setAttribute('role','group');opts.setAttribute('aria-label',q.text);
  if(q.options.length>8){const x=make('select');x.setAttribute('aria-label',q.text);for(const [v,t] of [['','Alege'],...q.options]){const o=make('option',t);o.value=v;x.append(o)}x.value=now||'';x.onchange=()=>{if(x.value)void answer(k,x.value,s)};x.dataset.first='';opts.append(x)}
  else q.options.forEach(([v,t],i)=>{const b=button(t,()=>void answer(k,v,s),'fu-option');b.setAttribute('aria-pressed',String(now===v));if(!i)b.dataset.first='';opts.append(b)});
  s.append(opts);return s;
 }
 const card=(p,action)=>{const c=make('article',undefined,'fu-card'),l=make('p','Termen: '+p.limit,'fu-limit'),h=make('h3',p.name);if(p.eu&&p.lead)h.lang='en';if(data.fresh.includes(p.id))c.append(make('span','Nou','fu-new'));c.append(h,make('strong',p.benefit,'fu-benefit'),make('p',p.who));if(p.why.length)c.append(make('p','Se potrivește: '+p.why.join(', ')+'.','fu-why'));if(p.demand)c.append(make('p',p.demand,'fu-demand'));const s=fold2('Vezi pașii',stepList(p));s.querySelector('summary').setAttribute('aria-label','Vezi pașii · '+p.name);c.append(l,s,action);return c};
 async function start(p,b){
  const c=data.cases.find(c=>c.programme===p.id&&['preparing','submitted'].includes(c.state));if(c){open=c.id;draw();top();return}
  const n=epoch;b.disabled=true;try{const r=await post('/funding/open',{client:firm,programme:p.id});if(!live(n))return;data=r;open=r.case;draw();top()}catch(e){if(live(n)){b.disabled=false;b.after(fail(e))}}
 }
 function drawFirm(){
  const f=data.firm,by=new Map(data.programmes.map(p=>[p.id,p])),active=data.cases.filter(c=>['preparing','submitted'].includes(c.state)),started=new Set(active.map(c=>c.programme)),fit=data.yes.filter(id=>!started.has(id)).map(id=>by.get(id)),out=[back('Toate firmele',()=>go('')),title('Finanțări · '+f.name)];
  if(active.length){const s=make('section');s.append(make('h2','Dosare începute'));for(const c of active){const p=by.get(c.programme),b=button('',()=>{open=c.id;draw();top()},'fu-firm'),t=make('span');t.append(make('strong',p?.name||c.programme),make('small',STATE[c.state]+(p?' · '+progress(p,c).text:'')));b.append(t,make('span','→'));s.append(b)}out.push(s)}
  if(data.questions.length)out.push(ask(data.questions[0],data.pending===1?'Un răspuns poate deschide încă o finanțare':'Răspunsurile pot deschide încă '+plural(data.pending,'finanțare','finanțări')));
  const s=make('section');s.append(make('h2',fit.length?'Se potrivesc · '+fit.length:data.questions.length?'Răspunde la întrebare ca să vedem ce se potrivește':'Nicio altă finanțare potrivită acum'));
  if(fit.length)s.append(make('p','După răspunsurile date. Condițiile care se dovedesc cu acte sunt în fiecare dosar.','mini'));
  for(const [kind,label] of KINDS){
   const rows=fit.filter(p=>p.kind===kind),shown=wide.has(kind)?rows:rows.slice(0,3),grid=make('div',undefined,'fu-grid');if(!rows.length)continue;
   for(const p of shown){const b=button('Pregătește dosarul');b.setAttribute('aria-label','Pregătește dosarul · '+p.name);b.onclick=()=>void start(p,b);grid.append(card(p,b))}
   s.append(make('h3',label,'fu-kind'),grid);if(shown.length<rows.length)s.append(button('Încă '+(rows.length-shown.length)+' pentru '+label.toLowerCase(),()=>{const y=window.scrollY;wide.add(kind);draw();window.scrollTo(0,y)}));
  }
  out.push(s);
  const leads=data.leads.filter(id=>!started.has(id)).map(id=>by.get(id)),shownLeads=wide.has('leads')?leads:leads.slice(0,4);
  if(leads.length){
   const d=make('section'),g=make('div',undefined,'fu-grid');d.append(make('h2','De verificat · '+leads.length),make('p','Apeluri găsite automat pe portalurile oficiale. Domeniul și zona se potrivesc; condițiile finale sunt în ghid.','mini'));
   for(const p of shownLeads){let b;if(p.eu){b=link('Deschide anunțul',p.source.url);b.className='btn secondary'}else{b=button('Pregătește dosarul');b.onclick=()=>void start(p,b)}b.setAttribute('aria-label',(p.eu?'Deschide anunțul · ':'Pregătește dosarul · ')+p.name);g.append(card(p,b))}
   d.append(g);if(shownLeads.length<leads.length)d.append(button('Încă '+(leads.length-shownLeads.length)+' de verificat',()=>{const y=window.scrollY;wide.add('leads');draw();window.scrollTo(0,y)}));out.push(d);
  }
  if(data.advice.length){const a=make('section',undefined,'fu-advice'),u=make('ul');a.append(make('h2','Recomandări pentru firmă'));for(const t of data.advice)u.append(make('li',t));a.append(u);out.push(a)}
  out.push(...euCalls());
  if(data.soon.length){const d=make('div');for(const x of data.soon){const r=make('div',undefined,'fu-row'),t=make('div');t.append(make('strong',x.name),make('small',(/\d/.test(x.opens)?'Estimat: ':'Deschidere: ')+x.opens));if(x.note)t.append(make('small',x.note));r.append(t,link('Pagina oficială',x.source.url));d.append(r)}out.push(fold2('Se deschid în curând · '+data.soon.length,d))}
  const given=make('div',undefined,'fu-given');for(const k of Object.keys(data.options).filter(k=>data.facts[k]))given.append(ask(k,data.from[k]==='profile'?'Luat din datele firmei':''));
  if(given.children.length)out.push(fold2('Schimbă răspunsurile',given));
  const closed=data.cases.filter(c=>!active.includes(c));if(closed.length){const d=make('div');for(const c of closed){const r=make('div',undefined,'fu-row'),t=make('div');t.append(make('strong',by.get(c.programme)?.name||c.programme),make('small',STATE[c.state]+(c.reference?' · nr. '+c.reference:'')));r.append(t);d.append(r)}out.push(fold2('Dosare închise · '+closed.length,d))}
  out.push(network(),make('p','Condițiile au fost citite pe paginile oficiale la '+dmy(data.checked)+'.','mini'));box.replaceChildren(...out);
 }
 const progress=(p,c)=>{const total=p.firm.length+p.cabinet.length+p.confirm.length,n=c.done.length;return {n,total,text:n+' din '+total+' gata'}};
 async function save(c,patch,ok){const n=epoch;const r=await post('/funding/save',{id:c.id,revision:data.cases.find(x=>x.id===c.id).revision,...patch});if(!live(n))return false;data=r;if(ok)notify(ok);return true}
 function drawCase(c){
  const p=data.programmes.find(p=>p.id===c.programme),f=data.firm;if(!p){open='';drawFirm();return}
  const bar=make('div',undefined,'fu-bar'),fill=make('i'),said=make('strong'),count=()=>{const g=progress(p,data.cases.find(x=>x.id===c.id));said.textContent=g.text;fill.style.width=Math.round(g.n/g.total*100)+'%'};bar.append(fill);count();
  const facts=make('dl',undefined,'fu-facts');for(const [k,v] of [['Primești',p.benefit],['Termen',p.limit],['Se depune la',p.where]]){const d=make('div');d.append(make('dt',k),make('dd',v));facts.append(d)}
  const head=title(p.name,f.name),closed=c.state!=='preparing',err=make('div');
  const check=(id,label,note='')=>{const l=make('label',undefined,'fu-check'),x=make('input'),t=make('span',label);x.type='checkbox';x.checked=c.done.includes(id);x.disabled=closed;if(note)t.append(make('small',note));x.onchange=async()=>{const now=data.cases.find(y=>y.id===c.id),done=x.checked?[...now.done,id]:now.done.filter(y=>y!==id);x.disabled=true;err.replaceChildren();try{if(await save(c,{done}))count()}catch(e){x.checked=!x.checked;err.replaceChildren(fail(e))}finally{x.disabled=false}};l.append(x,t);return l};
  const part=(n,t,...kids)=>{const s=make('section',undefined,'fu-part');s.append(make('h2',n+'. '+t),...kids);return s};
  // 1. the firm
  const mine=make('div');for(const [k,t] of p.firm){const a=c.asked[k];mine.append(check('f-'+k,t,a?(a.status==='done'?'Primit':a.status==='submitted'?'Trimis de client, de verificat':'Cerut clientului, termen '+dmy(a.due)):''))}
  const left=()=>p.firm.filter(([k])=>!c.asked[k]&&!data.cases.find(x=>x.id===c.id).done.includes('f-'+k)).map(x=>x[0]),missing=left(),links=make('div',undefined,'fu-acts');
  if(missing.length&&!closed){
   const day=make('input');day.type='date';day.min=data.today;day.value=new Date(Date.parse(data.today)+7*864e5).toISOString().slice(0,10);
   if(f.account){const b=button('Cere clientului ce lipsește');b.onclick=async()=>{const n=epoch;b.disabled=true;err.replaceChildren();try{const r=await post('/funding/request',{id:c.id,items:left(),due_date:day.value});if(!live(n))return;data=r;notify('Cererea a ajuns la client.');const y=window.scrollY;draw();window.scrollTo(0,y)}catch(e){b.disabled=false;err.replaceChildren(fail(e))}};links.append(field('Termen pentru client',day),b)}
   else mine.append(make('p','Firma nu are cont de client. Poți fotografia actele tu sau o poți invita din „Mesaje”.','mini'));
  }
  const photo=button('Fotografiază acte');photo.dataset.act='client-intake:'+f.id;if(!closed)links.append(photo);
  // 2. the accountant
  const ours=make('div');for(const [k,t] of p.cabinet)ours.append(check('c-'+k,t));if(p.kind==='credit'||p.kind==='investment'||p.kind==='eu')ours.append(make('p',p.kind==='credit'?'Banca poate cere și alte documente.':'Lista completă este în ghidul apelului.','mini'));
  const conf=make('div');p.confirm.forEach((t,i)=>conf.append(check('k-'+i,t)));
  // 5. filing
  const file=make('div');file.append(make('p',p.where+'. '+p.how));{const a=link('Deschide pagina oficială',p.source.url);a.className='btn secondary';file.append(a)}if(p.after)file.append(make('p',p.after));
  if(c.state==='preparing'){
   const form=make('form'),on=make('input'),ref=make('input'),go=make('button','Consemnează depunerea','btn secondary');on.type='date';on.max=data.today;on.required=true;ref.required=true;ref.maxLength=120;go.type='submit';const g=make('div',undefined,'fu-acts');g.append(field('Data depunerii',on),field('Numărul de înregistrare primit',ref),go);form.append(g);
   form.onsubmit=async e=>{e.preventDefault();go.disabled=true;err.replaceChildren();try{if(await save(c,{state:'submitted',submitted_on:on.value,reference:ref.value},'Depunerea a fost consemnată.')){draw();top()}}catch(x){go.disabled=false;err.replaceChildren(fail(x))}};file.append(form);
  }else if(c.state==='submitted'){
   file.append(make('p','Depus la '+dmy(c.submitted_on)+' · nr. '+c.reference));const g=make('div',undefined,'fu-acts');for(const [s,t] of [['approved','A fost aprobat'],['refused','A fost respins']])g.append(button(t,async()=>{try{if(await save(c,{state:s},'Răspunsul a fost consemnat.')){open='';draw();top()}}catch(x){err.replaceChildren(fail(x))}}));file.append(g);
  }
  const drop=make('div');if(c.state==='preparing'||c.state==='submitted')drop.append(button('Renunță la dosar',async()=>{if(!confirm('Renunți la acest dosar? Rămâne în istoric.'))return;try{if(await save(c,{state:'dropped'},'Dosarul a fost închis.')){open='';draw();top()}}catch(x){err.replaceChildren(fail(x))}},'btn secondary small'));
  const doc=make('div');drawDocument(doc,c,p,closed);
  const call=make('section',undefined,'fu-part');call.append(make('h2','Întâi întreabă'),make('p',p.steps[0].text),contactLine(p.contact));
  const progressBox=make('div',undefined,'fu-progress');progressBox.append(said,bar);
  box.replaceChildren(back('Finanțări · '+f.name,()=>{open='';draw();top()}),head,facts,progressBox,err,...(p.lead?[make('p','Apel găsit automat. Citește ghidul înainte să strângi actele: lista de mai jos este cea obișnuită, nu cea oficială.','notice')]:[]),...(p.demand?[make('p',p.demand,'mini')]:[]),call,part(1,'De la firmă',mine,links),part(2,'De la tine',ours),part(3,p.document.title,doc),part(4,'Verifică înainte să depui',conf),part(5,'Depune dosarul',file),drop,make('p','Condițiile au fost citite pe pagina oficială la '+dmy(p.checked)+'. Decizia aparține instituției sau băncii.','mini'));
 }
 function drawDocument(doc,c,p,closed){
  const type=p.document,now=()=>data.cases.find(x=>x.id===c.id),plan={...now().plan},has=type.sections.some(([k])=>plan[k]),err=make('div'),status=make('p',undefined,'mini');status.setAttribute('role','status');doc.replaceChildren();
  if(!closed){
   const form=make('form',undefined,'fu-form'),x={};for(const q of type.questions){const i=make(q.rows>1?'textarea':'input');if(q.rows>1)i.rows=q.rows;i.maxLength=1000;i.value=now().project[q.id]||'';x[q.id]=i;form.append(field(q.label,i,q.hint))}
   const write=make('button',has?'Scrie din nou cu Harvest AI':'Scrie documentul cu Harvest AI',has?'btn secondary':'btn');write.type='submit';form.append(write);
   form.onsubmit=async e=>{
    e.preventDefault();if(has&&!confirm('Textul de acum va fi înlocuit, cu tot cu modificările tale. Continui?'))return;const n=epoch;for(const el of form.elements)el.disabled=true;err.replaceChildren();
    try{
     if(!await save(c,{project:Object.fromEntries(Object.entries(x).map(([k,i])=>[k,i.value]))}))return;const made={};let why='';
     for(const [i,[k,t]] of type.sections.entries()){status.textContent='Harvest AI scrie: '+t+' ('+(i+1)+' din '+type.sections.length+')…';const r=await post('/funding/draft',{id:c.id,section:k});if(!live(n))return;made[k]=r.text;if(r.mode==='local'&&r.section!=='firm')why||=r.reason}
     if(!await save(c,{plan:made},'Documentul este scris. Citește-l înainte să-l trimiți.'))return;drawDocument(doc,c,p,closed);if(why)doc.prepend(make('p',LOCAL[why]||LOCAL.unavailable,'notice'));doc.scrollIntoView({block:'start'});
    }catch(x2){if(live(n)){status.textContent='';for(const el of form.elements)el.disabled=false;err.replaceChildren(fail(x2))}}
   };
   if(has)doc.append(fold2('Răspunsurile pentru document',form));else doc.append(make('p','Răspunde pe scurt. Harvest AI scrie documentul din răspunsuri și din datele firmei și marchează ce lipsește.'),form);doc.append(status,err);
  }
  if(!has){if(closed)doc.append(make('p','Nu a fost scris niciun document.'));return}
  const g=now().figures,note=make('p',undefined,'notice'),areas={};if(g?.from)doc.append(make('p','Cifrele din Harvest sunt din facturile aprobate, '+g.from+' – '+g.to+'.','mini'));doc.append(note);
  const tell=()=>{const n=type.sections.reduce((s,[k])=>s+blanks(areas[k].value),0);note.hidden=!n;note.textContent=(n===1?'Mai este ':'Mai sunt ')+plural(n,'loc de completat, marcat','locuri de completat, marcate')+' cu „[de completat…]”.'};
  const size=a=>{a.style.height='auto';a.style.height=a.scrollHeight+4+'px'};
  for(const [k,t] of type.sections){const a=make('textarea');a.value=plan[k]||'';a.maxLength=6000;a.readOnly=closed;a.oninput=()=>{size(a);tell();keep.disabled=false};areas[k]=a;doc.append(field(t,a))}
  const values=()=>Object.fromEntries(Object.entries(areas).map(([k,a])=>[k,a.value])),acts=make('div',undefined,'fu-acts'),keep=button('Salvează modificările',async()=>{keep.disabled=true;err.replaceChildren();try{await save(c,{plan:values()},'Modificările au fost salvate.')}catch(e){keep.disabled=false;err.replaceChildren(fail(e))}});keep.disabled=true;
  const word=button('Descarcă în Word',async()=>{const {docxFile}=await import('./docx-file.js'),bytes=docxFile({title:type.title,subtitle:data.firm.name+' · CUI '+data.firm.cui+' · '+p.name,sections:type.sections.map(([k,t])=>[t,areas[k].value])}),a=make('a');a.href=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.wordprocessingml.document'}));a.download=(type.title+' '+data.firm.name).replace(/[^\p{L}\p{N}]+/gu,'-').slice(0,90)+'.docx';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),5000)},'btn');
  if(!closed)acts.append(keep);acts.append(word);doc.append(acts);tell();requestAnimationFrame(()=>Object.values(areas).forEach(size));
 }
 void load();return ()=>{gone=true;epoch++};
}
