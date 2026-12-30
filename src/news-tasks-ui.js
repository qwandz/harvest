import {matchesFocus} from './briefing-review.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const TOPICS=[['','Fără filtru'],['tva','TVA'],['pay','Salariați'],['saft','SAF-T'],['pfa','PFA, II, IF']];
const words={yes:'corespunde profilului',no:'nu corespunde profilului',unknown:'profil necompletat'};
/** Preview first: nothing is created until the accountant confirms the exact firms. */
export function mountNewsTasks(root,item,{api,post,notify,today,done}){
 let epoch=0;const select=make('select'),due=make('input'),list=make('div',undefined,'task-list'),status=make('p',undefined,'mini'),error=make('p',undefined,'error'),go=make('button','Creează sarcinile','btn');
 due.type='date';due.min=today;go.type='button';go.disabled=true;status.setAttribute('role','status');error.setAttribute('role','alert');
 for(const [v,t] of TOPICS){const o=make('option',t);o.value=v;select.append(o)}select.value=TOPICS.slice(1).find(([k])=>matchesFocus(item,k))?.[0]||'';
 const field=(t,el)=>{const l=make('label',t,'field');l.append(el);return l};
 const chosen=()=>[...list.querySelectorAll('input:checked')].map(x=>x.value),count=()=>{const n=chosen().length;status.textContent=n+(n===1?' firmă aleasă':' firme alese');go.disabled=!n};
 async function load(){const k=++epoch;error.textContent='';go.disabled=true;try{const {firms}=await api('/news-tasks?topic='+select.value);if(k!==epoch||!root.isConnected)return;
  const rank={yes:0,unknown:1,no:2};list.replaceChildren(...firms.sort((a,b)=>rank[a.match]-rank[b.match]).map(f=>{const l=make('label',undefined,'flex mini'),i=make('input');i.type='checkbox';i.value=f.id;i.checked=f.match==='yes';l.append(i,f.name+' · CUI '+f.cui+(select.value?' · '+words[f.match]:''));return l}));if(!firms.length)list.append(make('p','Adaugă mai întâi o firmă.'));count()}catch(e){if(k===epoch)error.textContent=e.message}}
 list.onchange=count;select.onchange=load;
 go.onclick=async()=>{go.disabled=true;error.textContent='';try{const r=await post('/news-tasks',{title:item.title,url:item.url,clients:chosen(),due_date:due.value||null,confirm:true});notify(r.created+(r.created===1?' sarcină creată':' sarcini create')+(r.existing?' · '+r.existing+' existau deja':'')+'.');done()}catch(e){if(root.isConnected){error.textContent=e.message;count()}}};
 root.append(make('p',item.title),field('Firme după profilul fiscal',select),list,field('Termen, opțional',due),make('p','Citește sursa înainte. Potrivirea vine din profilul salvat și nu stabilește obligații.','mini'),status,error,go);void load();
}
