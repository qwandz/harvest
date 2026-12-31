import {PAPERS} from './paper-requests.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const ro=d=>d.split('-').reverse().join('.');
export const firmsText=n=>n===1?'1 firmă':n+(n%100>=20||n%100===0&&n?' de ':' ')+'firme';
export function paperMessage(kinds,period,due,note=''){return 'Bună ziua! Pentru luna '+ro(period)+' mai avem nevoie de: '+kinds.map(k=>PAPERS[k].toLowerCase()).join(', ')+'. Te rugăm să le încarci în Harvest până la '+ro(due)+'.'+(note.trim()?'\n'+note.trim():'')}
export function defaultDue(today){const d=new Date(today+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+5);return d.toISOString().slice(0,10)}
/** All firms, one list, one message shown before sending; only failed firms stay selected. */
export function mountPaperRequests(root,{api,post,period,live,onClose}){
 let data=null,due='',note='',busy=false,failed=new Map(),sent=new Map(),error='';const pick=new Map();
 const same=()=>live()&&root.isConnected;
 async function load(){try{const r=await api('/paper-requests?period='+period);if(!same())return;data=r;due=defaultDue(r.today);for(const c of r.clients)if(c.account)pick.set(c.id,new Set(c.missing));draw()}catch(e){if(same()){error=e.message;draw()}}}
 const chosen=()=>data.clients.filter(c=>pick.get(c.id)?.size);
 function draw(){
  const head=make('div',undefined,'mf-head'),t=make('div'),x=make('button','Închide','btn secondary small');x.type='button';x.disabled=busy;x.onclick=onClose;t.append(make('h2','Cere actele lipsă · '+ro(period)),make('p','Bifate: ce a trimis firma în ultimele trei luni și lipsește acum. Schimbă ce vrei.'));head.append(t,x);
  if(!data){root.replaceChildren(head,make('p',error||'Se verifică toate firmele…'));return}
  const list=make('div'),order=[...data.clients].sort((a,b)=>failed.has(b.id)-failed.has(a.id)||(b.account&&b.missing.length)-(a.account&&a.missing.length)||a.name.localeCompare(b.name,'ro'));
  for(const c of order){
   const row=make('div',undefined,'mf-row'),n=make('div'),box=make('div',undefined,'mf-links'),done=sent.get(c.id);
   const info=done||(!c.account?'Trimite-i linkul, apoi îi poți cere acte.':[c.got.length&&'Primit: '+c.got.map(k=>PAPERS[k]).join(', '),c.asked.length&&'Cerut deja: '+c.asked.map(k=>PAPERS[k]).join(', '),!c.history&&'Fără istoric: alege tu'].filter(Boolean).join(' · ')||'Nimic primit în lună');
   n.append(make('strong',c.name),make('small',info));if(failed.has(c.id)){const e=make('small',failed.get(c.id),'error');e.setAttribute('role','alert');n.append(e)}
   if(c.account&&!done)for(const k of Object.keys(PAPERS)){if(c.asked.includes(k))continue;const l=make('label',PAPERS[k],'mf-chip'),i=make('input');i.type='checkbox';i.checked=pick.get(c.id).has(k);i.disabled=busy;i.setAttribute('aria-label',PAPERS[k]+' · '+c.name);i.onchange=()=>{pick.get(c.id)[i.checked?'add':'delete'](k);foot()};l.prepend(i);box.append(l)}
   // The app opens the invitation; the request waits until the client has an account.
   if(!c.account){const v=make('button','Invită clientul','btn secondary small');v.type='button';v.dataset.act='invite:'+c.id;v.setAttribute('aria-label','Invită clientul · '+c.name);box.append(v)}
   row.append(n,box);list.append(row);
  }
  const f=make('form'),d=make('input'),m=make('textarea'),dl=make('label','Până la'),ml=make('label','Adaugă un rând (opțional)'),prev=make('div',undefined,'mf-left'),ok=make('input'),ol=make('label',undefined,'flex'),send=make('button','','btn');
  d.type='date';d.required=true;d.min=data.today;d.value=due;m.maxLength=500;m.rows=2;m.value=note;dl.append(d);ml.append(m);ok.type='checkbox';ok.required=true;ol.append(ok,'Confirm firmele și mesajul');
  function foot(){const c=chosen(),first=c[0];send.disabled=busy||!c.length;send.textContent=(failed.size?'Reîncearcă la ':'Trimite la ')+firmsText(c.length);prev.replaceChildren(make('strong','Mesajul'),make('p',first?first.name+': '+paperMessage([...pick.get(first.id)],period,d.value||due,m.value):'Alege cel puțin un act.'));if(c.length>1)prev.append(make('small','Fiecare firmă primește lista ei.'))}
  d.onchange=()=>{due=d.value||due;foot()};m.oninput=()=>{note=m.value;foot()};
  f.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const c=chosen();failed=new Map();draw();
   for(const x of c){try{const kinds=[...pick.get(x.id)],r=await post('/paper-requests',{client_id:x.id,period,kinds,due_date:due,message:paperMessage(kinds,period,due,note),confirm:true});sent.set(x.id,r.requested.length?'Trimis: '+r.requested.map(k=>PAPERS[k]).join(', '):'Era cerut deja');pick.set(x.id,new Set())}catch(e){failed.set(x.id,'Netrimis: '+(e instanceof TypeError?'conexiunea s-a întrerupt.':e.message))}if(!same())return}
   busy=false;draw();root.querySelector('[data-result]')?.focus()};
  f.append(dl,ml,prev,ol,send);const result=make('p',sent.size||failed.size?'Trimis la '+firmsText(sent.size)+(failed.size?'. Netrimis la '+firmsText(failed.size)+': au rămas bifate.':'.'):'');result.dataset.result='';result.tabIndex=-1;result.setAttribute('role','status');
  root.replaceChildren(head,result,list);if(data.clients.some(c=>c.account)){root.append(f);foot()}
 }
 root.classList.add('mf-body','mf-papers');draw();void load();
}
