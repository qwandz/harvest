import {dashboardSummary} from './dashboard.js';
import {summarizeTasks} from './workflow.js';
import {pathStages} from './month-path-stages.js';
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const providerNames={fgo:['FGO','provider-fgo'],oblio:['Oblio','provider-oblio'],smartbill:['SmartBill Facturare','provider-smartbill'],etransport:['ANAF · RO e-Transport','etransport'],sorted:['Sorted · gestiune','sorted']};
const scoped=(firm,family)=>'#view=connections&amp;service='+esc(encodeURIComponent(family))+'&amp;firm='+esc(encodeURIComponent(firm));
export function firmConnectionRows(firm,{checks=[],savedConnections=[],anaf,saga,pilot=false}={}){
 if(pilot||!firm)return {rows:[],cabinet:[]};
 const rows=[],cabinet=[],seen=new Set();
 for(const r of savedConnections){
  if(r.client_id!==firm||!Object.hasOwn(providerNames,r.provider))continue;
  const [name,family]=providerNames[r.provider],transport=r.provider==='etransport',sorted=r.provider==='sorted',key=r.provider+(transport?':'+r.environment:'');
  if(seen.has(key))continue;seen.add(key);
  const verified=sorted?r.state==='connected':!transport&&r.state==='verified';
  const tag=sorted?(r.state==='connected'?'Asociat':'Stare de verificat'):transport?(r.state==='ready'?'Autorizație salvată':'Necesită reautorizare'):(r.state==='verified'?'Acces verificat':r.state==='reauthorize'?'Necesită reautorizare':'Cheie salvată · acces neverificat');
  rows.push({family,name:name+(transport&&['test','prod'].includes(r.environment)?' · '+(r.environment==='prod'?'producție':'test'):''),tag,verified,detail:sorted?(r.real_enabled?'Transferul real este activat; confirmarea se face în Sorted.':'Transferul real nu este activat.'):(r.checked_at?'Ultima verificare salvată: '+String(r.checked_at).slice(0,19):transport?'Autorizarea este per firmă; accesul la date se verifică separat.':'Stare locală salvată.')});
 }
 const own=checks.filter(x=>x.client_id===firm),a=own.find(x=>x.provider==='anaf'),s=own.find(x=>x.provider==='saga');
 const aActive=!!anaf?.connected&&anaf.callbackMatches!==false,sActive=!!saga?.connected&&saga.state==='ready';
 for(const [family,name,st,active,check] of [['anaf','ANAF · RO e-Factura',anaf,aActive,a],['saga','SAGA WEB',saga,sActive,s]]){
  const detail=check?.checked_at?'Verificare firmă: '+String(check.checked_at).slice(0,19):'Fără verificare salvată pentru firmă.';
  if(active&&check?.state==='verified')rows.push({family,name,tag:'Acces verificat pentru firmă',verified:true,detail});
  else if(st?.configured||st?.connected||check)cabinet.push({family,name,tag:active?'Acces firmă neverificat':st?.state==='reauthorize'?'Necesită reautorizare':'Configurare cabinet',detail:(family==='anaf'?'Certificatul cabinetului este separat de accesul acestei firme. ':'Cheia cabinetului este separată de accesul acestei firme. ')+detail});
 }
 return {rows,cabinet};
}
export function firmEvidence(firm,{docs=[],tasks=[],period,today}={}){
 const local=docs.filter(d=>d.client_id===firm),monthTasks=tasks.filter(t=>t.client_id===firm&&t.period===period),d=dashboardSummary(local,[firm]),t=summarizeTasks(monthTasks,today);
 return {documents:d,tasks:t,capped:docs.length>=300};
}
const monthLabel=p=>/^\d{4}-\d{2}$/.test(p||'')?new Intl.DateTimeFormat('ro-RO',{timeZone:'UTC',month:'long',year:'numeric'}).format(new Date(p+'-01T00:00:00Z')):p||'';
export function firmWorkspaceHTML({firm,docs,tasks,period,periodLabel,month=period,today,checks,savedConnections,anaf,saga,connectionsKnown=true,pilot,profileHTML='',ic=()=>''}){
 const id=esc(firm.id),{documents:d,tasks:t,capped}=firmEvidence(firm.id,{docs,tasks,period,today}),{rows,cabinet}=firmConnectionRows(firm.id,{checks,savedConnections,anaf,saga,pilot});
 const action=(route,icon,label,copy,href='')=>'<'+(href?'a href="'+href+'"':'button type="button" data-act="'+esc(route)+'"')+' class="ux-firm-action"><span class="ux-task-icon">'+ic(icon)+'</span><span><strong>'+esc(label)+'</strong><small>'+esc(copy)+'</small></span>'+ic('arrow')+'</'+(href?'a':'button')+'>';
 const note=capped?'Lista documentelor este limitată; cifrele includ numai actele încărcate în această vedere.':'Situația documentelor reflectă datele încărcate în cabinet.';
 const provider=r=>'<a class="ux-provider-row" href="'+scoped(firm.id,r.family)+'"><span class="ux-task-icon">'+ic('plug')+'</span><span class="ux-provider-copy"><strong>'+esc(r.name)+'</strong><span class="ux-provider-state '+(r.verified?'ux-provider-verified':'')+'">'+esc(r.tag)+'</span><small>'+esc(r.detail)+'</small></span>'+ic('arrow')+'</a>';
 const verified=rows.filter(x=>x.verified).length;
 const local={period,documents:d,month_documents:{total:docs.filter(x=>x.client_id===firm.id&&x.intake_period===period).length},tasks:{done:t.done,total:t.total,open:t.open,cancelled:0,overdue:t.overdue},unread_messages:null};
 return '<div class="ux-firm-dashboard"><button type="button" class="dash-back firm-back" data-act="nav:clients">← Toți clienții</button><header class="firm-head"><div><h1>'+esc(firm.name)+'</h1><p>CUI '+esc(firm.cui)+'</p></div><button type="button" class="btn" data-act="client-intake:'+id+'">'+ic('camera')+' Fotografiază acte</button></header>'+
 '<section class="firm-month" aria-labelledby="firm-month-title"><h2 id="firm-month-title">Luna '+esc(monthLabel(month))+'</h2><div data-firm-path="'+id+'" data-month="'+esc(month)+'"><p class="mini" role="status">Se citește luna…</p></div></section>'+
 '<section class="ux-firm-work"><h2>Deschide</h2><div class="ux-firm-work-links">'+
 action('client-docs:'+id,'doc','Acte','Toate actele firmei')+
 action('client-declarations:'+id,'clock','Declarații','Ce depune și până când')+
 action('client-bank:'+id,'bank','Bancă','Extrase și plăți')+
 action('','upload','Trimite în SAGA','Facturile aprobate','#view=exports&amp;firm='+esc(encodeURIComponent(firm.id)))+
 action('client-hub:'+id,'message','Mesaje','Discuția cu clientul')+
 action('client-work:'+id,'calendar','Sarcinile lunii','Cereri și termene')+
 action('client-funding:'+id,'bank','Finanțări','Ce poate cere firma')+'</div></section>'+
 '<details class="workflow-detail-disclosure firm-more"><summary>Conexiuni și programe'+(rows.length?' · '+rows.length:'')+'</summary><section class="ux-firm-connections"><header><p>'+(verified===1?'O conexiune are':verified+' conexiuni au')+' acces verificat pentru firmă.</p><a class="btn secondary" href="'+scoped(firm.id,'add')+'">'+ic('plus')+' Adaugă conexiune</a></header>'+(pilot?'<p class="mini">Cont pilot: serviciile reale nu sunt active.</p>':!connectionsKnown&&!rows.length?'<p class="ux-provider-empty" role="status">Starea conexiunilor nu este încă verificată.</p>':rows.length?'<div class="ux-provider-list">'+rows.map(provider).join('')+'</div>':'<p class="ux-provider-empty">Nicio conexiune pentru această firmă.</p>')+
 (cabinet.length?'<details class="ux-cabinet-access"><summary>Conexiuni la nivelul cabinetului · '+cabinet.length+'</summary><p class="mini">Conexiunile cabinetului nu confirmă accesul la această firmă.</p>'+cabinet.map(provider).join('')+'</details>':'')+'</section></details>'+
 '<details class="workflow-detail-disclosure firm-more"><summary>Cifrele firmei</summary><section class="ux-firm-summary" data-firm-summary="'+id+'" data-period="'+esc(period)+'" data-local-note="'+esc(note)+'">'+firmSummaryHTML(firm.id,local,{exact:false,periodLabel:periodLabel||period,note:note+' Se verifică situația completă…'})+'</section></details>'+
 profileHTML+'</div>';
}

const nonnegative=n=>Number.isSafeInteger(n)&&n>=0;
export function validFirmSummary(result,firm,period){
 if(!result||result.client_id!==firm||result.period!==period||!nonnegative(result.unread_messages))return false;
 for(const key of ['documents','month_documents']){const x=result[key];if(!x||['total','review','approved','exported','rejected','invalid'].some(k=>!nonnegative(x[k])))return false;if(x.review+x.approved+x.exported+x.rejected+x.invalid!==x.total)return false;}
 const t=result.tasks;if(!t||['total','open','submitted','done','cancelled','overdue'].some(k=>!nonnegative(t[k]))||t.overdue>t.open+t.submitted||t.total!==t.open+t.submitted+t.done+t.cancelled)return false;
 return true;
}
export function firmSummaryHTML(id,result,{exact,periodLabel,note=''}) {
 const d=result.documents,t=result.tasks,firm=esc(id),link='#view=documents&amp;firm='+esc(encodeURIComponent(id)),doc=(n,l,status='',period='')=>'<a href="'+link+'" data-act="firm-docs:'+status+'" data-index-firm="'+firm+'" data-index-period="'+esc(period)+'"><b>'+n+'</b><span>'+l+'</span></a>',task=(n,l)=>'<button type="button" data-act="client-work:'+firm+'"><b>'+n+'</b><span>'+l+'</span></button>';
 return '<header><p data-firm-summary-note>'+esc(note||(exact?'Totaluri din dosarul firmei, fără documente arhivate. Sarcinile și atribuirea actelor la lună nu reprezintă obligații fiscale calculate.':''))+'</p></header><div class="ux-firm-metric-section"><h3>Documente active · toate perioadele</h3><div class="ux-firm-metrics">'+doc(d.total,'Total')+doc(d.review,'De verificat','review')+doc(d.approved,'Aprobate','approved')+doc(d.rejected,'Corecturi','rejected')+doc(d.exported,'Exportate','exported')+(d.invalid?doc(d.invalid,'Date indisponibile','invalid'):'')+'</div></div><div class="ux-firm-metric-section"><h3>Luna de lucru · '+esc(periodLabel)+'</h3><div class="ux-firm-metrics ux-firm-month-metrics">'+doc(result.month_documents.total,'Acte atribuite lunii','',result.period)+task(t.done+' / '+(t.total-t.cancelled),'Sarcini finalizate')+task(t.overdue,'Termene depășite')+'<button type="button" data-act="client-hub:'+firm+'"><b>'+esc(result.unread_messages??'—')+'</b><span>Mesaje necitite · toate perioadele</span></button></div></div>';
}
export function mountFirmWorkspaceSummary(el,{api,firm,period,periodLabel,live=()=>true}={}){
 if(!el||el.dataset.loaded==='1')return;el.dataset.loaded='1';
 const active=()=>el.isConnected&&live()&&el.dataset.firmSummary===firm&&el.dataset.period===period;
 void(async()=>{try{const r=await api('/accountant/company-summary?'+new URLSearchParams({client:firm,period}));
 if(!active())return;if(!validFirmSummary(r,firm,period))throw Error('Rezumatul nu corespunde firmei.');
 el.innerHTML=firmSummaryHTML(firm,r,{exact:true,periodLabel});
 }catch{if(active()){const elNote=el.querySelector('[data-firm-summary-note]');if(elNote)elNote.textContent=(el.dataset.localNote||'Datele afișate provin din lista locală.')+' Rezumatul complet nu a putut fi încărcat.';}}})();
}

const DO={acte:'Deschide',verificare:'Verifică',banca:'Asociază',declaratii:'Deschide',predare:'Trimite'},ADD={acte:'Adaugă acte',verificare:'Vezi actele',banca:'Încarcă extras',declaratii:'Stabilește',predare:'Vezi actele'};
/** The month of one firm as five steps. Only the first open one gets the main button. */
export function firmPathHTML(row,month){
 const stages=pathStages(row),next=stages.find(s=>s.state==='todo'),done=stages.every(s=>s.state==='done');
 return '<ol class="firm-steps">'+stages.map((s,i)=>{const saga=s.id==='predare'&&s.state==='todo',label=s.state==='todo'?DO[s.id]:s.state==='done'?'Vezi':ADD[s.id],cls='btn'+(s===next?'':' secondary')+' small',name=esc(label+' · '+s.label);
  return '<li data-state="'+s.state+'"'+(s.urgent?' data-urgent':'')+(s===next?' aria-current="step"':'')+'><span class="firm-step-mark" aria-hidden="true">'+(s.state==='done'?'✓':i+1)+'</span><div><strong>'+esc(s.label)+'</strong><small>'+esc(s.text)+'</small></div>'+
  (saga?'<a class="'+cls+'" aria-label="'+name+'" href="#view=exports&amp;firm='+esc(encodeURIComponent(row.id))+'&amp;period='+esc(month)+'">'+esc(label)+'</a>':'<button type="button" class="'+cls+'" aria-label="'+name+'" data-act="'+esc(s.act)+'" data-month="'+esc(month)+'"'+(s.statement?' data-statement="'+esc(s.statement)+'"':'')+'>'+esc(label)+'</button>')+'</li>'}).join('')+'</ol>'+(done?'<p class="firm-done">Luna este gata.</p>':'');
}
export function mountFirmPath(el,{api,firm,live=()=>true}={}){
 if(!el||el.dataset.loaded==='1')return;el.dataset.loaded='1';const month=el.dataset.month;
 const load=async()=>{try{const r=await api('/month-path?'+new URLSearchParams({period:month,client:firm}));if(!el.isConnected||!live())return;const row=r.rows.find(x=>x.id===firm);if(!row)throw Error('missing');el.innerHTML=firmPathHTML(row,month)}
 catch{if(!el.isConnected||!live())return;el.innerHTML='<p class="mini" role="alert">Luna nu a putut fi citită.</p><button type="button" class="btn secondary small">Încearcă din nou</button>';el.querySelector('button').onclick=()=>void load()}};
 void load();
}
