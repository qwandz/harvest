import {anafLinkState} from './anaf-link-ui.js';
const make=(tag,text,cls)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e};
const firms=n=>n===1?'1 firmă verificată':n+' firme verificate';
/** Plain state of each connection. Saved access is never shown as a verified firm. */
export function tileState(key,{anaf,saga,savedConnections=[],checks=[],graphConnected=false,pilot=false}={}){
 if(key==='bank')return ['Încarci extrasul','neutral'];
 if(pilot)return ['Cont de probă','neutral'];
 const verified=checks.filter(x=>x.provider===key&&x.client_id&&x.state==='verified').length;
 if(key==='anaf'){
  if(!anaf?.configured)return ['De configurat','pending'];
  if(anaf.callbackMatches===false)return ['Adresă de corectat','failed'];
  if(!anaf.connected)return anafLinkState(anaf.link)?.open?['Așteaptă contabilul','pending']:['Lipsește certificatul','pending'];
  return verified?['Conectat · '+firms(verified),'good']:['Conectat · verifică o firmă','good'];
 }
 if(key==='saga'){
  if(saga?.state==='reauthorize')return ['Cheie nouă necesară','failed'];
  return saga?.connected?[verified?'SAGA WEB · '+firms(verified):'SAGA WEB · cheie salvată','good']:['SAGA C merge prin fișiere','neutral'];
 }
 if(key==='mail')return graphConnected?['Conectat','good']:['Neconectat','neutral'];
 const own=savedConnections.filter(x=>['fgo','oblio','smartbill'].includes(x.provider)),bad=own.some(x=>['failed','reauthorize','revoked','expired'].includes(x.state));
 return bad?['Verifică accesul','failed']:own.length?[own.length===1?'1 firmă':own.length+' firme','good']:['Neconectat','neutral'];
}
const TILES=[['anaf','shield','ANAF','e-Factura din SPV'],['saga','upload','SAGA','Trimiți facturile aprobate'],['bank','bank','Bancă','Extrase și plăți'],['vendors','doc','Facturare','SmartBill, FGO, Oblio'],['mail','message','E-mail','Acte primite pe Microsoft 365']];
export function connectionTiles({icon,open,...state}){
 const nav=make('nav',undefined,'connection-tiles');nav.setAttribute('aria-label','Conexiunile cabinetului');
 for(const [key,pic,title,text] of TILES){
  const b=make('button'),i=make('span',undefined,'connection-tile-icon'),[label,tone]=tileState(key,state),s=make('em',label);
  b.type='button';b.dataset.connectionFamily=key;i.innerHTML=icon(pic);s.dataset.tone=tone;b.append(i,make('strong',title),make('small',text),s);b.onclick=()=>open(key);nav.append(b);
 }
 return nav;
}
