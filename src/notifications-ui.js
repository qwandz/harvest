import './notifications.css';
import {currentBriefingItems,getBriefingRead,markBriefingRead} from './briefing-ui.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const TABS=[['all','Toate'],['work','De rezolvat'],['clients','Clienți'],['news','Fiscal'],['funding','Finanțări']];
const day=v=>new Intl.DateTimeFormat('ro-RO',{dateStyle:'medium',timeZone:'Europe/Bucharest'}).format(new Date(v));
/** Public headlines and calls are read or unread; cabinet work stays until it is done. */
export function mergeNotifications({work=[],news=null,calls=[],read=new Set(),now=new Date()}){
 const day14=+now-14*86400000,left=d=>Math.ceil((Date.parse(d)-+now)/86400000);
 const open=calls.filter(c=>c.status==='open'&&String(c.sourceId).startsWith('ro_')).map(c=>({c,end:(c.deadlines||[]).filter(d=>Date.parse(d)>+now).sort()[0]})).filter(x=>x.end)
  .map(({c,end})=>({id:'call:'+c.sourceId+':'+c.id+':'+end,group:'funding',public:true,urgent:false,title:c.title,text:(left(end)===1?'Mai este o zi':'Mai sunt '+left(end)+' zile')+' · termen '+day(end)+' · '+(c.programme||c.sourceTitle||''),url:c.url,end}));
 const headlines=currentBriefingItems(news,now).filter(i=>Date.parse(i.publishedAt)>=day14).map(i=>({id:i.id,group:i.topic==='funding'?'funding':'news',public:true,urgent:false,title:i.title,text:(i.sourceTitle||'Sursă oficială')+' · '+day(i.publishedAt),url:i.url,at:i.publishedAt}));
 return [...work,...open.sort((a,b)=>a.end.localeCompare(b.end)),...headlines].map(x=>({...x,unread:!x.public||!read.has(x.id)})).sort((a,b)=>b.urgent-a.urgent||!!a.public-!!b.public||b.unread-a.unread);
}
export function mountNotifications({api,owner,onOpen,bells,loadNews}){
 let work=[],more=0,calls=[],news=null,failed=[],tab='all',dialog=null,stopped=false,timer=null;const seenKey='harvest-notified:'+owner;
 const list=()=>mergeNotifications({work,news,calls,read:getBriefingRead(owner)});
 function badge(){const all=list(),n=all.filter(x=>x.unread).length,urgent=all.some(x=>x.urgent);for(const b of bells()){const c=b.querySelector('[data-count]');c.textContent=n?n>99?'99+':n:'';b.dataset.urgent=urgent;b.setAttribute('aria-label',n?'Notificări: '+n:'Notificări')}}
 function screen(){
  if(!('Notification'in window)||Notification.permission!=='granted')return;let seen;try{seen=new Set(JSON.parse(localStorage.getItem(seenKey)||'null')??list().map(x=>x.id))}catch{seen=new Set()}
  const fresh=list().filter(x=>x.unread&&!seen.has(x.id));try{localStorage.setItem(seenKey,JSON.stringify(list().map(x=>x.id).slice(0,500)))}catch{}
  // Firm names stay inside Harvest: a screen notification can be seen by anyone nearby.
  if(fresh.length&&document.hidden)try{new Notification('Harvest Conta',{body:fresh.some(x=>x.urgent)?'Ai o lucrare urgentă.':fresh.length===1?'O notificare nouă.':fresh.length+' notificări noi.',tag:'harvest'})}catch{}
 }
 function draw(){
  if(!dialog)return;const all=list(),head=make('header'),x=make('button','×'),tabs=make('div',undefined,'nt-tabs'),box=make('div',undefined,'nt-list');
  x.type='button';x.setAttribute('aria-label','Închide notificările');x.onclick=()=>dialog.close();head.append(make('h2','Notificări'),x);tabs.setAttribute('role','group');tabs.setAttribute('aria-label','Tip de notificare');
  for(const [id,label] of TABS){const n=all.filter(i=>i.unread&&(id==='all'||i.group===id)).length,b=make('button',label+(n?' · '+n:''));b.type='button';b.setAttribute('aria-pressed',tab===id);b.onclick=()=>{tab=id;draw();dialog.querySelector('[aria-pressed=true]')?.focus()};tabs.append(b)}
  const rows=all.filter(i=>tab==='all'||i.group===tab);
  for(const i of rows.slice(0,60)){
   const row=make(i.url?'a':'button',undefined,'nt-row');row.dataset.group=i.group;if(i.urgent)row.dataset.urgent='';if(!i.unread)row.dataset.read='';
   row.append(make('strong',i.title),make('span',(i.urgent?'Urgent · ':'')+i.text));
   if(i.url){let u;try{u=new URL(i.url)}catch{}if(u?.protocol!=='https:')continue;row.href=u.href;row.target='_blank';row.rel='noopener noreferrer';row.onclick=()=>{markBriefingRead(owner,[i.id]);badge();setTimeout(draw)}}
   else{row.type='button';row.onclick=()=>{dialog.close();onOpen(i)}}
   box.append(row);
  }
  if(!rows.length)box.append(make('p',failed.length?'Unele surse nu au răspuns. Lista poate fi incompletă.':'Nimic nou aici.','nt-empty'));
  const foot=make('footer');if(more&&['all','work'].includes(tab))foot.append(make('p','Încă '+more+' termene sunt în Astăzi.'));if(failed.length&&rows.length)foot.append(make('p','Nu au răspuns: '+failed.join(', ')+'.'));
  const unread=rows.filter(i=>i.public&&i.unread);if(unread.length){const b=make('button','Marchează știrile ca citite','btn secondary small');b.type='button';b.onclick=()=>{markBriefingRead(owner,unread.map(i=>i.id));badge();draw()};foot.append(b)}
  if('Notification'in window&&Notification.permission==='default'){const b=make('button','Anunță-mă și pe ecran','btn secondary small');b.type='button';b.onclick=async()=>{await Notification.requestPermission();screen();draw()};foot.append(b)}
  dialog.replaceChildren(head,tabs,box,foot);
 }
 async function load(){
  if(stopped)return;failed=[];const part=async(name,fn)=>{try{await fn()}catch{failed.push(name)}};
  await part('lucrările cabinetului',async()=>{const r=await api('/notifications');work=r.items;more=r.more});if(stopped)return;badge();draw();
  await Promise.all([part('noutățile fiscale',async()=>{news=await loadNews()}),part('finanțările',async()=>{calls=(await api('/grants?category=all&page=1')).items||[]})]);if(stopped)return;badge();draw();screen();
 }
 const every=()=>{timer=setTimeout(async()=>{await load();if(!stopped)every()},5*60000)};
 void load();every();
 return {badge,refresh:load,setNews:d=>{news=d;badge()},open(){dialog?.remove();dialog=make('dialog',undefined,'nt-panel');dialog.setAttribute('aria-label','Notificări');dialog.onclose=()=>{dialog?.remove();dialog=null};dialog.onclick=e=>{if(e.target===dialog)dialog.close()};document.body.append(dialog);draw();dialog.showModal()},stop(){stopped=true;clearTimeout(timer);dialog?.remove()}};
}
