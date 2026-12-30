import {mountCabinetConnectionWizard,cabinetConnectionState} from './connection-wizard-ui.js';
import {mountOperationalFiscalStudio} from './operational-fiscal-ui.js';
import {mountFgoReports} from './fgo-report-ui.js';
import {mountAnafValidator} from './anaf-validator-ui.js';
import {mountInstitutionEvidence,mountInstitutionDirectory} from './institution-evidence-ui.js';
import {mountServiceChooser,mountServiceGuide,mountVendorWizard} from './connection-service-ui.js';
import {isConnectionFamily,serviceById} from './connection-service-catalog.js';
import {mountInstitutionProfile} from './institution-profile-ui.js';
import {mountEtvaReview} from './etva-review-ui.js';
import {mountEtvaEvidence} from './etva-evidence-ui.js';
import {mountAnafTransport} from './anaf-transport-read-ui.js';
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;};
const btn=(text,cls='btn secondary')=>{const b=make('button',text,cls);b.type='button';return b;};
const CARDS=[
 ['anaf','ANAF · e-Factura','Facturi și autorizare oficială','ANAF'],
 ['saga','SAGA WEB / Desktop','Export XML și citire contabilă','SAGA'],
 ['statutory','Raportare fiscală','Contabilitate, documente și declarații','CONTABILITATE'],
 ['public','Registre publice ANAF / UE / BNR','CUI, TVA, cursuri, indicatori și registre','ANAF'],
 ['etransport','RO e-Transport','OAuth distinct, listă de citire','ANAF'],
 ['etva','RO e-TVA','Pachet decont precompletat','ANAF'],
 ['validator','Validare declarații ANAF','Inspecție XML, 15 coduri','ANAF'],
 ['spv','SPV · documente și recipise','Mandat, certificat, dovezi','ANAF'],
 ['reges','REGES-ONLINE / ITM','Acces angajator, evidență personal','ITM'],
 ['institutions','Alte instituții oficiale','ONRC, INS, AFM, CNAS, vamă, local','RO'],
 ['vendors','Programe contabile','Zece familii de aplicații și ERP','ERP'],
];
export function connectionOverviewRows({anaf,saga,checks=[],savedConnections=[],graphConnected=false,pilot=false}){
 if(pilot)return [];
 const rows=[],verified=p=>checks.filter(x=>x.provider===p&&x.state==='verified').length,firmCount=n=>n===1?'1 firmă':n+' firme',verifiedCount=n=>firmCount(n)+(n===1?' verificată':' verificate');
 if(anaf?.connected&&anaf.callbackMatches!==false)rows.push({family:'anaf',name:'ANAF · RO e-Factura',tag:'Certificat autorizat',detail:verifiedCount(verified('anaf')),tone:'good'});
 if(saga?.connected)rows.push({family:'saga',name:'SAGA WEB',tag:saga.state==='reauthorize'?'Reautorizare necesară':saga.state==='sending'?'Operațiune în curs':'Cheie salvată',detail:verifiedCount(verified('saga')),tone:saga.state==='ready'&&verified('saga')?'good':'pending'});
 const names={fgo:'FGO',oblio:'Oblio',smartbill:'SmartBill Facturare',etransport:'ANAF · RO e-Transport',sorted:'Sorted · gestiune'};
 const groups=new Map();for(const r of savedConnections){if(!Object.hasOwn(names,r.provider))continue;const list=groups.get(r.provider)||[];list.push(r);groups.set(r.provider,list)}
 for(const [provider,list] of groups){const n=list.length,good=list.filter(x=>x.state==='verified'||provider==='etransport'&&x.state==='ready'||provider==='sorted'&&x.state==='connected').length;
  const sorted=provider==='sorted',transport=provider==='etransport';
  rows.push({family:transport?'etransport':sorted?'sorted':'provider-'+provider,name:names[provider],tag:sorted?'Asociat':transport?(good?'Autorizație salvată':'Necesită reautorizare'):(good?'Acces verificat':'Chei salvate'),detail:firmCount(n)+(sorted&&list.some(x=>!x.real_enabled)?' · transfer real dezactivat':transport?' · autorizare per firmă':' · '+good+' verificate'),tone:good>0?'good':'pending',clientId:n===1?list[0].client_id:''})
 }
 if(graphConnected)rows.push({family:'mail',name:'Microsoft 365 · email',tag:'Cutie profesională conectată',detail:'Citire autorizată',tone:'good'});
 return rows;
}
export function mountConnectionStudio(el,{stage,afterStage,legacy,api,post,clients,initialClient,initialFamily,pilot,today,anaf,saga,viesEnabled,checks,savedConnections=[],onClient,onFamily,onStatus,onSaved,onServiceNavigate,onFiscalNavigate,authResult,callback}){
 if(!el||!stage)return;let active=true,cleanup=[],family=isConnectionFamily(initialFamily)?initialFamily:'overview',clientId=clients.some(x=>x.id===initialClient)?initialClient:clients.length===1?clients[0].id:'',transportStatus=null,graphConnected=false,graphChecked=false;
 const findClient=()=>clients.find(c=>c.id===clientId);
 const setHidden=(node,on)=>{if(node)node.hidden=on;};
 const hideOld=()=>{if(legacy?.setup){setHidden(legacy.setup,true);for(const c of legacy.setup.children)setHidden(c,true);}if(legacy?.tests){setHidden(legacy.tests,true);for(const c of legacy.tests.children)setHidden(c,true);}setHidden(legacy?.testHeading,true);setHidden(legacy?.history,true);setHidden(legacy?.pilotAnaf,true);setHidden(legacy?.pilotSaga,true);};
 function showOld(type){const c=findClient();if(!c||pilot||type!=='public'||!legacy?.tests)return;setHidden(legacy.tests,false);setHidden(legacy.tests.children[0],false);setHidden(legacy.testHeading,false);const sel=legacy.tests.children[0].querySelector('select[name=client_id]');if(sel){sel.value=c.id;const field=sel.closest('.field');if(field)field.hidden=true;}}
 const selectedCheck=provider=>checks.find(x=>x.provider===provider&&x.client_id===clientId);
 function status(k){if(k==='anaf'||k==='saga'){const x=cabinetConnectionState(k,k==='anaf'?anaf:saga,checks,clientId,pilot);return [x.text,x.tone];}if(!clientId&&k==='public')return ['Alege firma','neutral'];if(k==='public')return pilot?['Exemple fictive','neutral']:['Consultare fără cheie','good'];if(k==='etransport'){if(transportStatus?.readObserved)return ['Citire primită · structură limitată','good'];if(transportStatus?.readFailed)return ['Acces / răspuns neconfirmat','failed'];if(!transportStatus?.enabled)return ['Conectare separată pregătită','pending'];if(!transportStatus.configured)return ['Profil aplicație necesar','pending'];if(!clientId)return ['Profil salvat · alege firma','pending'];return transportStatus.state==='ready'?['Autorizație salvată · netestată','pending']:transportStatus.state==='reauthorize'?['Reautorizare necesară','failed']:['Acces neconfirmat','pending'];}if(k==='statutory')return ['Flux de lucru · verificare înainte de depunere','neutral'];if(k==='validator')return ['Inspecție locală · fără depunere','neutral'];if(k==='etva')return ['Inspecție locală','neutral'];if(k==='spv')return ['Portal / contract local','pending'];if(k==='reges')return ['Portal / API documentat','pending'];if(k==='institutions')return ['Pași oficiali · nu conectat','neutral'];return ['Adaptoare / fișiere / plan','neutral'];}
 const pane=make('section',undefined,'connection-studio-top panel connection-hub-top');const header=make('div',undefined,'connection-studio-head');const headText=make('div');header.append(headText);pane.append(header);
 const f=make('select');f.name='studio_client';f.setAttribute('aria-label','Firma pentru conectare');const empty=make('option','Alege firma');empty.value='';f.append(empty);for(const c of clients){const o=make('option',c.name+' · '+c.cui);o.value=c.id;f.append(o);}f.value=clientId;const label=make('label','Firma pentru serviciul selectat','connection-studio-company');label.append(f);const companyBox=make('div',undefined,'connection-company-box');companyBox.append(label);if(!clients.length){const add=btn('Adaugă firmă');add.dataset.act='client-add';companyBox.append(add);}
 pane.append(companyBox);el.replaceChildren(pane);
 function updateCards(){
  companyBox.hidden=['overview','add','anaf','saga','guide','vendors'].includes(family)||serviceById(family)?.action==='guide'||['mail','funding','files','bank'].includes(serviceById(family)?.action);
  headText.replaceChildren();
  for(const old of [...header.children].slice(1))old.remove();
  if(family==='overview'){headText.append(make('span','CABINET · INTEGRĂRI','eyebrow'),make('h2','Conexiuni'),make('p','Conectează serviciile necesare, apoi verifică accesul pe fiecare firmă.','muted'));const add=btn('+ Adaugă conexiune',!pilot&&anaf?.connected&&anaf.callbackMatches!==false&&saga?.connected?'btn':'btn secondary');add.onclick=()=>choose('add');header.append(add);}
  else{const back=btn('← Conexiunile mele');back.onclick=()=>choose('overview');headText.append(back,make('h2',family==='add'?'Adaugă o conexiune':serviceById(family)?.name||CARDS.find(c=>c[0]===family)?.[1]||'Ghid și instrumente'));if(family==='add')headText.append(make('p','Alege serviciul, pregătește accesul și urmează pașii de verificare.','muted'));}
 }
 const drop=()=>{for(const fn of cleanup)fn?.();cleanup=[];stage.replaceChildren();afterStage?.replaceChildren();hideOld();};
 function addStage(title,subtitle){const panel=make('section',undefined,'panel connection-work-panel'),head=make('header',undefined,'panelhead'),d=make('div');d.append(make('span','SERVICIU SELECTAT','eyebrow'),make('h2',title),make('p',subtitle,'muted'));head.append(d);const body=make('div',undefined,'section connection-flow');panel.append(head,body);stage.append(panel);return body;}
 function child(id,after=false){const e=make('div');e.id=id;(after&&afterStage?afterStage:stage).append(e);return e;}
 function history(provider){const c=selectedCheck(provider);if(!c)return;const body=addStage('Ultima verificare a firmei','Starea istorică poate fi modificată ulterior în furnizor.');body.append(make('span',c.state==='verified'?'Verificat la data afișată':'Neconfirmat','pill '+(c.state==='verified'?'green':'amber')),make('p',c.message),make('p',c.checked_at+' UTC'+(c.http_status?' · HTTP '+c.http_status:''),'mini'));}
 function evidence(kinds){if(!findClient()){const b=addStage('Selectează firma','Consultarea este legată de o firmă din cabinet.');b.append(make('p','Nicio consultare nu este pornită.','notice'));return;}cleanup.push(mountInstitutionEvidence(child('institution-evidence-screen',family==='saga'||family==='public'),{post,clients,pilot,today,sagaEnabled:saga?.readbackEnabled,sagaReady:saga?.state==='ready',viesEnabled,selectedClient:clientId,allowedKinds:kinds}));}
 function choose(key){if(!active||!isConnectionFamily(key))return;family=key;onFamily?.(family);paint();const heading=stage.querySelector('h2');if(heading){heading.tabIndex=-1;heading.focus({preventScroll:true});}stage.scrollIntoView({block:'start',behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});}
 function overview(){const panel=make('section',undefined,'panel connection-overview'),sectionHead=make('header',undefined,'wizard-header');const heading=make('div');heading.append(make('h2','Conexiunile mele'),make('p','Acces salvat local. Ultima verificare nu garantează accesul actual.','muted'));sectionHead.append(heading);panel.append(sectionHead);
  const rows=connectionOverviewRows({anaf,saga,checks,savedConnections,graphConnected,pilot}),list=make('div',undefined,'connection-overview-grid');if(!rows.length)list.append(make('p',pilot?'Cont pilot · fără conexiuni reale.':'Nu ai încă nicio conexiune autorizată.','muted'));
  for(const row of rows){const card=btn('','connection-studio-card connection-connected-card');card.dataset.connectionSaved=row.family;const p=make('span',row.tag,'connection-status');p.dataset.tone=row.tone;card.append(p,make('h3',row.name),make('p',row.detail,'mini'),make('span','Deschide →','connection-open-label'));card.onclick=()=>{if(row.clientId&&clients.some(c=>c.id===row.clientId)){clientId=row.clientId;f.value=clientId;onClient?.(clientId)}choose(row.family)};list.append(card)}
  panel.append(list);stage.append(panel);
  const missing=[...(!anaf?.connected||anaf.callbackMatches===false||pilot?[['anaf','RO e-Factura',pilot?'Consultă pașii fără chei sau certificat real.':anaf?.callbackMatches===false?'Verifică profilul și adresa Callback.':anaf?.configured?'Profil salvat. Autorizează certificatul contabilului.':'Pregătește profilul, autorizează certificatul, verifică firmele.',pilot?'Vezi pașii ANAF':anaf?.configured&&anaf?.callbackMatches!==false?'Autorizează ANAF':'Configurează ANAF']]:[]),...(!saga?.connected||pilot?[['saga','SAGA',pilot?'Consultă cele două metode, fără chei reale.':'Alege WEB (cheie API) sau Desktop (export XML).',pilot?'Vezi pașii SAGA':'Configurează SAGA']]:[])];
  if(missing.length){const focus=make('section',undefined,'connection-recommended');focus.append(make('h2','Următorii pași'),make('p','Alege doar serviciile pe care le folosești.','muted'));const grid=make('div',undefined,'connection-recommended-grid');for(const [index,[key,title,description,action]] of missing.entries()){const card=make('article',undefined,'connection-recommended-card'),copy=make('div');copy.append(make('h3',title),make('p',description,'muted'));const b=btn(action,index===0?'btn':'btn secondary');b.onclick=()=>choose(key);card.append(copy,b);grid.append(card)}focus.append(grid);stage.append(focus)}
  const tools=make('div',undefined,'connection-small-tools');const fiscal=btn('Raportare fiscală →');fiscal.onclick=()=>choose('statutory');const guide=btn('Ghid de conectare');guide.onclick=()=>choose('guide');const institutions=btn('Instituții pe firmă');institutions.onclick=()=>choose('institutions');tools.append(fiscal,institutions,guide);stage.append(tools);
  if(!pilot&&!graphChecked){graphChecked=true;void api('/mail-graph/status').then(r=>{if(active&&r.connected===true){graphConnected=true;if(family==='overview')paint()}}).catch(()=>{})}
 }
 function chooser(category=''){cleanup.push(mountServiceChooser(child('connection-service-chooser'),{category,onSelect:choose}));}
 function guide(service,action,actionLabel){cleanup.push(mountServiceGuide(child('connection-service-guide'),service,{onAction:action,actionLabel}));}
 const navService=route=>()=>onServiceNavigate?.(route);
 function paint(){drop();updateCards();if(family==='overview'){overview();return;}if(family==='add'||family==='guide'){chooser();return;}if(family==='vendors'){chooser('software');return;}if(family==='institutions'){
   const client=findClient(),panel=addStage('Instituții pe firmă',client?client.name+' · Deciziile interne nu acordă acces și nu stabilesc obligații fiscale.':'Alege o firmă pentru a clasifica instituțiile.');
   if(client)cleanup.push(mountInstitutionProfile(panel,{client,api,post,choose}));
   chooser('institutions');return;
  }
  const c=findClient();if(family==='statutory'){cleanup.push(mountOperationalFiscalStudio(child('statutory-studio-screen'),{client:c,pilot,api,today,onConnection:choose,onNavigate:onFiscalNavigate,anaf,saga,checks}));return;}
  const service=serviceById(family);if(!service)return;
  if(family==='saga-desktop'){guide(service,()=>choose('saga'),'Deschide exportul SAGA');return;}
  if(family==='anaf'||family==='saga'){const provider=family;cleanup.push(mountCabinetConnectionWizard(child('cabinet-connection-wizard'),{provider,api,post,clients,clientId,pilot,today,initialStatus:provider==='anaf'?anaf:saga,checks,authResult:provider==='anaf'?authResult:'',onClient:id=>{clientId=id;f.value=id;onClient?.(id);updateCards()},onStatus:(p,current,rows)=>{if(p==='anaf')anaf=current;else saga=current;checks=rows;onStatus?.(p,current,rows);updateCards()}}));if(provider==='saga'&&findClient()&&saga?.state==='ready'){const more=make('details',undefined,'wizard-portfolio');more.append(make('summary','Consultări SAGA avansate'),make('p','Funcții de citire documentate, în funcție de drepturile firmei.','mini'));let dispose=null;more.ontoggle=()=>{if(more.open&&!dispose){const node=make('div');more.append(node);dispose=mountInstitutionEvidence(node,{post,clients,pilot,today,sagaEnabled:saga?.readbackEnabled,sagaReady:true,viesEnabled,selectedClient:clientId,allowedKinds:['saga_trial','saga_account','saga_stock','saga_stock_report','saga_article','saga_catalog']});}};cleanup.push(()=>dispose?.());stage.append(more)}return;}
  if(service.action==='vendor'){guide(service);cleanup.push(mountVendorWizard(child('vendor-connection-wizard'),{service,client:c,pilot,api,post,onSaved:rows=>{const vendors=new Set(['fgo','oblio','smartbill']);savedConnections=[...savedConnections.filter(x=>!vendors.has(x.provider)),...rows.filter(x=>vendors.has(x.provider))];onSaved?.(savedConnections);},onReports:()=>choose('fgo-reports')}));return;}
  if(family==='public'){guide(service);showOld('public');evidence(['vat','efactura','annual','agric','cult']);history('registry');
   if(c&&!pilot){
    const log=addStage('Registrul ANAF · ultimele 20 de consultări','Data operațiunii și momentul consultării sunt distincte. VIES și ONRC se verifică separat.');
    const flag=x=>x===1?'da':x===0?'nu':'necunoscut';
    api('/registry/history?client='+encodeURIComponent(c.id)).then(({items})=>{
     if(!log.isConnected)return;
     if(!items.length)log.append(make('p','Nicio consultare înregistrată pentru acest CUI.'));
     for(const x of items){
      const info=x.outcome==='found'?'TVA · '+flag(x.vat)+' · Inactiv · '+flag(x.inactive):x.outcome==='not_found'?'CUI negăsit':'Serviciu indisponibil';
      log.append(make('p',x.operation_date+' · '+info+' · consultat la '+x.checked_at+' UTC'));
     }
    }).catch(()=>{if(log.isConnected)log.append(make('p','Istoricul nu poate fi încărcat.'))});
   }
   return;}
  if(family==='bnr'||family==='vies'){guide(service);evidence([family]);return;}
  if(family==='etransport'){guide(service);const chosen=clientId;cleanup.push(mountAnafTransport(child('connection-transport-screen'),{api,post,client:c,pilot,callback,onState:r=>{if(active&&family==='etransport'&&chosen===clientId){transportStatus=r;updateCards();}}}));return;}
  if(family==='validator'){guide(service);cleanup.push(mountAnafValidator(child('connection-validator-screen'),{client:c,pilot,api,post}));return;}
  if(family==='etva'){guide(service);cleanup.push(mountEtvaEvidence(child('connection-etva-screen'),{client:c,pilot}));if(c&&!pilot)cleanup.push(mountEtvaReview(child('etva-review-screen'),{client:c,api,post,today}));return;}
  if(family==='fgo-reports'){guide(service,()=>choose('provider-fgo'),'Gestionează cheia FGO');cleanup.push(mountFgoReports(child('connection-fgo-screen'),{api,post,client:c,pilot,today,onConnect:()=>choose('provider-fgo')}));return;}
  if(service.action==='spv'||service.action==='fiscal'){guide(service,navService('fiscal-dossier'),'Deschide dosarul fiscal');return;}
  if(service.action==='saft'){guide(service,navService('saft-source'),'Deschide SAF-T');return;}
  if(service.action==='sorted'){guide(service,navService('sorted-cabinet'),'Deschide conectarea Sorted');return;}
  if(service.action==='bank'){guide(service,navService('bank'),'Deschide importul bancar');return;}
  if(service.action==='mail'){guide(service,navService('mail-inbox'),'Deschide conectarea Microsoft');return;}
  if(service.action==='funding'){guide(service,navService('grant-finder'),'Deschide centrul de finanțări');return;}
  if(service.action==='files'){guide(service,navService('documents'),'Deschide Documente');if(family==='standard'){const button=btn('Deschide importul bancar');button.onclick=navService('bank');stage.append(button)}return;}
  guide(service);
 }
 f.onchange=()=>{clientId=f.value;transportStatus=null;onClient?.(clientId);paint();};onClient?.(clientId);paint();return ()=>{active=false;drop();el.replaceChildren();};
}
