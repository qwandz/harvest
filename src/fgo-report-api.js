import {isPilot} from './plans.js';
import {accountingDay} from './workflow.js';
import {readBoundedJSON} from './request-limits.js';
import {previewFgoTrialBalance,previewFgoBankBalanceSummary} from './fgo-report-read.js';
const PREFIX='/api/fgo-report/';
const enabled=(env,u)=>!isPilot(u)&&env.FGO_REPORT_READ_ENABLED==='true'&&env.FGO_REPORT_PROD_ENABLED==='true';
const validId=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(s);
const validCui=s=>typeof s==='string'&&/^[1-9]\d{1,9}$/.test(s);
// Coordinate the documented 1/s identity/read limit across cabinets and the
// existing invoice connector. Trial balance additionally requires 10s/CUI.
export async function reserveFgoRead(env,h,cui,{trial=false}={}){
 if(!validCui(cui)||!h.encryptionReady(env))throw h.err(409,'Firma sau configurația securizată FGO nu este disponibilă.');
 const now=Date.now(),gate=async(key,ms)=>h.first(env,'INSERT INTO login_attempts(key,count,window) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1,window=excluded.window WHERE login_attempts.window<=excluded.window-? RETURNING count',await h.sha('fgo|'+key+'|'+cui+'|'+env.TOKEN_ENCRYPTION_KEY),now,ms);
 if(!await gate('identity-read',1000))throw h.err(429,'Așteaptă o secundă înainte de altă consultare FGO pentru această firmă.');
 if(trial&&!await gate('trial-balance',10000))throw h.err(429,'Așteaptă 10 secunde între consultările balanței FGO pentru această firmă.');
}
function fixtureTransport(kind,period,stamp){
 let calls=0;const envelope=data=>'{"data":'+data+',"meta":{"timestamp":'+JSON.stringify(stamp)+'}}';
 const monthEnd=new Date(Date.UTC(Number(period?.slice(0,4)),Number(period?.slice(5,7)),0)).toISOString().slice(0,10),today=accountingDay(),last=monthEnd>today?today:monthEnd;
 const trial=()=>'{"an":'+Number(period.slice(0,4))+',"luna":'+Number(period.slice(5,7))+',"data_de_la":"'+period+'-01","data_pana_la":"'+last+'","conturi":[{"cont":"4111","denumire":"Exemplu fictiv","sold_initial_debit":1000.00,"sold_initial_credit":0.00,"rulaje_debitoare":500.01,"rulaje_creditoare":300.00,"sold_final_debit":1200.01,"sold_final_credit":null}]}';
 const bank=()=>'{"numar_conturi":2,"actualizat_la":'+JSON.stringify(stamp)+',"totaluri":[{"valuta":"RON","numar_conturi":1,"total_disponibil":99.99},{"valuta":"EUR","numar_conturi":1,"total_disponibil":10.00}],"conturi":[{"iban":"FICTIV_A","nume":"Exemplu","valuta":"RON","sold":99.99,"sursa":"manual_sau_extras","actualizat_la":'+JSON.stringify(stamp)+'},{"iban":null,"nume":"Exemplu","valuta":"EUR","sold":10.00,"sursa":null,"actualizat_la":null}]}';
 return async(url)=>{if(++calls===1&&url==='https://api.fgo.ro/v2/identitate')return new Response(envelope('{"drepturi":["contabilitate:citire","solduri:citire"],"expira_la":null}'),{headers:{'Content-Type':'application/json'}});if(calls!==2||kind==='trial'&&!url.startsWith('https://api.fgo.ro/v2/balante/balanta-contabila?')||kind==='bank'&&url!=='https://api.fgo.ro/v2/solduri-conturi-bancare')throw Error();return new Response(envelope(kind==='trial'?trial():bank()),{headers:{'Content-Type':'application/json'}});};
}
const OWNER_GUARD="EXISTS(SELECT 1 FROM clients c JOIN workspaces w ON w.id=c.workspace_id JOIN users a ON a.workspace_id=w.id AND a.id=? AND a.role='accountant' JOIN sessions s ON s.user_id=a.id AND s.hash=? AND s.expires>? LEFT JOIN team_members tm ON tm.user_id=a.id WHERE c.id=? AND c.workspace_id=? AND c.cui=? AND tm.user_id IS NULL AND (?='sample' OR w.access_mode!='pilot'))";
export async function handleFgoReport(req,env,u,h){
 const url=new URL(req.url);if(!url.pathname.startsWith(PREFIX))return null;h.accountant(u);const op=url.pathname.slice(PREFIX.length);
 if(op==='status'&&req.method==='GET'){
  const id=url.searchParams.get('client_id');if(!validId(id))throw h.err(400,'Alege firma.');const c=await h.checkClient(env,u,id);
  const configured=!isPilot(u)&&!!await h.first(env,"SELECT 1 AS ok FROM external_connections WHERE workspace_id=? AND client_id=? AND provider='fgo'",u.workspace_id,c.id);
  return h.json({client_id:c.id,enabled:enabled(env,u),configured,trialScope:'contabilitate:citire',bankScope:'solduri:citire',plan:'Premium / Enterprise eligibil conform furnizorului',providerVerified:false});
 }
 if(op!=='preview'||req.method!=='POST')throw h.err(404,'Operațiune FGO necunoscută.');await h.limit(req,env,'fgo-report');const b=await readBoundedJSON(req,h.err,4096);
 if(!validId(b.client_id)||!['trial','bank'].includes(b.kind)||!['sample','official'].includes(b.mode)||b.confirmRead!==true)throw h.err(400,'Alege firma, raportul și confirmă citirea.');
 if(b.kind==='trial'&&(typeof b.period!=='string'||!/^20\d{2}-(0[1-9]|1[0-2])$/.test(b.period)||b.period<'2014-01'||b.period>accountingDay().slice(0,7)))throw h.err(400,'Alege luna raportului, nu în viitor.');
 if(b.kind==='bank'&&b.period!==undefined)throw h.err(400,'Soldurile bancare FGO nu au perioadă istorică în acest endpoint.');
 if(b.mode==='official'&&(!enabled(env,u)||b.confirmProviderAccess!==true))throw h.err(403,'Citirea reală necesită activare și confirmarea dreptului, mandatului și abonamentului furnizorului.');
 const c=await h.checkClient(env,u,b.client_id),session=await h.sha(h.tokenFrom(req)),mode=b.mode,now=new Date(),input={companyCui:'12345678',token:'fgo_api_v2.SYNTHETIC',confirmRead:true,...(b.kind==='trial'?{period:b.period}:{})};
 const ownerArgs=()=>[u.id,session,h.now(),c.id,u.workspace_id,c.cui,mode];
 const currentOwner=async()=>!!await h.first(env,'SELECT 1 AS ok WHERE '+OWNER_GUARD,...ownerArgs());
 if(!await currentOwner())throw h.err(409,'Firma sau sesiunea s-a modificat.');
 let read=fixtureTransport(b.kind,b.period??accountingDay().slice(0,7),now.toISOString()),current=currentOwner;
 if(mode==='official'){
  if(!validCui(c.cui)||!h.encryptionReady(env))throw h.err(409,'Firma sau criptarea cheii nu este disponibilă.');
  const row=await h.first(env,"SELECT encrypted,revision FROM external_connections WHERE workspace_id=? AND client_id=? AND provider='fgo'",u.workspace_id,c.id);if(!row)throw h.err(409,'Configurează cheia exactă a firmei în Ecosistem software.');
  let bundle;try{bundle=await h.crypt(env,'decrypt',row.encrypted);}catch{throw h.err(409,'Cheia FGO nu poate fi decriptată.');}
  if(bundle.workspace!==u.workspace_id||bundle.client!==c.id||bundle.cui!==c.cui||bundle.provider!=='fgo'||typeof bundle.credentials?.token!=='string')throw h.err(409,'Cheia salvată nu corespunde firmei.');
  current=async()=>!!await h.first(env,'SELECT 1 AS ok WHERE '+OWNER_GUARD+" AND EXISTS(SELECT 1 FROM external_connections WHERE workspace_id=? AND client_id=? AND provider='fgo' AND revision=? AND encrypted=?)",...ownerArgs(),u.workspace_id,c.id,row.revision,row.encrypted);
  if(!await current())throw h.err(409,'Firma, sesiunea sau cheia s-a modificat.');await reserveFgoRead(env,h,c.cui,{trial:b.kind==='trial'});
  await h.run(env,'INSERT INTO audit(id,workspace_id,user_id,action,target,detail) VALUES(?,?,?,?,?,?)',h.uuid(),u.workspace_id,u.id,'fgo.report_attempt',c.id,b.kind);
  input.companyCui=c.cui;input.token=bundle.credentials.token;
  read=async(remote,options)=>{if(!await current()||!enabled(env,u))throw Error();return fetch(remote,options);};
 }
 const fn=b.kind==='trial'?previewFgoTrialBalance:previewFgoBankBalanceSummary;let result;
 try{result=await fn(input,{fetcher:read,now});}catch(e){if(!await current())throw h.err(409,'Firma, sesiunea sau cheia s-a modificat.');throw h.err(e.httpStatus===429?429:e.httpStatus===401||e.httpStatus===403?403:502,e.httpStatus!==undefined?e.message:'Raportul FGO nu a putut fi confirmat.');}
 if(!await current()||mode==='official'&&!enabled(env,u))throw h.err(409,'Firma, sesiunea, cheia sau activarea s-a modificat.');
 // No provider output or verification state is stored; only the explicit read
 // attempt is recorded. Invoice connector state is intentionally untouched.
 return h.json({client_id:c.id,mode,source:mode==='sample'?'synthetic-local':'FGO-authorized-read',result:{...result,source:mode==='sample'?'synthetic-local':result.source}});
}
