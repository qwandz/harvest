import {splitInstitutions,decisions} from './institution-profile.js';
import {CONNECTION_GUIDE} from './connection-setup-guide.js';
import {serviceById} from './connection-service-catalog.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n};
const roles=new Map(CONNECTION_GUIDE.flatMap(g=>g.rows.map(r=>[r[0],r[1]])));
export function institutionSummary(id){
 const service=serviceById(id);
 return {name:service.name,role:roles.get(service.name),documents:service.credential,channel:service.mode,result:service.steps[2][1]};
}
export function mountInstitutionProfile(root,{client,api,post,choose}){
 let disposed=false,loading=false;
 const live=()=>!disposed&&root.isConnected;
 function button(title,fn,main=false){const b=make('button',title,'btn '+(main?'':'secondary small'));b.type='button';b.onclick=fn;return b}
 async function load(){
  root.textContent='Se încarcă profilul…';
  try{
   const {items}=await api('/institution-profile?client='+encodeURIComponent(client.id));
   if(!live())return;
   const groups=splitInstitutions(items);root.replaceChildren();
   for(const [state,ids] of Object.entries(groups)){
    const section=make('details'),title=make('summary',decisions[state]+' · '+ids.length);
    section.open=state==='confirmed'||state==='review'&&!groups.confirmed.length;
    section.append(title);root.append(section);
    if(!ids.length)section.append(make('p','Nicio instituție în acest grup.'));
    for(const id of ids){
     const row=items.find(x=>x.service===id),s=institutionSummary(id),card=make('article',null,'panel section');
     card.append(make('h3',s.name),make('p',s.role+' · '+s.channel,'mini'),make('p',s.documents),make('p','Rezultat urmărit · '+s.result));
     if(row)card.append(make('p','Decizie din '+row.updated_at+' UTC','mini'));
     const actions=make('div',null,'connection-actions'),msg=make('p');msg.setAttribute('role','status');
     actions.append(button('Deschide ghidul',()=>choose(id),state==='confirmed'));
     for(const [next,label] of Object.entries(decisions))if(next!==state)actions.append(button(label,async()=>{
      if(loading||!window.confirm(client.name+' · '+s.name+' · '+label+'? Se modifică numai profilul intern.'))return;
      loading=true;root.inert=true;
      try{
       await post('/institution-profile',{client:client.id,cui:client.cui,revision:row?.revision??0,service:id,state:next,confirm:true});
       if(live())await load();
      }catch(e){if(live())msg.replaceChildren(make('span',e.message),button('Reîncarcă',load))}
      finally{loading=false;root.inert=false}
     }));
     card.append(actions,msg);section.append(card);
    }
   }
  }catch(e){if(live())root.replaceChildren(make('p',e.message),button('Reîncearcă',load))}
 }
 void load();return ()=>{disposed=true};
}
