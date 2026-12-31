import {parseMailEml} from './mail-eml.js';
const kinds=[['invoice','Factură'],['receipt','Bon fiscal'],['z','Raport Z'],['bank','Extras bancar'],['other','Alt document']];
const E=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=String(text);for(const [k,v] of Object.entries(attrs))if(v!=null)n.setAttribute(k,String(v));return n};
const B=(label,type='button')=>E('button',label,{type,class:'btn'});
const P=(root,title)=>{const p=E('section',null,{class:'mail-inbox-panel panel'});p.append(E('h2',title));root.append(p);return p};
const S=(name,label,options,selected='')=>{const l=E('label',label),s=E('select',null,{name,required:'required'});for(const [value,text] of options)s.append(E('option',text,{value}));s.value=selected;l.append(s);return l};
const F=(name,label,type,value,attrs={})=>{const l=E('label',label),i=E('input',null,{name,type,...attrs});i.value=value??'';l.append(i);return l};
const metadata=x=>typeof x==='string'?x.slice(0,300):'Nedeclarat';
export function safeMailAuthURL(value){
 try{const u=new URL(value);return u.protocol==='https:'&&u.hostname==='login.microsoftonline.com'&&!u.username&&!u.password&&!u.port&&u.pathname.endsWith('/oauth2/v2.0/authorize')?u.href:null}catch{return null}
}
const isXmlAttachment=a=>/\.xml$/i.test(a?.name||'')||['application/xml','text/xml'].includes(String(a?.mime||a?.content_type||'').toLowerCase());
export function mailEmlForm(parsed,attachment,selection){
 if(!parsed||!parsed.attachments.includes(attachment)||!(attachment.bytes instanceof Uint8Array)||!selection.confirm)throw Error('Alege și confirmă numai atașamentul local.');
 if(attachment.part_encoding!=='decoded_local')throw Error('Proveniență locală nevalidă.');
 if(isXmlAttachment(attachment)&&selection.kind!=='invoice')throw Error('XML UBL se clasează numai ca factură.');
 const f=new FormData();
 for(const [k,v] of Object.entries({client_id:selection.client_id,kind:selection.kind,period:selection.period,confirm:'on',source_sha256:parsed.source_sha256,attachment_sha256:attachment.sha256,part_index:String(attachment.part_index),part_mime:attachment.mime,part_encoding:attachment.part_encoding}))if(v!=null)f.append(k,v);
 f.append('attachment',new Blob([attachment.bytes],{type:attachment.mime}),attachment.name);
 return f;
}
export function mailGraphFilePayload(message,attachment,revision,selection){
 if(!selection.confirm||!message?.message_id||!attachment?.attachment_id||!revision)throw Error('Selectează atașamentul și reconfirmă conexiunea.');
 if(isXmlAttachment(attachment)&&selection.kind!=='invoice')throw Error('XML UBL se clasează numai ca factură.');
 return {client_id:selection.client_id,kind:selection.kind,period:selection.period,confirm:true,message_id:message.message_id,attachment_id:attachment.attachment_id,connection_revision:revision};
}
export function mailMetadataCard(parent,heading,fields){
 const card=E('article',null,{class:'mail-inbox-record'});card.append(E('h3',heading),E('p','Metadate neconfirmate; nu constituie dovadă a identității expeditorului.',{class:'mini'}));
 for(const [label,value] of fields)card.append(E('p',label+': '+metadata(value)));parent.append(card);return card;
}
const reasonText={empty:'Fișier gol',size_limit:'Limită depășită',nested_message:'Mesaj atașat nesuportat',inline_or_reference:'Conținut inline sau referință',unsupported:'Tip nesuportat',duplicate:'Atașament duplicat'};
export function mountMailInbox(root,{api,post,clients=[],notify=()=>{},onFiled=()=>{},navigate=href=>window.location.assign(href),parse=parseMailEml,mountForward=null,mountTriage=null}){
 const forwardHost=mountForward?E('div',null,{class:'mail-forward-host'}):null;let forwardCleanup=null;
 let alive=true,seq=0,busy=false,local=null,localSelected=null,localError='',graph=null,graphError='',graphMessages=[],graphNext=null,graphMoreUnavailable=false,graphMessage=null,graphAttachments=[],graphSelected=null,graphAttachmentNext=null,evidenceClient='',evidence=[],evidenceNext=null,repeats=[],evidenceError='',message='',destination={client_id:'',kind:'',period:''},graphListed=false,view=mountTriage?'triage':'local';const triageHost=mountTriage?E('div'):null;let triageCleanup=null;
 const live=n=>alive&&root.isConnected&&seq===n;
 const clearGraph=()=>{graphMessages=[];graphNext=null;graphMoreUnavailable=false;graphMessage=null;graphAttachments=[];graphAttachmentNext=null;graphSelected=null;graphListed=false};
 const connected=()=>graph?.connected===true&&graph.configured===true&&!!graph.connection?.revision;
 const revision=()=>graph?.connection?.revision;
 function draw(){
  if(!alive||!root.isConnected)return;
  root.replaceChildren();const wrap=E('div',null,{class:'mail-inbox'});root.append(wrap);
  const intro=P(wrap,view==='triage'?'Surse și dovezi':'Inbox cabinet · documente din e-mail');
  if(view!=='triage')intro.append(E('p','Doar atașamente selectate și confirmate sunt clasate în dosarul unei firme. Nu se citește sau afișează corpul mesajului, nu se deschid linkuri și nu se trimit mesaje. Verifică originalul și firma înainte de clasare.',{class:'notice'}));
  if(message)intro.append(E('p',message,{role:'status'}));
  const tabs=E('nav',null,{class:'mail-inbox-tabs','aria-label':'Sursa documentelor'});
 for(const [key,label] of [...(triageHost?[['triage','De sortat']]:[]),['local','Fișier EML'],['graph','Microsoft Outlook'],...(forwardHost?[['forward','Inbox centralizat']]:[]),['evidence','Dovezi clasate']]){
  const b=B(label);b.className='btn '+(view===key?'':'secondary');b.setAttribute('aria-pressed',String(view===key));b.onclick=()=>{if(!busy){view=key;draw()}};tabs.append(b)
 }
 intro.append(tabs);if(triageHost){wrap.prepend(triageHost);triageHost.hidden=view!=='triage'}if(view!=='triage')intro.append(E('p',localSelected&&view==='local'||graphSelected&&view==='graph'?'Următorul pas: verifică atașamentul și declară firma, tipul și luna.':view==='local'?'Alege un fișier EML, apoi atașamentul de clasat.':view==='graph'?(connected()?graphMessage?'Alege atașamentul din mesajul selectat.':'Deschide lista mesajelor și alege mesajul.':'Verifică starea și conectează explicit Outlook dacă dorești.'):view==='evidence'?'Alege firma pentru consultarea dovezilor păstrate.':'Alege mesajul centralizat și analizează local atașamentele.',{class:'work-flow-next'}));
 if(forwardHost){wrap.append(forwardHost);forwardHost.hidden=view!=='forward';}
  const localPanel=P(wrap,'Fișier .eml local');localPanel.hidden=view!=='local';
  localPanel.append(E('p','Fișierul este analizat local în memorie. Tipuri acceptate: PDF, JPEG, PNG și XML UBL (numai facturi); arhivele ZIP nu sunt acceptate. Mesajul integral, corpul și metadatele expeditorului nu sunt încărcate. Doar octeții atașamentului selectat sunt trimiși după confirmare.',{class:'mini'}));
  const form=E('form',null,{class:'mail-inbox-fields'});const fileLabel=E('label','Alege un fișier .eml'),file=E('input',null,{type:'file',name:'eml',accept:'.eml,message/rfc822',required:'required'});fileLabel.append(file);form.append(fileLabel,B('Analizează local','submit'));localPanel.append(form);form.onsubmit=e=>{e.preventDefault();if(!busy&&file.files?.[0])void parseLocal(file.files[0])};
  if(localError)localPanel.append(E('p',localError,{role:'alert',class:'error'}));
  if(local){
   mailMetadataCard(localPanel,'Metadate din fișier',[['Expeditor',local.sender],['Subiect',local.subject],['Dată',local.date]]);
   localPanel.append(E('p','Atașamente eligibile: '+local.attachments.length+' · Respinse: '+local.rejected.length,{class:'mini'}));
   for(const a of local.attachments){const card=E('article',null,{class:'mail-inbox-record'});card.append(E('h3',metadata(a.name)),E('p',a.mime+' · '+a.size_bytes+' octeți · Partea '+a.part_index));const b=B(localSelected===a?'Selectat':'Selectează atașamentul');b.disabled=localSelected===a||busy;b.onclick=()=>{if(!busy){view='local';localSelected=a;graphSelected=null;destination={client_id:'',kind:'',period:''};draw()}};card.append(b);localPanel.append(card)}
   for(const r of local.rejected)localPanel.append(E('p',metadata(r.name)+' · '+(reasonText[r.reason]||'Atașament respins'),{class:'mini'}));
   const clear=B('Șterge analiza locală');clear.onclick=()=>{if(!busy){local=null;localSelected=null;draw()}};localPanel.append(clear);
  }
  const gp=P(wrap,'Microsoft Outlook / Graph · citire numai la cerere');gp.hidden=view!=='graph';
  gp.append(E('p','Conectarea este opțională, cu acord explicit. Tipuri acceptate pentru clasare: PDF, JPEG, PNG și XML UBL (numai facturi). Arhivele ZIP nu sunt acceptate; pentru tipuri generice serverul verifică octeții la clasare. Nu se accesează corpuri de mesaje, nu se trimit e-mailuri și nu se marchează citirea. Listele se cer numai prin butoanele de mai jos.',{class:'mini'}));
  if(graphError)gp.append(E('p',graphError,{role:'alert',class:'error'}));
  if(!graph)gp.append(E('p','Starea furnizorului nu este disponibilă. Nu există conexiune confirmată.'));
  else gp.append(E('p',connected()?'Conexiune confirmată de server.':graph.configured!==true?'Furnizor neconfigurat sau indisponibil pentru acest cont.':'Nu există conexiune activă; conectează sau reconectează explicit.',{class:'notice'}));
  const refresh=B('Verifică starea conexiunii');refresh.onclick=()=>{if(!busy)void status()};gp.append(refresh);
  if(graph?.configured===true&&!connected()){
   const connect=E('form',null,{class:'mail-inbox-fields'}),label=E('label','Confirm conectarea Microsoft și acordul pentru permisiunile de citire a e-mailului (Mail.Read și permisiunile necesare sesiunii).',{class:'mail-inbox-check'});label.prepend(E('input',null,{type:'checkbox',name:'confirm',required:'required'}));connect.append(label,B('Conectează Microsoft','submit'));connect.onsubmit=e=>{e.preventDefault();if(!busy&&connect.elements.confirm.checked)void connectGraph()};gp.append(connect);
  }
  if(connected()||graph?.has_connection===true){
   const disconnect=E('form',null,{class:'mail-inbox-fields'}),label=E('label','Confirm deconectarea locală și eliminarea tokenurilor salvate; nu trimite e-mailuri și nu șterge mesaje.',{class:'mail-inbox-check'});label.prepend(E('input',null,{type:'checkbox',name:'confirm',required:'required'}));disconnect.append(label,B('Deconectează','submit'));disconnect.onsubmit=e=>{e.preventDefault();if(!busy&&disconnect.elements.confirm.checked)void disconnectGraph()};gp.append(disconnect);
  }
  if(connected()){
   const list=B('Citește lista mesajelor');list.onclick=()=>{if(!busy)void listMessages(false)};gp.append(list);
   if(graphListed&&!graphMessages.length)gp.append(E('p','Lista returnată nu conține mesaje.'));
   for(const m of graphMessages){const card=mailMetadataCard(gp,'Mesaj',[['Expeditor',typeof m.from==='string'?m.from:m.from?.address||m.from?.emailAddress?.address],['Subiect',m.subject],['Dată',m.received_at]]);const btn=B('Citește lista atașamentelor');btn.disabled=!m.has_attachments;btn.onclick=()=>{if(!busy&&m.has_attachments)void listAttachments(m,false)};card.append(btn)}
   if(graphListed&&graphMoreUnavailable)gp.append(E('p','Furnizorul indică mesaje suplimentare, dar pagina următoare nu este disponibilă în limitele de siguranță. Lista nu este completă.',{class:'notice'}));
   if(graphListed&&graphNext){const next=B('Pagina următoare de mesaje');next.onclick=()=>{if(!busy)void listMessages(true)};gp.append(next)}
   if(graphMessage){
    gp.append(E('h3','Atașamente ale mesajului selectat'));if(!graphAttachments.length)gp.append(E('p','Nu există atașamente returnate.'));
    for(const a of graphAttachments){const card=E('article',null,{class:'mail-inbox-record'});card.append(E('h4',metadata(a.name)),E('p',metadata(a.mime||a.content_type)+' · '+String(a.size_bytes??a.size??'necunoscut')+' octeți'));if(a.eligible===true||a.supported===true){const b=B(graphSelected===a?'Selectat':'Selectează atașamentul');b.disabled=graphSelected===a||busy;b.onclick=()=>{if(!busy){view='graph';graphSelected=a;localSelected=null;destination={client_id:'',kind:'',period:''};draw()}};card.append(b)}else card.append(E('p','Atașament neeligibil pentru clasare.',{class:'mini'}));gp.append(card)}
    if(graphAttachmentNext)gp.append(E('p','Lista de atașamente este limitată de furnizor; nu toate atașamentele sunt afișate.',{class:'notice'}))
   }
  }
  if(view==='local'&&localSelected||view==='graph'&&graphSelected){
   const a=localSelected||graphSelected,p=P(intro,'Clasare explicită · '+metadata(a.name)),xml=isXmlAttachment(a);
   p.append(E('p','Asociere declarată, nu identitate verificată. Documentul intră în fluxul obișnuit de verificare. Nu se deduce automat firma, tipul sau luna.',{class:'notice'}));
   const f=E('form',null,{class:'mail-inbox-fields'});f.append(S('client_id','Firma',[['','Alege firma'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])],destination.client_id),S('kind','Tip document',[['','Alege tipul'],...(xml?kinds.filter(([key])=>key==='invoice'):kinds)],xml?'':destination.kind),F('period','Luna actelor','month',destination.period,{required:'required',min:'2000-01',max:'2099-12'}));
   if(xml)p.append(E('p','XML UBL poate fi clasat doar ca factură; selectează explicit tipul Factură.',{class:'notice'}));
   const l=E('label','Confirm atașamentul, firma, tipul și luna declarate; nu trimit mesajul integral.',{class:'mail-inbox-check'});l.prepend(E('input',null,{type:'checkbox',name:'confirm',required:'required'}));f.append(l,B('Clasează atașamentul','submit'));p.append(f);
   f.onsubmit=e=>{e.preventDefault();if(busy||!f.elements.confirm.checked)return;const v=Object.fromEntries(new FormData(f));if(xml&&v.kind!=='invoice')return;destination={client_id:v.client_id,kind:v.kind,period:v.period};void fileSelected({...destination,confirm:true})};
  }
  const ep=P(wrap,'Dovezi private ale atașamentelor clasate');ep.hidden=view!=='evidence';
  ep.append(E('p','Doar metadate de proveniență și identificatorul documentului existent; nu se păstrează sau afișează corpul mesajului.',{class:'mini'}));
  const ef=E('form',null,{class:'mail-inbox-fields'});ef.append(S('client','Firma',[['','Alege firma'],...clients.map(c=>[c.id,c.name+(c.cui?' · '+c.cui:'')])],evidenceClient),B('Citește dovezile','submit'));ep.append(ef);
  ef.onsubmit=e=>{e.preventDefault();if(!busy){evidenceClient=ef.elements.client.value;void loadEvidence(false)}};if(evidenceError)ep.append(E('p',evidenceError,{role:'alert',class:'error'}));
  for(const r of evidence){const row=E('article',null,{class:'mail-inbox-record'});row.append(E('h3','Document '+metadata(r.document_id||r.id)),E('p','Luna '+metadata(r.intake_period||r.period)+' · Sursa '+metadata(r.source_type==='eml'?'EML local':'Microsoft Graph')+' · '+(r.verification==='declared'?'Proveniență declarată':r.verification==='provider_observed'?'Proveniență observată de furnizor':'Verificare necunoscută')),E('p','Amprentă atașament: '+metadata(r.attachment_sha256),{class:'mini'}),E('p',(r.source_type==='eml'?'Amprentă EML declarată: ':'Amprentă referință opacă furnizor (nu mesaj integral): ')+metadata(r.source_sha256),{class:'mini'}),E('p','Tip: '+metadata(r.kind)+' · Stare document: '+metadata(r.status),{class:'mini'}),E('p','Clasat: '+metadata(r.filed_at||r.created_at),{class:'mini'}));ep.append(row)}
  if(repeats.length){ep.append(E('h3','Primite din nou'));for(const r of repeats)ep.append(E('p',metadata(r.name)+' · '+(r.source_type==='eml'?'EML':'Microsoft 365')+' · '+metadata(r.created_at)+' · documentul din dosar a rămas neschimbat.',{class:'mini'}))}
  if(evidenceNext){const b=B('Pagina următoare de dovezi');b.onclick=()=>{if(!busy)void loadEvidence(true)};ep.append(b)}
  if(busy){wrap.querySelectorAll('button,input,select').forEach(x=>{if(!forwardHost?.contains(x)&&!triageHost?.contains(x))x.disabled=true});intro.append(E('p','Operațiune în curs…',{role:'status'}))}
 }
 async function run(task,onError){const token=++seq;busy=true;message='';draw();try{await task(token)}catch(e){if(live(token))onError(e)}finally{if(live(token)){busy=false;draw()}}}
 function parseLocal(file){view='local';return run(async t=>{local=null;localSelected=null;graphSelected=null;localError='';const value=await parse(file);if(live(t))local=value},e=>{localError=e.message||'Fișier local nevalid.'})}
 function status(){return run(async t=>{graphError='';const value=await api('/mail-graph/status');if(live(t)){if(!value||value.connected!==true||value.connection?.revision!==graph?.connection?.revision)clearGraph();graph=value}},e=>{graph=null;clearGraph();graphError=e.message||'Stare indisponibilă.'})}
 function graphFail(e){graphError=e.message||'Operațiunea Graph nu a reușit.';if([401,403,409,410].includes(e.status)){graph=null;clearGraph();graphError+=' Verifică starea sau reconectează explicit.'}}
 function connectGraph(){return run(async t=>{graphError='';const r=await post('/mail-graph/connect',{confirm:true});const url=safeMailAuthURL(r.authorization_url);if(!url)throw Error('Adresă de autorizare nevalidă.');if(live(t))navigate(url)},graphFail)}
 function disconnectGraph(){return run(async t=>{graphError='';await post('/mail-graph/disconnect',{confirm:true});if(live(t)){graph=null;clearGraph();message='Conexiune locală deconectată. Verifică din nou starea.'}},graphFail)}
 function listMessages(more){return run(async t=>{graphError='';const q=new URLSearchParams({connection_revision:revision()});if(more&&graphNext)q.set('cursor',graphNext);const r=await api('/mail-graph/messages'+(String(q)?'?'+q:''));if(live(t)){if(!Array.isArray(r.rows))throw Error('Lista mesajelor este nevalidă.');graphMessages=more?[...graphMessages,...r.rows]:r.rows;graphNext=r.next||null;graphMoreUnavailable=r.has_more===true&&!graphNext;graphMessage=null;graphAttachments=[];graphSelected=null;graphAttachmentNext=null;graphListed=true}},graphFail)}
 function listAttachments(m,more){return run(async t=>{graphError='';const q=new URLSearchParams({message_id:m.message_id,connection_revision:revision()});const r=await api('/mail-graph/attachments?'+q);if(live(t)){if(!Array.isArray(r.rows))throw Error('Lista atașamentelor este nevalidă.');graphMessage=m;graphAttachments=r.rows;graphAttachmentNext=!!r.has_more;graphSelected=null}},graphFail)}
 function fileSelected(selection){return run(async t=>{let r;if(localSelected)r=await api('/mail-inbox/file-eml',{method:'POST',body:mailEmlForm(local,localSelected,selection)});else r=await post('/mail-inbox/file-graph',mailGraphFilePayload(graphMessage,graphSelected,revision(),selection));if(live(t)){message=r.duplicate?'Document deja existent: '+r.id+'. Documentul nu a fost modificat.':'Atașament clasat: '+r.id+'. Verifică documentul în dosarul firmei.';notify(message);localSelected=null;graphSelected=null;evidenceClient=selection.client_id;evidence=[];evidenceNext=null;if(!r.duplicate){try{await onFiled(r)}catch{if(live(t))message+=' Lista documentelor nu a putut fi actualizată acum; documentul este deja salvat.'}}}},e=>{message=e.message||'Clasarea nu a reușit.';if(graphSelected&&[401,403,409,410].includes(e.status))graphFail(e)})}
 function loadEvidence(more){return run(async t=>{evidenceError='';const q=new URLSearchParams({client:evidenceClient});if(more&&evidenceNext)q.set('after',evidenceNext);const r=await api('/mail-inbox?'+q);if(live(t)){evidence=r.rows;repeats=r.repeats||[];evidenceNext=r.next||null}},e=>{evidence=[];repeats=[];evidenceNext=null;evidenceError=e.message||'Dovezi indisponibile.'})}
 draw();if(forwardHost)forwardCleanup=mountForward(forwardHost,{api,post,notify,onLoadEml:file=>{if(!alive||busy)throw Error('Așteaptă încheierea operațiunii curente.');return parseLocal(file)}});if(triageHost)triageCleanup=mountTriage(triageHost,{api,post,clients,notify,onFiled});void status();return ()=>{forwardCleanup?.();triageCleanup?.();alive=false;++seq;local=null;localSelected=null;clearGraph();evidence=[];root.replaceChildren()};
}
