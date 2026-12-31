import {parseMailEml} from './mail-eml.js';
import {downloadForwardEml} from './mail-forward-ui.js';
import {mailEmlForm,mailGraphFilePayload} from './mail-inbox-ui.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const KINDS=[['invoice','Factură'],['receipt','Bon fiscal'],['z','Raport Z'],['bank','Extras bancar'],['other','Alt document']];
const WHY={empty:'fișier gol',size_limit:'peste limita de mărime',nested_message:'mesaj în mesaj',inline_or_reference:'imagine din corpul mesajului',unsupported:'conținutul nu este PDF, poză sau factură XML',duplicate:'apare de două ori în același mesaj'};
const address=v=>(String(v??'').toLowerCase().match(/[^\s<>"',;]+@[^\s<>"',;]+/)||[''])[0];
/** One firm uses the address: proposed. Two or more: nobody guesses, the accountant chooses. */
export function firmFor(sender,clients){
 const a=address(sender),same=a?clients.filter(c=>address(c.email)===a):[];
 return same.length===1?{client:same[0].id,note:'Propus după adresa din fișa clientului'}:{client:'',note:same.length?same.length+' firme folosesc adresa aceasta. Alege firma.':'Expeditor necunoscut. Alege firma.'};
}
export function kindFor(name,mime){
 const n=String(name).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 if(/xml/.test(mime)||/\.xml$/.test(n))return 'invoice';
 return /extras|statement/.test(n)?'bank':/raport.?z|\bz[-_ ]?\d/.test(n)?'z':/\bbon/.test(n)?'receipt':/fact|invoice/.test(n)?'invoice':'';
}
export function monthFor(date,now=new Date()){const d=new Date(date),t=isNaN(d)||d>now||now-d>400*86400000?now:d;return new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit'}).format(t).slice(0,7)}
export function fromEml(parsed,source,clients,origin=null){
 const base={source,sender:parsed.sender,subject:parsed.subject,origin},firm=firmFor(parsed.sender,clients),month=monthFor(parsed.date);
 return {rows:parsed.attachments.map(a=>({...base,key:'eml:'+a.sha256+':'+parsed.source_sha256,name:a.name,mime:a.mime,hash:a.sha256,parsed,part:a,...firm,kind:kindFor(a.name,a.mime),month,state:'open'})),
  held:parsed.rejected.map(r=>({...base,key:'held:'+parsed.source_sha256+':'+r.part_index,name:r.name,why:WHY[r.reason]||'atașament respins'}))};
}
export function mountTriage(root,{api,post,clients,notify,onFiled,fetcher=(...a)=>fetch(...a)}){
 let stopped=false,busy='',rows=[],held=[],notes=[],asked=false;const live=()=>!stopped&&root.isConnected;
 const add=({rows:r,held:x})=>{for(const i of r)if(!rows.some(o=>o.key===i.key))rows.push(i);for(const i of x)if(!held.some(o=>o.key===i.key))held.push(i)};
 async function known(){
  const open=rows.filter(r=>r.state==='open'),hashes=[...new Set(open.filter(r=>r.hash).map(r=>r.hash))].slice(0,200),graph=open.filter(r=>r.graph).slice(0,60).map(r=>({message_id:r.graph.message.message_id,attachment_id:r.graph.attachment.attachment_id}));
  if(!hashes.length&&!graph.length)return;const k=await post('/mail-inbox/known',{hashes,graph});
  for(const r of open){const f=k.hashes.find(x=>x.key===r.hash)||(r.graph&&k.graph.find(x=>x.message_id===r.graph.message.message_id&&x.attachment_id===r.graph.attachment.attachment_id));if(f){r.state='known';r.found=f;r.client=f.client_id}}
 }
 async function work(text,fn){if(busy)return;busy=text;notes=[];draw();try{await fn();if(live())await known()}catch(e){notes.push(e.message||'Operațiunea nu a reușit.')}finally{busy='';if(live())draw()}}
 async function files(list){for(const f of list){try{add(fromEml(await parseMailEml(f),'Fișier EML',clients))}catch(e){held.push({key:'file:'+f.name+f.size,name:f.name,source:'Fișier EML',why:e.message})}if(!live())return}}
 async function forwarded(){
  let after='';do{const r=await api('/mail-forward'+(after?'?after='+after:''));if(!live())return;
   for(const i of r.items.filter(i=>i.state==='ready')){
    if(rows.some(o=>o.origin===i.id)||held.some(o=>o.origin===i.id))continue;
    try{const f=await downloadForwardEml(fetcher,i.id,undefined,i.source_sha256),p=fromEml(await parseMailEml(f),'Redirecționat',clients,i.id);if(!p.rows.length&&!p.held.length)p.held.push({key:'fwd:'+i.id,origin:i.id,name:'Mesaj fără atașamente',source:'Redirecționat',sender:'',why:'nu are ce intra în dosar'});add(p)}
    catch(e){if([401,403].includes(e.status))throw e;held.push({key:'fwd:'+i.id,origin:i.id,name:'Mesaj redirecționat',source:'Redirecționat',why:e.message})}
    if(!live())return}
   after=r.next||''}while(after)
 }
 async function outlook(){
  const s=await api('/mail-graph/status');if(!s.connected||!s.connection?.revision)return;const rev=s.connection.revision,list=await api('/mail-graph/messages?'+new URLSearchParams({connection_revision:rev}));
  for(const m of list.rows.filter(m=>m.has_attachments)){
   if(rows.some(r=>r.graph?.message.message_id===m.message_id))continue;const a=await api('/mail-graph/attachments?'+new URLSearchParams({message_id:m.message_id,connection_revision:rev}));if(!live())return;
   const sender=typeof m.from==='string'?m.from:m.from?.address||m.from?.emailAddress?.address||'',base={source:'Microsoft 365',sender,subject:m.subject||''},firm=firmFor(sender,clients);
   add({rows:a.rows.filter(x=>x.eligible===true||x.supported===true).map(x=>({...base,key:'graph:'+m.message_id+':'+x.attachment_id,name:x.name,mime:x.mime||x.content_type||'',graph:{message:m,attachment:x,rev},...firm,kind:kindFor(x.name,x.mime||''),month:monthFor(m.received_at),state:'open'})),
    held:a.rows.filter(x=>!(x.eligible===true||x.supported===true)).map(x=>({...base,key:'graph:'+m.message_id+':'+x.attachment_id,name:x.name||'Atașament fără nume',why:'tip care nu intră în dosar'}))});
   if(a.has_more)notes.push('Un mesaj are mai multe atașamente decât s-au putut citi. Verifică-l în Outlook.');
  }
  if(list.next||list.has_more)notes.push('Sunt afișate cele mai noi mesaje din Outlook, nu toate.');
 }
 const bring=()=>work('Se aduc mesajele…',async()=>{asked=true;for(const [name,fn] of [['Mesajele redirecționate',forwarded],['Microsoft 365',outlook]])try{await fn()}catch(e){if(!live())return;notes.push(name+': '+(e.message||'indisponibil')+'.')}});
 const file=r=>work('Se pune în dosar…',async()=>{
  const s={client_id:r.client,kind:r.kind,period:r.month,confirm:true},x=r.graph?await post('/mail-inbox/file-graph',mailGraphFilePayload(r.graph.message,r.graph.attachment,r.graph.rev,s)):await api('/mail-inbox/file-eml',{method:'POST',body:mailEmlForm(r.parsed,r.part,s)});
  if(!live())return;r.state=x.duplicate?'known':'done';r.found={id:x.id,client:clients.find(c=>c.id===r.client)?.name||'',period:x.duplicate?'':r.month};notify(x.duplicate?'Era deja în dosar. Am notat că a venit din nou.':'Atașamentul este în dosar.');
  if(!x.duplicate)try{await onFiled(x)}catch{notes.push('Documentul este salvat, dar lista de documente nu s-a actualizat.')}
 });
 const drop=origin=>work('Se elimină mesajul…',async()=>{await post('/mail-forward/items/'+encodeURIComponent(origin)+'/discard',{confirm:true});if(!live())return;rows=rows.filter(r=>r.origin!==origin);held=held.filter(r=>r.origin!==origin);notify('Mesajul a fost eliminat. Documentele din dosar rămân.')});
 const from=r=>[r.source,r.sender,r.subject].filter(Boolean).join(' · ');
 function remove(origin,all){
  const b=make('button','Elimină mesajul','btn secondary small');b.type='button';b.disabled=!!busy;
  b.onclick=()=>{if(b.dataset.sure){void drop(origin);return}b.dataset.sure='1';b.textContent=all?'Apasă din nou ca să elimini':'Are atașamente nesortate. Elimini totul?'};return b;
 }
 function draw(){
  if(!live())return;const open=rows.filter(r=>r.state==='open'),closed=rows.filter(r=>r.state!=='open'),box=make('section',undefined,'panel mt'),head=make('div',undefined,'mt-head'),t=make('div');
  t.append(make('h2','De sortat'),make('p',busy||(open.length?(open.length===1?'Un atașament așteaptă':open.length+' atașamente așteaptă')+' o firmă.':asked||rows.length?'Nimic de sortat acum.':'Mesajele redirecționate, Outlook și fișierele EML ajung în aceeași listă.')));t.lastChild.setAttribute('role','status');
  const get=make('button','Adu mesajele noi','btn');get.type='button';get.disabled=!!busy;get.onclick=bring;const l=make('label','Adaugă fișiere EML','btn secondary mt-file'),f=make('input');f.type='file';f.accept='.eml,message/rfc822';f.multiple=true;f.disabled=!!busy;f.onchange=()=>{const list=[...f.files];if(list.length)void work('Se citesc fișierele…',()=>files(list))};l.append(f);
  head.append(t,get,l);box.append(head);for(const n of notes){const p=make('p',n,'notice');p.setAttribute('role','alert');box.append(p)}
  for(const r of open){
   const form=make('form',undefined,'mt-row'),info=make('div'),go=make('button','Pune în dosar','btn');info.append(make('strong',r.name),make('small',from(r)),make('small',r.note,r.client?'mt-ok':'mt-ask'));
   const sel=(label,opts,value,set)=>{const w=make('label',label),s=make('select');s.required=true;for(const [v,x] of opts){const o=make('option',x);o.value=v;s.append(o)}s.value=value;s.disabled=!!busy;s.onchange=()=>set(s.value);w.append(s);return w};
   const m=make('label','Luna'),mi=make('input');mi.type='month';mi.required=true;mi.min='2000-01';mi.value=r.month;mi.disabled=!!busy;mi.onchange=()=>{r.month=mi.value};m.append(mi);
   go.type='submit';go.disabled=!!busy;const xml=/xml/.test(r.mime)||/\.xml$/i.test(r.name);
   form.append(info,sel('Firma',[['','Alege firma'],...clients.map(c=>[c.id,c.name])],r.client,v=>{r.client=v}),sel('Tip',xml?[['invoice','Factură']]:[['','Alege tipul'],...KINDS],xml?'invoice':r.kind,v=>{r.kind=v}),m,go);if(xml)r.kind='invoice';
   form.onsubmit=e=>{e.preventDefault();if(r.client&&r.kind&&r.month)void file(r)};box.append(form);
  }
  const list=(title,items,text)=>{if(!items.length)return;const d=make('details',undefined,'mt-more');d.append(make('summary',title+' · '+items.length));for(const r of items){const p=make('div',undefined,'mt-line'),x=make('div');x.append(make('strong',r.name),make('small',from(r)),make('small',text(r)));p.append(x);if(r.origin&&items.findIndex(o=>o.origin===r.origin)===items.indexOf(r))p.append(remove(r.origin,!open.some(o=>o.origin===r.origin)));d.append(p)}box.append(d)};
  list('În dosar',closed,r=>(r.state==='done'?'Pus acum în dosar: ':'Era deja în dosar: ')+(r.found?.client||'')+(r.found?.period?' · '+r.found.period:''));
  list('Izolate',held,r=>'Nu intră în dosar: '+String(r.why).replace(/\.+$/,'')+'.');
  root.replaceChildren(box);
 }
 draw();return()=>{stopped=true;rows=[];held=[];root.replaceChildren()};
}
