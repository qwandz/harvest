import {financeFlow,financeEmpty} from './finance-flow-ui.js';
const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const opt=(items,v)=>'<option value="">Alege…</option>'+items.map(([id,label])=>'<option value="'+esc(id)+'"'+(id===v?' selected':'')+'>'+esc(label)+'</option>').join('');
const key=a=>a.id+'|'+a.revision;
const asRef=k=>{const [id,revision]=k.split('|');return {id,revision};};
const card=(title,body)=>'<section class="panel close-module"><div class="panelhead"><h2>'+esc(title)+'</h2></div><div class="section">'+body+'</div></section>';
const money=n=>(Math.floor(n/100))+','+String(n%100).padStart(2,'0')+' RON';
export function mountJournalBulkCorrection(root,{api,post,clients,notify=()=>{}}){
 if(!root)return ()=>{};let client='',period=new Date().toLocaleDateString('sv-SE',{timeZone:'Europe/Bucharest'}).slice(0,7),data=null,from='',to='',ids=[],preview=null,error='',busy=false,epoch=0,disposed=false;
 const alive=()=>!disposed&&root.isConnected,base='/journal-bulk-correction',read=f=>Object.fromEntries(new FormData(f));
 const matching=()=>data?.from.find(a=>key(a)===from)?.drafts||[];
 function render(){
  if(!alive())return;
  const stage=preview?2:data?1:0,flow=financeFlow({steps:['Firma și luna','Alege conturile','Previzualizează și confirmă'],stage,heading:stage===0?'Selectează firma și luna':stage===2?'Verifică fiecare poziție schimbată':data.sealed?'Redeschide luna sigilată înainte de corecții':'Alege contul sursă, destinația și ciornele',copy:stage===0?'Se vor verifica numai ciornele din luna aleasă.':stage===2?'Debitul și creditul rămân egale; confirmă doar corecțiile exacte.':data.sealed?'Ciornele rămân blocate până la redeschiderea explicită.':'Maximum 20 ciorne. Nu modificăm sumele, datele sau documentele.'});
  let h='<div class="close-hero"><span class="eyebrow">CIORNE CONTABILE</span><h1>Corecții în masă pe conturi</h1><p>Alege instantaneul exact al contului sursă, un cont activ de destinație și numai ciornele de corectat. Previzualizează toate pozițiile înainte de confirmare.</p><p class="mini">Maximum 20 de ciorne. Corecția este atomică, cu versiunile originale păstrate. Nu postează și nu schimbă sume, date, descrieri sau documente.</p></div>'+flow+
  card('1 · Alege sursa','<form class="close-filter" data-bulk="filter"><label>Firmă<select name="client" required>'+opt(clients.map(x=>[x.id,x.name+(x.cui?' · '+x.cui:'')]),client)+'</select></label><label>Luna<input type="month" name="period" min="2000-01" value="'+esc(period)+'" required></label><button class="btn" '+(busy?'disabled':'')+'>Deschide ciornele</button></form>')+(busy?'<p role="status">Se încarcă…</p>':'')+(error?'<p class="error" role="alert">'+esc(error)+'</p>':'');
  if(data){
   if(data.sealed)h+=card('Luna este sigilată','<p class="notice">Redeschide luna din Sigiliu de lucru lunar înainte de a corecta ciornele.</p><button type="button" class="btn secondary" data-act="nav:work-month-seal">Deschide sigiliul lunar</button>');
   else h+=card('2 · Selectează exact conturile și ciornele','<form data-bulk="preview"><label>Instantaneu sursă (cont și revizie)<select name="from" required>'+opt(data.from.map(a=>[key(a),a.label+' · rev. '+a.revision.slice(0,8)]),from)+'</select></label><label>Cont activ destinație<select name="to" required>'+opt(data.to.map(a=>[key(a),a.code+' · '+a.name]),to)+'</select></label><div class="close-checklist">'+data.drafts.filter(d=>matching().includes(d.id)).map(d=>'<label class="close-confirm"><input type="checkbox" name="draft" value="'+esc(d.id)+'" '+(ids.includes(d.id)?'checked ':'')+(d.version_count>=20?'disabled':'')+'> <span>'+esc(d.entry_date)+' · '+esc(d.description)+(d.version_count>=20?' · limită revizii':'')+'</span></label>').join('')+(!matching().length?'<p class="empty">Alege sursa pentru a afișa ciornele asociate.</p>':'')+'</div><button class="btn" '+(busy?'disabled':'')+'>Previzualizează corecția</button></form>');
  }
  if(preview)h+=card('3 · Verifică toate corecțiile','<p><strong>'+esc(preview.edits.length)+' ciorne · '+esc(preview.changed_lines)+' poziții</strong> · fiecare păstrează debit și credit egale.</p>'+preview.edits.map(e=>'<div class="close-history"><h3>'+esc(e.entry_date)+' · '+esc(e.description)+'</h3><p>Debit '+esc(money(e.debit))+' · Credit '+esc(money(e.credit))+'</p><ul>'+e.before.map((l,i)=>l.account_id===e.after[i].account_id&&l.account_revision===e.after[i].account_revision?'':'<li>'+esc(l.side==='debit'?'Debit':'Credit')+' · '+esc(l.code+' '+l.name)+' → <b>'+esc(e.after[i].code+' '+e.after[i].name)+'</b> · '+esc(money(l.amount))+'</li>').join('')+'</ul></div>').join('')+'<form data-bulk="apply"><label class="close-confirm"><input name="confirm" type="checkbox" required> Confirm corecțiile exacte de mai sus. Nicio mișcare contabilă nu se postează.</label><button class="btn" '+(busy?'disabled':'')+'>Aplică toate corecțiile</button></form>');
  root.innerHTML='<div class="close-studio">'+h+'</div>';
 }
 async function load(c=client,p=period){
  const t=++epoch;client=c;period=p;data=null;from=to='';ids=[];preview=null;error='';busy=true;render();
  try{const r=await api(base+'?'+new URLSearchParams({client,period}));if(t===epoch)data=r;}
  catch(e){if(t===epoch)error=e.message;}finally{if(t===epoch){busy=false;render();}}
 }
 const change=e=>{if(!e.target.closest('[data-bulk="preview"]'))return;const f=e.target.closest('form');const form=new FormData(f),nextFrom=String(form.get('from')||''),nextTo=String(form.get('to')||'');ids=nextFrom===from?form.getAll('draft').map(String):[];from=nextFrom;to=nextTo;preview=null;error='';render();};
 async function submit(e){const f=e.target.closest('form[data-bulk]');if(!f||!root.contains(f))return;e.preventDefault();if(busy)return;const x=read(f),act=f.dataset.bulk;if(act==='filter'){await load(x.client,x.period);return;}
  const saved=preview,payload={client,period,from:asRef(from),to:asRef(to),drafts:(data?.drafts||[]).filter(d=>ids.includes(d.id)).map(({id,revision})=>({id,revision}))};const t=++epoch;busy=true;error='';render();
  try{if(act==='preview'){const r=await post(base,{...payload,action:'preview'});if(t===epoch)preview=r;}
   else if(act==='apply'&&saved){const r=await post(base,{...payload,action:'apply',source_hash:saved.source_hash,confirm:x.confirm==='on'});if(t===epoch){notify(r.count+' ciorne actualizate.');await load();return;}}
  }catch(e){if(t===epoch){error=e.message;preview=null;}}finally{if(t===epoch){busy=false;render();}}
 }
 root.addEventListener('change',change);root.addEventListener('submit',submit);render();return ()=>{disposed=true;++epoch;root.removeEventListener('change',change);root.removeEventListener('submit',submit);};
}
