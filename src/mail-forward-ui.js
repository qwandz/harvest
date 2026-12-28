const MAX_BYTES=8*1024*1024,uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const rootPath='/mail-forward';
const E=(tag,text,attrs={})=>{const n=document.createElement(tag);if(text!=null)n.textContent=String(text);for(const [k,v] of Object.entries(attrs))if(v!=null)n.setAttribute(k,String(v));return n};
const B=(label,type='button')=>E('button',label,{type,class:'btn'});
const metadata=v=>typeof v==='string'?v.slice(0,180):'Nedisponibil';
export function forwardAddressPayload(action,revision,confirm){
 if(!['rotate','revoke'].includes(action)||!(revision===null||uuid(revision))||confirm!==true)throw Error('Confirmă explicit modificarea adresei.');
 return {action,revision,confirm:true};
}
export async function downloadForwardEml(fetcher,id,limit=MAX_BYTES,expectedSha=null){
 if(!uuid(id)||!Number.isSafeInteger(limit)||limit<1||limit>MAX_BYTES)throw Error('Mesaj selectat nevalid.');
 const r=await fetcher('/api'+rootPath+'/items/'+encodeURIComponent(id)+'/file',{method:'GET',credentials:'same-origin',cache:'no-store'});
 if(!r.ok)throw Object.assign(Error('Mesajul nu mai este disponibil sau sesiunea a expirat.'),{status:r.status});
 const contentType=r.headers.get('Content-Type')?.split(';')[0]?.trim().toLowerCase();
 const length=r.headers.get('Content-Length');
 if(contentType!=='application/octet-stream'||length&&(!/^\d+$/.test(length)||Number(length)>limit)||!r.body)throw Error('Fișier nevalid sau limită depășită.');
 const reader=r.body.getReader(),chunks=[];let size=0;
 try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();throw Error('Fișierul depășește limita locală.')}chunks.push(value)}}finally{reader.releaseLock()}
 if(!size||length&&Number(length)!==size)throw Error('Fișier incomplet.');
 const file=new File(chunks,'forwarded.eml',{type:'message/rfc822'});
 if(expectedSha!==null){if(typeof expectedSha!=='string'||!/^[a-f0-9]{64}$/.test(expectedSha))throw Error('Amprenta sursei nevalidă.');const bytes=await file.arrayBuffer(),digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');if(digest!==expectedSha)throw Error('Amprenta mesajului descărcat nu coincide cu evidența carantinei.');}
 return file;
}
export function mountMailForward(root,{api,post,onLoadEml=()=>{},notify=()=>{},fetcher=(...a)=>fetch(...a),copyText=v=>navigator.clipboard.writeText(v)}){
 let alive=true,seq=0,busy=false,data=null,error='',message='',prompt=null,after='',back=[];
 const live=n=>alive&&root.isConnected&&seq===n;
 function draw(){
  if(!alive||!root.isConnected)return;
  root.replaceChildren();const panel=E('section',null,{class:'mail-forward-panel panel'});root.append(panel);
  panel.append(E('h2','Redirecționare e-mail · carantină privată'),E('p','Această adresă este o opțiune de primire pentru cabinet, nu o cutie poștală confirmată. Primirea reală necesită configurarea și activarea rutei de către administratorul domeniului. Interfața nu verifică DNS sau livrarea și nu trimite mesaje.',{class:'notice'}),E('p','Mesajul redirecționat rămâne în carantină criptată până la eliminarea explicită; nu afișăm expeditorul, subiectul, corpul sau linkurile. Limita unui mesaj este 8 MiB. Descarcă explicit numai mesajul ales pentru analiza locală a atașamentelor. Clasarea rămâne o declarație manuală, nu dovada identității expeditorului.',{class:'mini'}));
  const refresh=B('Verifică configurația și lista carantinei');refresh.onclick=()=>{if(!busy){back=[];void load('')}};panel.append(refresh);
  if(busy)panel.append(E('p','Operațiune în curs…',{role:'status'}));
  if(message)panel.append(E('p',message,{role:'status'}));if(error)panel.append(E('p',error,{role:'alert',class:'error'}));
  if(!data){panel.append(E('p','Starea nu a fost verificată. Nu se presupune o adresă activă.'));return lock(panel)}
  if(data.configured!==true)panel.append(E('p','Furnizor de primire neconfigurat sau indisponibil pentru acest cabinet; generarea adresei este dezactivată.',{class:'notice'}));
  else{
   const address=data.active===true&&typeof data.address==='string'&&data.address.length>0;
   panel.append(E('p',address?'Adresă secretă generată, rutare efectivă neconfirmată.':'Nu există o adresă secretă activă.',{class:'notice'}));
   if(address){
    panel.append(E('p',data.address,{class:'mail-forward-address'}),E('p','Păstrează adresa secretă și nu o publica. Partajarea ei poate permite altor persoane să trimită mesaje în carantină.',{class:'mini'}));
    const copy=B('Copiază adresa');copy.onclick=()=>{if(!busy)void run(async t=>{await copyText(data.address);if(live(t))message='Adresa a fost copiată explicit.'},e=>error=e.message||'Copiere indisponibilă.')};panel.append(copy);
   }
   const rotate=B(address?'Rotește adresa secretă':'Generează adresă secretă');rotate.onclick=()=>{if(!busy){prompt={type:'rotate'};draw()}};panel.append(rotate);
   if(data.active===true){const revoke=B('Revocă adresa');revoke.onclick=()=>{if(!busy){prompt={type:'revoke'};draw()}};panel.append(revoke)}
  }
  const list=E('section',null,{class:'mail-forward-list'});list.append(E('h3','Mesaje în carantină'));panel.append(list);
  const limits=data.limits||{};const numeric=Object.entries(limits).filter(([k,v])=>typeof v==='number'&&Number.isFinite(v)&&v>=0);
  if(numeric.length)list.append(E('p',numeric.map(([k,v])=>({raw_bytes:'Limită octeți mesaj',max_bytes:'Limită octeți mesaj',items:'Limită mesaje',max_items:'Limită mesaje',retention_days:'Păstrare (zile)',workspace_items:'Mesaje în cabinet',workspace_storage_bytes:'Spațiu cabinet (octeți)',global_items:'Mesaje în total',global_storage_bytes:'Spațiu total (octeți)',workspace_daily_messages:'Mesaje pe zi/cabinet',workspace_daily_bytes:'Octeți pe zi/cabinet',global_daily_messages:'Mesaje pe zi în total',global_daily_bytes:'Octeți pe zi în total',pending_discard_seconds:'Așteptare eliminare rezervare (secunde)',page:'Mesaje pe pagină',page_size:'Mesaje pe pagină'}[k]||'Limită '+k)+': '+v).join(' · '),{class:'mini'}));
  if(!data.items.length)list.append(E('p','Nu există mesaje în această pagină.'));
  for(const item of data.items){
   const card=E('article',null,{class:'mail-forward-record'});card.append(E('h4','Mesaj '+metadata(item.id)),E('p','Primit: '+metadata(item.created_at)+' · '+String(item.size_bytes)+' octeți'),E('p','Amprentă sursă: '+metadata(item.source_sha256),{class:'mini'}));
   card.append(E('p',item.state==='ready'?'Original disponibil':item.state==='pending'?'Primire în curs sau întreruptă':item.state==='discarding'?'Eliminare nefinalizată':'Stare necunoscută',{class:'mini'}));
   if(uuid(item.id)){
    if(item.state==='ready'){const open=B('Descarcă pentru analiză locală');open.onclick=()=>{if(!busy)return download(item)};card.append(open)}
    if(item.discardable===1||item.discardable===true){const discard=B('Elimină mesajul');discard.onclick=()=>{if(!busy){prompt={type:'discard',id:item.id};draw()}};card.append(discard)}
   }
   list.append(card);
  }
  if(back.length){const prev=B('Pagina precedentă');prev.onclick=()=>{if(!busy)void load(back.pop())};list.append(prev)}
  if(data.next&&uuid(data.next)){const next=B('Pagina următoare');next.onclick=()=>{if(!busy){back.push(after);void load(data.next)}};list.append(next)}
  if(prompt){const f=E('form',null,{class:'mail-forward-confirm'}),label=E('label',prompt.type==='rotate'?'Confirm generarea unei adrese noi; adresa veche nu va mai fi valabilă.':prompt.type==='revoke'?'Confirm revocarea adresei secrete. Mesajele din carantină nu sunt clasate automat.':'Confirm eliminarea mesajului selectat din carantină; documentele clasate anterior nu sunt modificate.');label.prepend(E('input',null,{type:'checkbox',name:'confirm',required:'required'}));f.append(label,B('Confirmă','submit'));const cancel=B('Renunță');cancel.onclick=()=>{if(!busy){prompt=null;draw()}};f.append(cancel);panel.append(f);f.onsubmit=e=>{e.preventDefault();if(!busy&&f.elements.confirm.checked){const selected=prompt;void change(selected)}}}
  lock(panel);
 }
 function lock(panel){if(busy)panel.querySelectorAll('button,input').forEach(x=>x.disabled=true)}
 async function run(task,fail=e=>{error=e.message||'Operațiunea nu a reușit.'}){const token=++seq;busy=true;error='';message='';draw();try{await task(token)}catch(e){if(live(token))fail(e)}finally{if(live(token)){busy=false;draw()}}}
 function get(cursor){return api(rootPath+(cursor?'?after='+encodeURIComponent(cursor):''))}
 function valid(value){if(!value||!Array.isArray(value.items)||typeof value.configured!=='boolean'||typeof value.active!=='boolean')throw Error('Răspuns de carantină nevalid.');return value}
 function load(cursor){return run(async t=>{prompt=null;const v=valid(await get(cursor));if(live(t)){data=v;after=cursor}},e=>{data=null;back=[];after='';error=e.message||'Stare indisponibilă.'})}
 function change(p){return run(async t=>{
  prompt=null;
  if(p.type==='discard')await post(rootPath+'/items/'+encodeURIComponent(p.id)+'/discard',{confirm:true});
  else await post(rootPath+'/address',forwardAddressPayload(p.type,data.revision??null,true));
  if(!live(t))return;message=p.type==='discard'?'Mesaj eliminat din carantină.':p.type==='revoke'?'Adresa a fost revocată.':'Adresa a fost generată; ruta de primire nu este verificată.';
  notify(message);
  try{const value=valid(await get(''));if(live(t)){data=value;after='';back=[]}}catch{if(live(t)){data=null;error='Modificarea a fost salvată, dar lista nu a putut fi actualizată. Verifică din nou configurația.'}}
 })}
 function download(item){return run(async t=>{if(typeof item.source_sha256!=='string'||!/^[a-f0-9]{64}$/.test(item.source_sha256))throw Error('Amprenta sursei din carantină este nevalidă.');const file=await downloadForwardEml(fetcher,item.id,MAX_BYTES,item.source_sha256);if(!live(t))return;if(file.size!==item.size_bytes)throw Error('Dimensiunea mesajului descărcat nu coincide cu evidența carantinei.');await onLoadEml(file);if(live(t))message='Mesaj descărcat pentru analiza locală; selectează manual un atașament pentru clasare.'})}
 draw();return ()=>{alive=false;++seq;data=null;prompt=null;root.replaceChildren()};
}
