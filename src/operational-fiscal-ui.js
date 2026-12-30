import {prepFlow} from './fiscal-prep-flow-ui.js';
// Operational desk uses saved documents and actual firm-scoped evidence. No
// synthetic fixtures, simulated declarations, or unvalidated statutory posting.
import {DECLARATION_STATES} from './declaration-forms.js';
import {mountOperationalDeclarationEditor} from './operational-declaration-ui.js';
const E=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const B=(text,fn,cls='btn secondary')=>{const e=E('button',text,cls);e.type='button';e.onclick=fn;return e};
const L=(label,node)=>{const l=E('label',label,'field');l.append(node);return l};
const validMonth=x=>typeof x==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(x);
export function summarizeOperationalFiscal(payload,client,month){
 if(payload?.client?.id!==client||payload.month!==month||!Array.isArray(payload.records)||!Array.isArray(payload.documents)||!Array.isArray(payload.checks))throw Error('Răspunsul nu corespunde firmei și perioadei selectate.');
 const seen=new Set();for(const r of payload.records){if(typeof r.id!=='string'||seen.has(r.id))throw Error('Fișe de declarații nevalide.');seen.add(r.id)}
 const records=payload.records.map(r=>({id:r.id,form:r.form_code||'—',period:r.report_period||'—',state:DECLARATION_STATES[r.state]||'De clarificat',original:!!r.declaration,receipt:!!r.receipt,validation:r.validation?.metadata_current&&r.validation.result==='reported_pass'?'Rezultat extern consemnat':'Neconfirmată'}));
 return {records,originals:records.filter(x=>x.original).length,receipts:records.filter(x=>x.receipt).length,attention:payload.checks.filter(x=>x.status==='attention').map(x=>String(x.label||'De verificat')),scope:'Fișe salvate pentru luna de lucru; nu toate obligațiile legale.'};
}
function tile(n,title,desc,button){const e=E('article',undefined,'operational-fiscal-tile');e.append(E('span',String(n),'connection-step-number'),E('h3',title),E('p',desc,'muted'),button);return e}
export function mountOperationalFiscalStudio(root,{client,pilot,api,today,onConnection,onNavigate=()=>{},anaf,saga,checks=[]}){
 if(!root)return;let active=true,epoch=0,disposeEditor=null;const wrap=E('section',undefined,'panel connection-work-panel operational-fiscal'),head=E('div',undefined,'panelhead'),title=E('div');title.append(E('span','RAPORTARE FISCALĂ','eyebrow'),E('h2','Dosarul firmei, de la documente la recipise'),E('p','Lucrează cu documentele sursă, situațiile contabile și declarațiile efectiv pregătite.','muted'));head.append(title);wrap.append(head);const body=E('div',undefined,'section connection-flow');wrap.append(body);root.replaceChildren(wrap);
 if(pilot){body.append(E('p','Operațiunile cu date reale și conectarea la serviciile oficiale necesită un cabinet autorizat. Acest cont nu are acces la raportare operațională.','notice'),B('Conexiuni și autorizare',()=>onConnection('overview'),'btn'));return ()=>{active=false;root.replaceChildren()}}
 if(!client){body.append(E('p','Alege firma din portofoliu. Dosarul și verificările sunt separate pentru fiecare CUI.','notice'));return ()=>{active=false;root.replaceChildren()}}
 const month=E('input');month.type='month';month.value=String(today||'').slice(0,7);const dateField=L('Luna de lucru',month),flow=E('div');body.append(flow,E('h3',client.name+' · '+client.cui),dateField);const showFlow=(n,h)=>{flow.innerHTML=prepFlow({steps:['Documente / e-Factura','Pregătește raportarea','Verifică recipisele'],current:n,hint:h,context:client.name+' · '+month.value})};showFlow(0,'Alege luna de lucru; se încarcă situația dosarului.');
 const cstatus=checks.find(r=>r.provider==='anaf'&&r.client_id===client.id),sstatus=checks.find(r=>r.provider==='saga'&&r.client_id===client.id);
 const rows=E('div',undefined,'operational-fiscal-grid');body.append(rows);
 const go=route=>{if(active&&validMonth(month.value))onNavigate(route,client.id,month.value)};
 rows.append(tile(1,'Documente și e-Factura',anaf?.connected&&cstatus?.state==='verified'?'Ultima verificare a accesului firmei a fost confirmată. Preluarea este explicită.':'Accesul e-Factura al firmei trebuie confirmat înaintea preluării.',B(anaf?.connected&&cstatus?.state==='verified'?'Preia facturi ANAF':'Conectează / verifică ANAF',()=>anaf?.connected&&cstatus?.state==='verified'?go('anaf'):onConnection('anaf'),'btn')),
 tile(2,'Contabilitate în SAGA',saga?.state==='ready'&&sstatus?.state==='verified'?'Acces SAGA WEB verificat pentru firmă. Exportă doar facturile aprobate.':'Import și export XML pentru SAGA. Verifică înregistrările și balanța în programul contabil.',B('Documente și export SAGA',()=>go('exports'),'btn')),
 tile(3,'Declarații și documente oficiale','Asociază originalele XML/PDF generate în SAGA sau programul oficial. Inspectează versiunile și dovezile de validare.',B('Deschide dosarul fiscal',()=>go('fiscal-dossier'),'btn')),
 tile(4,'Depunere și recipise','Semnează și depune prin canalul autorizat. Consemnează indexul și recipisa primită; nu se depune automat.',B('Declarații și recipise',()=>go('declaration-work'),'btn')));
 const editor=E('div',undefined,'operational-declaration-host');editor.hidden=true;
 const openEditor=B('Pregătește XML D100 / D300',()=>{if(!validMonth(month.value))return;if(!editor.hidden){disposeEditor?.();disposeEditor=null;editor.hidden=true;openEditor.textContent='Pregătește XML D100 / D300';return;}editor.hidden=false;openEditor.textContent='Închide editorul XML';disposeEditor=mountOperationalDeclarationEditor(editor,{client,month:month.value});},'btn');
 body.append(openEditor,editor);
 const summary=E('div',undefined,'operational-fiscal-summary');body.insertBefore(summary,rows);
 const info=E('div',undefined,'notice');info.append(E('b','Contabilul păstrează controlul raportării.'),E('p','Pregătește XML D100 și D300 din valorile confirmate, sau adaugă originalele generate în SAGA. Validează fiecare fișier în instrumentul oficial înainte de semnare. Calculele fiscale finale și postarea contabilă rămân responsabilitatea contabilului.'));body.append(info,B('Documente ale firmei',()=>go('documents')),B('SAF-T · inspectează originalul',()=>go('saft-source')));
 async function load(){const order=++epoch,m=month.value;if(!validMonth(m)){summary.replaceChildren(E('p','Selectează o lună validă.','notice'));return}summary.replaceChildren(E('p','Se încarcă fișele cabinetului…','mini'));try{const r=await api('/fiscal-dossier?'+new URLSearchParams({client:client.id,month:m}));if(!active||!root.isConnected||order!==epoch)return;const q=summarizeOperationalFiscal(r,client.id,m);
  const step=!q.records.length||q.originals<q.records.length?1:q.receipts<q.records.length?2:2;
  const suggestion=!q.records.length?'Nu există fișe salvate: pregătește declarațiile aplicabile.':q.originals<q.records.length?'Există fișe fără original asociat. Verifică documentele înainte de depunere.':q.receipts<q.records.length?'Există fișe fără recipisă asociată. Verifică starea în registru.':'Consultă fișele și recipisele salvate; verifică și obligațiile neînregistrate.';
  showFlow(step,suggestion);
  const preferred=rows.children[!q.records.length?2:q.originals<q.records.length?2:3];for(const t of rows.children){const b=t.querySelector('button');if(b)b.classList.toggle('secondary',t!==preferred)}

  const h=E('h3','Starea dosarului · '+m),stats=E('div',undefined,'operational-fiscal-stats');for(const [n,l] of [[q.records.length,'Fișe de declarații'],[q.originals,'Originale asociate'],[q.receipts,'Recipise asociate']]){const d=E('div');d.append(E('b',String(n)),E('span',l));stats.append(d)}summary.replaceChildren(h,stats,E('p',q.scope,'mini'));
  if(!q.records.length)summary.append(E('p','Nu există încă fișe salvate pentru această lună. Adaugă declarațiile aplicabile în registru.','notice'),B('Pregătește fișele',()=>go('declaration-work')));
  else{const list=E('div',undefined,'operational-fiscal-list');for(const r of q.records){const item=E('div',undefined,'operational-fiscal-record');item.append(E('b',r.form+' · '+r.period),E('span',r.state,'pill'),E('span',r.original?'Original asociat':'Fără original','mini'),E('span',r.receipt?'Recipisă asociată':'Fără recipisă','mini'));list.append(item)}summary.append(list)}
  if(q.attention.length)summary.append(E('p','Necesită atenție: '+q.attention.join('; '),'notice'));
 }catch(e){if(active&&order===epoch)summary.replaceChildren(E('p',e.message||'Dosarul nu a putut fi încărcat.','error'),B('Încearcă din nou',load))}}
 month.onchange=()=>{disposeEditor?.();disposeEditor=null;editor.hidden=true;openEditor.textContent='Pregătește XML D100 / D300';void load()};void load();return()=>{active=false;epoch++;disposeEditor?.();root.replaceChildren()};
}
