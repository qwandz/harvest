import {describeAnafAttempt} from './anaf-auth-diagnostics.js';
import {ANAF_AUTH,validCredential} from './integrations.js';
import {anafLinkPanel} from './anaf-link-ui.js';
import {mountAccessRequest} from './platform-ui.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const button=(text,action,cls='btn secondary')=>{const n=make('button',text,cls);n.type='button';if(action)n.onclick=action;return n};
const link=(text,href,cls='btn secondary')=>{const n=make('a',text,cls);n.href=href;n.target='_blank';n.rel='noopener noreferrer';return n};
const field=(text,input)=>{const n=make('label',text,'field');n.append(input);return n};
const input=(name,type,value='')=>{const n=make('input');n.name=name;n.type=type;n.value=value;n.required=true;n.autocomplete='off';n.spellcheck=false;n.autocapitalize='none';return n};
const checkbox=text=>{const box=input('confirm','checkbox');const label=make('label',undefined,'institution-confirm wizard-confirm');label.append(box,document.createTextNode(' '+text));return {box,label}};
const section=(n,title,sub,state='pending')=>{const el=make('section',undefined,'wizard-step');el.dataset.state=state;const head=make('header',undefined,'wizard-step-head'),description=make('div');head.append(make('span',String(n),'connection-step-number'),description);description.append(make('h3',title),make('p',sub,'muted'));el.append(head);const body=make('div',undefined,'wizard-step-body');el.append(body);return {el,body}};
const note=(text)=>make('p',text,'notice');
const pill=(text,tone='neutral')=>{const n=make('span',text,'connection-status');n.dataset.tone=tone;return n};
const select=(options,value)=>{const n=make('select');for(const [v,l] of options){const o=make('option',l);o.value=v;n.append(o)}n.value=value??'';return n};
const ANAF_REG='https://spv.anaf.ro/public/inregistrare_v2?language=ro&pasActivId=PAS2_DEV';
const ANAF_LOGIN='https://spv.anaf.ro/public/autentificare_v2?language=ro';
const ANAF_DOC='https://static.anaf.ro/static/10/Anaf/Informatii_R/API/Oauth_procedura_inregistrare_aplicatii_portal_ANAF.pdf';
const SAGA_WEB='https://web.sagasoft.ro/';
const SAGA_DOC='https://web.sagasoft.ro/DocumentatieAPI';
export function cabinetConnectionState(provider,status,checks,clientId,pilot=false){
 if(pilot)return {text:'Pilot · fără conectare reală',tone:'neutral'};
 if(provider==='anaf'){
  if(!status?.encryptionReady)return {text:'Configurare securizată necesară',tone:'pending'};
  if(!status.configured)return {text:'1 · Client ID și Client Secret',tone:'pending'};
  if(status.callbackMatches===false)return {text:'Callback URL de actualizat',tone:'failed'};
  if(!status.connected)return {text:'2 · Autorizează certificatul',tone:'pending'};
 }else{
  if(status?.state==='sending')return {text:'Operațiune în curs',tone:'pending'};
  if(status?.state==='reauthorize')return {text:'Cheie nouă necesară',tone:'failed'};
  if(!status?.configured)return {text:'Configurare securizată necesară',tone:'pending'};
  if(!status.connected||status.state!=='ready')return {text:'1 · Introdu cheia WEB',tone:'pending'};
 }
 if(!clientId)return {text:'Acces salvat · alege firma pentru test',tone:'pending'};
 const check=checks.find(x=>x.provider===provider&&x.client_id===clientId);
 if(check?.state==='verified')return {text:'Verificat pentru firma aleasă',tone:'good'};
 if(check?.state==='failed')return {text:'Accesul firmei neconfirmat',tone:'failed'};
 return {text:'3 · Testează accesul firmei',tone:'pending'};
}
// The next step is a presentation choice only. Credentials, provider readiness
// and per-firm verification are still decided by the existing wizard predicates.
export function connectionStepFocus(provider,{configured=false,authorized=false,connected=false,edition='web',editionSelected=true,edit=false,callbackMatches=true}={}){
 if(provider==='anaf')return !configured||edit||callbackMatches===false?1:!authorized?2:3;
 return !editionSelected&&!connected?1:edition==='desktop'?2:!connected||edit?2:3;
}
function focusWizardStages(body,focus){
 const steps=[...body.querySelectorAll('.wizard-step')];
 steps.forEach((el,i)=>{
  const n=i+1,b=el.querySelector('.wizard-step-body'),head=el.querySelector('.wizard-step-head');
  if(!b||!head)return;
  el.classList.toggle('wizard-current',n===focus);
  if(n===focus){el.setAttribute('aria-current','step');head.append(make('span','Pasul curent','wizard-step-state'));return;}
  const state=el.dataset.state,details=make('details',undefined,'wizard-step-disclosure');
  const label=state==='done'?'Finalizat · gestionează setările':n>focus?'Pas ulterior · vezi condițiile':'Vezi sau schimbă opțiunea';
  const summary=make('summary',label);details.append(summary);
  while(b.firstChild)details.append(b.firstChild);b.append(details);
 });
}
export function validateAuthorizationUrl(raw,origin){
 const u=new URL(raw);if(['response_type','redirect_uri','state','client_id'].some(k=>u.searchParams.getAll(k).length!==1)||u.origin!==new URL(ANAF_AUTH).origin||u.pathname!==new URL(ANAF_AUTH).pathname||u.username||u.password||u.hash||
 u.searchParams.get('response_type')!=='code'||u.searchParams.get('redirect_uri')!==new URL('/api/anaf/callback',origin).href||
 !u.searchParams.get('state')||!u.searchParams.get('client_id'))throw Error('Adresa de autorizare ANAF nu a putut fi verificată. Nu continua.');
 return u.href;
}
export function mountCabinetConnectionWizard(root,{provider,api,post,clients=[],clientId='',pilot=false,today,initialStatus,checks=[],onClient=()=>{},onStatus=()=>{},authResult='',onNavigate=(url)=>{location.href=url}}){
 if(!root||!['anaf','saga'].includes(provider))return;let alive=true,working=false,status=initialStatus||{},records=checks,selected=clients.some(x=>x.id===clientId)?clientId:'',edit=false,edition=provider==='saga'?'web':'',editionSelected=false,message='',error='',fresh=false,issued='',stopAccess=null;
 let view=make('div',undefined,'connection-wizard'),header=make('div',undefined,'wizard-header'),body=make('div',undefined,'wizard-body'),feedback=make('div',undefined,'wizard-feedback');feedback.setAttribute('aria-live','polite');root.replaceChildren(view);view.append(header,feedback,body);
 const live=()=>alive&&root.isConnected, getClient=()=>clients.find(x=>x.id===selected), state=()=>cabinetConnectionState(provider,status,records,selected,pilot);
 function report(text,isError=false){if(!live())return;message=isError?'':text;error=isError?text:'';renderFeedback();if(isError){feedback.tabIndex=-1;feedback.focus({preventScroll:true});feedback.scrollIntoView({block:'nearest'});}}
 function focusStep(query){const step=body.querySelector(query);if(!step)return;step.tabIndex=-1;step.focus({preventScroll:true});step.scrollIntoView({block:'nearest',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
 function renderFeedback(){feedback.replaceChildren();if(error){const p=make('p',error,'error wizard-error');p.setAttribute('role','alert');feedback.append(p)}else if(message)feedback.append(make('p',message,'notice wizard-success'))}
 function lock(on){working=on;view.setAttribute('aria-busy',String(on));for(const el of view.querySelectorAll('button,input,select,textarea')){if(on&&!el.disabled){el.dataset.wizardBusy='1';el.disabled=true}else if(!on&&el.dataset.wizardBusy){el.disabled=false;delete el.dataset.wizardBusy}}}
 async function refresh({render=true}={}){const [s,k]=await Promise.all([api('/'+provider+'/status'),api('/integrations/status')]);if(!live())return false;status=s;records=k.checks||[];fresh=true;onStatus(provider,s,records);if(render)paint();return true}
 async function act(fn){if(working||!live())return;lock(true);report('');try{await fn()}catch(e){if(live()){try{if(!pilot)await refresh()}catch{fresh=false;paint()}report(e.message||'Operațiunea nu a fost confirmată. Reîncarcă starea și încearcă din nou.',true)}}finally{if(live())lock(false)}}
 const safePost=(path,b)=>{if(pilot)throw Error('Pilotul nu permite chei sau apeluri reale.');return post(path,b)};
 function submit(form,text,fn){const b=make('button',text,'btn');b.type='submit';form.append(b);form.onsubmit=e=>{e.preventDefault();if(!working&&form.reportValidity())void act(fn)};return b}
 function currentRecord(){return records.find(x=>x.provider===provider&&x.client_id===selected)}
 function pickCompany(n,title,description,available){
  const step=section(n,title,description,currentRecord()?.state==='verified'?'done':available?'active':'pending');const b=step.body;
  if(!available){b.append(note(provider==='anaf'?'Autorizează certificatul înainte să verifici firmele.':'Salvează cheia WEB înainte să verifici firmele.'));return {el:step.el,body:b,form:null}}
  const company=select([['','Alege firma'],...clients.map(c=>[c.id,c.name+' · '+c.cui])],selected);company.name='client_id';company.required=true;
  const form=make('form',undefined,'wizard-form');form.append(field('Firmă pentru test (nu pentru conectarea cabinetului)',company));company.onchange=()=>{if(working)return;selected=company.value;onClient(selected);message='';error='';paint()};
  if(!clients.length){const go=button('Adaugă o firmă');go.dataset.act='client-add';b.append(note('Nu există firme în portofoliu. Poți salva profilul și autoriza cabinetul acum; adaugă o firmă înainte de testul de acces.'),go);return {el:step.el,body:b,form:null}}
  const c=getClient();b.append(form);if(c){const saved=currentRecord();if(saved){const p=make('div',undefined,'wizard-check');p.append(pill(saved.state==='verified'?'Ultimul test confirmat':'Ultimul test neconfirmat',saved.state==='verified'?'good':'failed'),make('p',saved.message||'Rezultat salvat'),make('small',(saved.checked_at||'')+' UTC · accesul poate expira'));b.append(p)}}else b.append(make('p','Alege o firmă din portofoliu. Autorizația nu implică automat acces la orice CUI.','mini'));
  return {el:step.el,body:b,form};
 }
 function portfolio(){const el=make('details',undefined,'wizard-portfolio');el.append(make('summary','Verificări pe portofoliu ('+clients.length+')'));const list=make('div',undefined,'wizard-portfolio-list');for(const c of clients){const row=make('div',undefined,'wizard-portfolio-row'),r=records.find(x=>x.provider===provider&&x.client_id===c.id),b=button(c.name+' · '+c.cui,()=>{if(!working){selected=c.id;onClient(selected);paint();body.querySelector('.wizard-test-step')?.scrollIntoView({block:'nearest'})}},'btn secondary small');row.append(b,pill(r?.state==='verified'?'Verificat':r?.state==='failed'?'Neconfirmat':'Netestat',r?.state==='verified'?'good':r?.state==='failed'?'failed':'neutral'));list.append(row)}el.append(list);return el}
 function paint(){
  if(!live())return;header.replaceChildren();body.replaceChildren();renderFeedback();const title=make('div');title.append(make('span','CONECTAREA CABINETULUI','eyebrow'),make('h2',provider==='anaf'?'ANAF · e-Factura':'SAGA · conectare'),make('p',provider==='anaf'?'Un singur profil de aplicație și certificat pentru cabinet. Verifici apoi firmele pe CUI.':'O cheie WEB pentru firmele autorizate. Desktop funcționează prin fișiere, fără cheie.','muted'));header.append(title,pill(state().text,state().tone));
  if(pilot){body.append(note('Cont pilot: nu introduce chei, certificat, parole sau informații reale. Conectarea la servicii reale este blocată.'));stopAccess?.();const access=make('section');body.append(access);stopAccess=mountAccessRequest(access,{api,post,notify:text=>report(text)})}
  if(provider==='anaf'){
   const ready=!pilot&&fresh&&status.encryptionReady===true,configured=status.configured===true,callback=status.callback||location.origin+'/api/anaf/callback',authorized=configured&&status.connected===true&&status.callbackMatches!==false;
   const setup=section(1,'Profilul Harvest la ANAF','Pas de administrator, o singură dată pentru cabinet. Contabilul nu creează un profil pentru fiecare firmă.',configured?'done':'active');
   if(!configured||edit||status.callbackMatches===false||pilot){setup.body.classList.add('wizard-credential-grid');
    const instructions=make('div',undefined,'wizard-instructions');instructions.append(make('p','Deschide portalul pentru dezvoltatori ANAF. Înregistrează contul dacă nu ai unul sau autentifică-te și deschide Profil OAuth. Completează:'));
    const info=make('dl',undefined,'wizard-kv');for(const [k,v] of [['Denumire aplicație','Harvest Conta'],['Serviciu','E-Factura'],['Callback URL',callback]]){info.append(make('dt',k),make('dd',v))}instructions.append(info,link('Înregistrare dezvoltatori ANAF ↗',ANAF_REG,'btn'),link('Am cont ANAF · Autentificare ↗',ANAF_LOGIN),link('Ghid oficial (cu imagini) ↗',ANAF_DOC));const read=input('callback','text',callback);read.readOnly=true;read.required=false;read.setAttribute('aria-label','Callback URL de copiat');const copy=button('Copiază adresa Callback',async()=>{try{await navigator.clipboard.writeText(callback);report('Adresa callback a fost copiată.')}catch{read.focus();read.select();report('Adresa este selectată. Apasă Ctrl+C sau Copiază.')}});instructions.append(read,copy,make('p','Apasă Generare Client ID în ANAF. Copiază ID-ul și secretul în câmpurile de mai jos, nu în chat.','mini'));setup.body.append(instructions);
    const form=make('form',undefined,'wizard-form'),cid=input('client_id','text'),cs=input('client_secret','password');cid.minLength=8;cs.minLength=8;cid.maxLength=2048;cs.maxLength=2048;cs.autocomplete='new-password';form.append(field('Client ID (din Profil OAuth ANAF)',cid),field('Client Secret (din Profil OAuth ANAF)',cs));
    if(configured)form.append(note('Înlocuirea profilului șterge autorizarea locală și verificările ANAF pentru cabinet. Reautorizează certificatul după salvare.'));
    const save=submit(form,'Salvează profilul ANAF',async()=>{if(!ready)throw Error('Configurarea reală nu este disponibilă.');const id=cid.value.trim(),secret=cs.value.trim();if(!validCredential(id)||!validCredential(secret))throw Error('Introdu Client ID și Client Secret exact cum apar în ANAF.');if(configured&&!window.confirm('Înlocuiești profilul și elimini autorizarea locală ANAF?'))return;
      try{await safePost('/anaf/config',{client_id:id,client_secret:secret})}finally{cid.value='';cs.value=''}edit=false;await refresh();report('Profilul este salvat securizat. Pasul următor: autorizează certificatul.');focusStep('.wizard-auth-step')});if(!ready){cid.disabled=cs.disabled=save.disabled=true;form.append(note(pilot?'Câmpuri demonstrative, dezactivate.':'Nu putem confirma criptarea ori starea curentă. Reîncarcă starea înainte de a introduce chei.'))}if(configured&&edit)form.append(button('Renunță',()=>{edit=false;paint()}));setup.body.append(form)
   }else{setup.body.append(pill(status.source==='server'?'Profil gestionat de Harvest':'Client ID și Secret salvate','good'),make('p','Nu trebuie să introduci din nou credențialele. Cheia secretă nu se afișează.','mini'),button('Schimbă profilul',()=>{edit=true;paint()}))}
   if(configured&&status.source==='panel'&&!pilot&&fresh)setup.body.append(button('Șterge profilul din Harvest',()=>void act(async()=>{if(!window.confirm('Ștergi profilul și autorizarea ANAF din cabinet? Revocarea în portal este separată.'))return;await safePost('/anaf/config/remove',{});edit=false;await refresh();report('Profilul local a fost eliminat.')}),'btn secondary small'));
   body.append(setup.el);
   const auth=section(2,'Autorizează ANAF cu certificatul contabilului','Conectează-te o singură dată; mandatul pentru fiecare firmă rămâne cel acordat în SPV.',authorized?'done':configured?'active':'pending');
   auth.el.classList.add('wizard-auth-step');
   const diagnosis=describeAnafAttempt(status.lastAuthorizationAttempt);
   if(diagnosis){const detail=make('div',undefined,'wizard-check');detail.append(pill(diagnosis.title,diagnosis.failed?'failed':authorized?'good':'pending'),make('p',diagnosis.message));if(diagnosis.when)detail.append(make('small',diagnosis.when));auth.body.append(detail);}
   else if(authResult==='error'&&!authorized)auth.body.append(note('Încercarea anterioară a eșuat fără un diagnostic disponibil. Reîncearcă o singură dată din această filă; noul rezultat va indica etapa exactă.'));
   if(authorized){auth.body.append(pill('Autorizație salvată în Harvest','good'),make('p','Autorizat la '+(status.lastAuthorized||'—')+' UTC. Verificarea firmelor este separată.','mini'))}
   else auth.body.append(note('Folosește dispozitivul pe care ai certificatul calificat înrolat în SPV. ANAF îți va solicita autorizarea; PIN-ul rămâne în portal. După confirmare revii automat în Harvest.'));
   const connect=button(authorized?'Reautorizează certificatul':'Conectează-te la ANAF',()=>void act(async()=>{if(!ready||!configured||status.callbackMatches===false)throw Error('Salvează profilul corect mai întâi.');const r=await safePost('/anaf/connect',{});if(live())onNavigate(validateAuthorizationUrl(r.url,location.origin))}),'btn');connect.disabled=!ready||!configured||status.callbackMatches===false;auth.body.append(connect);
   if(authorized&&ready)auth.body.append(button('Deconectează autorizația locală',()=>void act(async()=>{if(!window.confirm('Deconectezi autorizația ANAF pentru cabinet?'))return;await safePost('/anaf/disconnect',{});await refresh();report('Autorizația locală a fost eliminată.')}),'btn secondary small'));
   if(configured&&!pilot&&fresh)auth.body.append(anafLinkPanel({status,ready:ready&&status.callbackMatches!==false,act,post:safePost,refresh,report,issued,setIssued:v=>{issued=v}}));
   body.append(auth.el);
   const test=pickCompany(3,'Verifică accesul fiecărei firme','O singură citire a listei e-Factura din ultima zi; fără descărcare, salvare ori depunere.',ready&&authorized);test.el.classList.add('wizard-test-step');
   if(test.form){const q=checkbox('Confirm că am mandatul firmei alese și autorizez testul de citire.');test.form.append(q.label);submit(test.form,'Testează accesul ANAF',async()=>{const c=getClient();if(!c||!q.box.checked)throw Error('Alege firma și confirmă mandatul.');const r=await safePost('/anaf/check',{client_id:c.id});await refresh();report(r.message,r.state!=='verified')})}
   body.append(test.el,portfolio());
   focusWizardStages(body,connectionStepFocus('anaf',{configured,authorized,edit,callbackMatches:status.callbackMatches}));
  }else{
   const method=section(1,'Ce ediție de SAGA folosești?','SAGA WEB are API. SAGA C / PS Desktop utilizează import și export XML.','active');const choices=make('div',undefined,'wizard-editions');for(const [v,l,d] of [['web','SAGA WEB','Cheie API, acces pe CUI'],['desktop','SAGA Desktop','Schimb de fișiere XML fără cheie']]){const b=button('',()=>{if(!working){edition=v;editionSelected=true;edit=false;paint()}},'connection-studio-card');b.setAttribute('aria-pressed',String(edition===v));b.append(make('h3',l),make('p',d,'mini'));choices.append(b)}method.body.append(choices);body.append(method.el);
   if(edition==='desktop'){const st=section(2,'Lucrează cu fișiere SAGA Desktop','Nu există cheia API WEB pentru ediția Desktop. Exportă documentele din Harvest și verifică importul în SAGA.', 'active');const ex=button('Deschide export XML');ex.dataset.act='nav:exports';st.body.append(link('Manual oficial import SAGA C ↗','https://manual.sagasoft.ro/sagac/'),ex,note('Nu modificăm baza de date SAGA direct. Importul trebuie verificat și validat de contabil.'));body.append(st.el);focusWizardStages(body,2);if(working)lock(true);return}
   const ready=!pilot&&fresh&&status.configured===true,connected=status.connected===true&&status.state==='ready';
   const setup=section(2,'Cheia API a cabinetului SAGA WEB','O generezi din contul administrativ SAGA WEB. Nu ai nevoie de o cheie diferită pentru fiecare CUI.',connected?'done':'active');
   if(!connected||edit||pilot){setup.body.append(link('Deschide SAGA WEB ↗',SAGA_WEB,'btn'),make('p','SAGA WEB → Utilizatori → Integrare API → Generează cheie de acces. Opțiunea este disponibilă pentru Admin.'),link('Documentația oficială ↗',SAGA_DOC));const form=make('form',undefined,'wizard-form'),key=input('key','password');key.minLength=10;key.maxLength=4096;key.autocomplete='new-password';form.append(field('Cheia API SAGA WEB',key));const save=submit(form,'Salvează cheia SAGA',async()=>{if(!ready||status.state==='sending')throw Error('Configurarea securizată nu este disponibilă acum.');const k=key.value.trim();if(k.length<10||!/^[\x21-\x7E]+$/.test(k))throw Error('Copiază cheia API exact din SAGA WEB.');if(status.connected&&!window.confirm('Înlocuiești cheia și ștergi verificările salvate?'))return;try{await safePost('/saga/connect',{key:k})}finally{key.value=''}edit=false;await refresh();report('Cheia este salvată. Verifică accesul unei firme.');focusStep('.wizard-test-step')});if(!ready||status.state==='sending'){key.disabled=save.disabled=true;form.append(note(pilot?'Câmp demonstrativ, dezactivat.':status.state==='sending'?'O operațiune SAGA este în curs. Reîncarcă starea.':'Criptarea sau starea nu este confirmată. Reîncarcă înainte de a introduce cheia.'))}if(connected&&edit)form.append(button('Renunță',()=>{edit=false;paint()}));setup.body.append(form)}
   else setup.body.append(pill('Cheie salvată securizat','good'),make('p','Harvest păstrează cheia rotită dacă SAGA returnează una nouă. Cheia nu se afișează.','mini'),button('Schimbă cheia',()=>{edit=true;paint()}));
   if(status.connected&&ready&&status.state!=='sending')setup.body.append(button('Șterge cheia locală',()=>void act(async()=>{if(!window.confirm('Ștergi cheia SAGA din Harvest?'))return;await safePost('/saga/disconnect',{});edit=false;await refresh();report('Cheia locală a fost eliminată.')}),'btn secondary small'));
   body.append(setup.el);
   const test=pickCompany(3,'Verifică accesul firmei în SAGA','Testul citește soldul unui cont existent la data aleasă, fără să salveze valoarea.',ready&&connected);test.el.classList.add('wizard-test-step');
   if(test.form){const acc=input('account','text','5311'),date=input('date','date',today),side=select([['D','Debitor'],['C','Creditor']],'D');acc.setAttribute('inputmode','decimal');acc.pattern='[0-9.]{1,25}';test.form.append(field('Cont existent în planul firmei (ex. 5311)',acc),field('Data soldului',date),field('Tip sold',side));const q=checkbox('Confirm accesul la firma aleasă și testul de citire.');test.form.append(q.label);submit(test.form,'Testează accesul SAGA',async()=>{const c=getClient();if(!c||!q.box.checked)throw Error('Alege firma și confirmă testul.');const r=await safePost('/saga/check',{client_id:c.id,account:acc.value.trim(),date:date.value,side:side.value});await refresh();report(r.message,r.state!=='verified')})}body.append(test.el,portfolio());focusWizardStages(body,connectionStepFocus('saga',{connected,edition,editionSelected,edit}));
  }
  const refreshBtn=button('Reîncarcă starea conexiunii',()=>void act(async()=>{await refresh();report('Starea conexiunii a fost actualizată.')}),'btn secondary small');body.append(refreshBtn);if(working)lock(true);
 }
 paint();if(!pilot)void act(async()=>{await refresh();});return ()=>{alive=false;stopAccess?.();root.replaceChildren()}
}
