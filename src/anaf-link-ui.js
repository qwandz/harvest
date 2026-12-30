// Interface of the one-time ANAF authorization link: the cabinet panel, the
// public page opened by the certificate holder, and its result page.
import {describeAnafAttempt} from './anaf-auth-diagnostics.js';
import {validateAuthorizationUrl} from './connection-wizard-ui.js';
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n};
const button=(text,action,cls='btn secondary')=>{const n=make('button',text,cls);n.type='button';if(action)n.onclick=action;return n};
export const anafLinkToken=hash=>/^#anaf-autorizare=([a-f0-9]{64})$/.exec(String(hash??''))?.[1]??null;
export const isAnafPublicRoute=hash=>/^#anaf-(autorizare|rezultat)=/.test(String(hash??''));
export const ANAF_RESULT=Object.freeze({
 ok:{title:'Autorizarea a reușit',message:'Cabinetul poate folosi acum e-Factura prin ANAF. Poți închide această pagină; nu trebuie să mai faci nimic.',ok:true},
 eroare:{title:'Autorizarea nu s-a finalizat',message:'Nu s-a salvat niciun acces. Deschide din nou același link și reîncearcă; cabinetul vede în Harvest motivul exact și îți poate trimite un link nou.',ok:false},
 sesiune:{title:'Autorizarea a revenit fără sesiune',message:'Contul din care a pornit autorizarea nu mai este conectat în acest browser. Autentifică-te și repornește din Conexiuni → ANAF, în aceeași fereastră. Dacă certificatul este pe alt calculator, folosește linkul pentru contabil.',ok:false}
});
export function anafLinkState(link,now=Math.floor(Date.now()/1000)){
 if(!link)return null;
 if(link.stage==='authorized')return {text:'Autorizat prin link',tone:'good',open:false};
 if(link.expires<=now)return {text:'Link expirat',tone:'failed',open:false};
 if(link.stage==='failed')return {text:'Încercare nereușită · linkul este încă valabil',tone:'failed',open:true};
 if(link.stage==='started')return {text:'Contabilul a pornit autorizarea',tone:'pending',open:true};
 return {text:'Link activ · așteaptă contabilul',tone:'pending',open:true};
}
const expires=seconds=>new Intl.DateTimeFormat('ro-RO',{timeZone:'Europe/Bucharest',day:'numeric',month:'long',hour:'2-digit',minute:'2-digit'}).format(new Date(seconds*1000));

/** Cabinet panel. `issued` holds the only copy of the link; the server keeps a hash. */
export function anafLinkPanel({status,ready,act,post,refresh,report,issued,setIssued}){
 const el=make('section',undefined,'anaf-link-panel'),state=anafLinkState(status.link);
 el.append(make('h4','Certificatul este pe alt calculator?'),make('p','Trimite contabilului un link valabil 24 de ore. Îl deschide pe calculatorul cu certificatul, confirmă cabinetul și autorizează la ANAF. Nu are nevoie de contul sau de parola ta.','mini'));
 if(state){
  const row=make('div',undefined,'wizard-check'),tag=make('span',state.text,'connection-status');tag.dataset.tone=state.tone;row.append(tag);
  const why=describeAnafAttempt(status.link);if(why?.failed)row.append(make('p',why.message));
  if(state.open)row.append(make('small','Valabil până la '+expires(status.link.expires)));
  el.append(row);
 }
 if(issued&&state?.open){
  const out=make('input');out.type='text';out.readOnly=true;out.value=issued;out.setAttribute('aria-label','Link de autorizare pentru contabil');
  const text='Bună ziua! Vă rog să autorizați cabinetul în ANAF e-Factura. Deschideți linkul pe calculatorul cu certificatul digital (valabil 24 de ore): '+issued;
  const copy=button('Copiază linkul',async()=>{try{await navigator.clipboard.writeText(issued);report('Linkul a fost copiat. Trimite-l numai titularului certificatului.')}catch{out.focus();out.select();report('Linkul este selectat. Apasă Ctrl+C.')}},'btn');
  const mail=make('a','Trimite prin email','btn secondary');mail.href='mailto:?subject='+encodeURIComponent('Autorizare ANAF e-Factura')+'&body='+encodeURIComponent(text);
  const whatsapp=make('a','Trimite pe WhatsApp','btn secondary');whatsapp.href='https://wa.me/?text='+encodeURIComponent(text);whatsapp.target='_blank';whatsapp.rel='noopener noreferrer';
  const actions=make('div',undefined,'flex');actions.append(copy,whatsapp,mail);el.append(out,actions);
 }
 const create=button(state?'Generează un link nou':'Trimite link contabilului',()=>void act(async()=>{
  if(state?.open&&!window.confirm('Linkul anterior nu va mai funcționa. Generezi altul?'))return;
  const r=await post('/anaf/link',{confirm:true});setIssued(r.link);await refresh();report('Linkul este gata. Copiază-l acum; din motive de siguranță nu îl mai putem afișa după ce părăsești pagina.');
 }),issued&&state?.open?'btn secondary small':'btn secondary');create.disabled=!ready;el.append(create);
 if(state?.open)el.append(button('Anulează linkul',()=>void act(async()=>{await post('/anaf/link/revoke',{confirm:true});setIssued('');await refresh();report('Linkul a fost anulat.')}),'btn secondary small'));
 return el;
}

const shell=(root,title)=>{
 const main=make('main',undefined,'anaf-public'),card=make('section',undefined,'anaf-public-card'),brand=make('a','Harvest Conta','anaf-public-brand');brand.href='#prezentare';
 const h=make('h1',title);h.tabIndex=-1;card.append(brand,h);main.append(card);root.replaceChildren(main);h.focus({preventScroll:true});return card;
};
export function mountAnafResult(root,result){
 const info=Object.hasOwn(ANAF_RESULT,result)?ANAF_RESULT[result]:ANAF_RESULT.eroare,card=shell(root,info.title);
 card.dataset.tone=info.ok?'good':'failed';card.append(make('p',info.message));
 if(!info.ok){const a=make('a','Deschide Harvest','btn');a.href=result==='sesiune'?'#autentificare':'#prezentare';card.append(a)}
}
/** The page explains exactly what is granted before any request starts. */
export function mountAnafAuthorize(root,{token,post,onNavigate=url=>{location.href=url}}){
 const card=shell(root,'Autorizare ANAF e-Factura'),body=make('div',undefined,'anaf-public-body');body.setAttribute('aria-live','polite');body.append(make('p','Verificăm linkul…'));card.append(body);
 const fail=message=>{const p=make('p',message,'error');p.setAttribute('role','alert');body.replaceChildren(p)};
 if(!token){fail('Linkul este incomplet. Copiază-l integral din mesajul primit.');return}
 void post('/anaf/link/open',{token}).then(info=>{
  if(!body.isConnected)return;
  const who=make('p','Cabinetul care cere acces:'),name=make('strong',info.workspace,'anaf-public-name');
  const list=make('ul');for(const text of ['Harvest va putea citi, descărca și transmite e-Facturi pentru firmele la care certificatul tău are drepturi în SPV.','Certificatul și PIN-ul rămân la tine: le folosești numai pe pagina ANAF.','Poți retrage accesul oricând din contul ANAF, iar cabinetul îl poate deconecta din Harvest.'])list.append(make('li',text));
  const prepare=make('p','Înainte să continui: introdu tokenul în calculator și folosește certificatul înrolat în SPV. Când browserul întreabă, alege certificatul și scrie PIN-ul.','notice');
  const form=make('form'),label=make('label',undefined,'institution-confirm'),box=make('input');box.type='checkbox';box.required=true;label.append(box,document.createTextNode(' Cunosc acest cabinet și autorizez accesul descris mai sus.'));
  const error=make('p','','error');error.setAttribute('role','alert');const go=make('button','Continuă la ANAF','btn');go.type='submit';form.append(label,go,error);
  form.onsubmit=async e=>{e.preventDefault();if(!box.checked||go.disabled)return;go.disabled=true;error.textContent='';
   try{const r=await post('/anaf/link/start',{token,confirm:true});if(form.isConnected)onNavigate(validateAuthorizationUrl(r.url,location.origin))}
   catch(x){error.textContent=x.message}finally{go.disabled=false}};
  body.replaceChildren(who,name,list,prepare,form,make('small','Link valabil până la '+expires(info.expires)));
 }).catch(e=>{if(body.isConnected)fail(e.message)});
}
