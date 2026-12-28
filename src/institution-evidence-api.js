import {readBnrHistory} from './bnr-history.js';
import {verifyViesVat} from './vies-read.js';
import {evidenceInput,readPublicEvidence,readSagaTrial,isSagaKind,sampleEvidence,SAGA_READBACK_ENV} from './institution-evidence.js';
import {readBoundedJSON} from './request-limits.js';
import {accountingDay} from './workflow.js';
import {isPilot} from './plans.js';
export const viesReadEnabled=(env,u)=>!isPilot(u)&&env.VIES_READ_ENABLED==='true'&&typeof env.TOKEN_ENCRYPTION_KEY==='string'&&env.TOKEN_ENCRYPTION_KEY.length>=32;
export const sagaReadbackEnabled=(env,u)=>!isPilot(u)&&env[SAGA_READBACK_ENV]==='true';
export async function handleInstitutionEvidence(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/institution-evidence'||req.method!=='POST')return null;
 h.accountant(u);const b=await readBoundedJSON(req,h.err,4096),input=evidenceInput(b,accountingDay()),client=await h.checkClient(env,u,input.client_id);
 const session=await h.sha(h.tokenFrom(req));
 const current=async()=>{const row=await h.first(env,"SELECT c.cui,w.access_mode FROM clients c JOIN workspaces w ON w.id=c.workspace_id JOIN users a ON a.workspace_id=w.id AND a.id=? AND a.role='accountant' JOIN sessions s ON s.user_id=a.id AND s.hash=? AND s.expires>? LEFT JOIN team_members tm ON tm.user_id=a.id WHERE c.id=? AND c.workspace_id=? AND tm.user_id IS NULL",u.id,session,h.now(),client.id,u.workspace_id);if(!row||row.cui!==client.cui||input.mode==='official'&&row.access_mode==='pilot')throw h.err(409,'Firma sau sesiunea s-a modificat. Actualizează înainte de a consulta din nou.');};
 const context={kind:input.kind,mode:input.mode,client_id:client.id,...(input.mode==='official'&&input.kind!=='bnr'?{cui:client.cui}:{}),...Object.fromEntries(['date','year','month','type','account','side','article','warehouse','catalog'].filter(k=>input[k]!==undefined).map(k=>[k,input[k]])),observed_at:new Date().toISOString()};
 // Examples are fully local and never submit even the selected firm's CUI to any provider.
 if(input.mode==='sample'){await h.limit(req,env,'institution-sample');return h.json({...context,...await sampleEvidence(input)});}
 if(isPilot(u))throw h.err(403,'Pilotul nu transmite CUI-uri și nu citește date reale. Folosește exemplul fictiv.');
 await h.limit(req,env,'institution-evidence');
 if(input.kind==='bnr'){
  // Historical files are public, with no client identifiers in the request. A shared
  // source throttle is stricter than the account's request limits, no automatic retries.
  const gate=await h.first(env,'INSERT INTO login_attempts(key,count,window) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1,window=excluded.window WHERE login_attempts.window<=excluded.window-5000 RETURNING count','bnr-history-global',Date.now());if(!gate)throw h.err(429,'Așteaptă câteva secunde înainte de o nouă consultare BNR.');
  await current();const evidence=await readBnrHistory(input.date,accountingDay());await current();return h.json({...context,...evidence});
 }
 if(input.kind==='vies'){
  if(!viesReadEnabled(env,u))throw h.err(403,'Consultarea VIES reală este dezactivată până la revizuirea condițiilor și validare.');
  if(!/^[1-9]\d{1,9}$/.test(client.cui))throw h.err(400,'CUI-ul firmei nu este acceptat pentru verificarea TVA România.');await current();
  // One request per CUI per UTC day across cabinets, no cached provider result,
  // no retries or bulk. Protect the key with existing private encryption material.
  const globalGate=await h.first(env,'INSERT INTO login_attempts(key,count,window) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1,window=excluded.window WHERE login_attempts.window<=excluded.window-5000 RETURNING count','vies-global',Date.now());if(!globalGate)throw h.err(429,'Așteaptă câteva secunde înainte de o consultare VIES.');
  const key=await h.sha('vies-ro-territory|'+client.cui+'|'+env.TOKEN_ENCRYPTION_KEY),day=Math.floor(Date.now()/86400000);
  const gate=await h.first(env,'INSERT INTO login_attempts(key,count,window) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1,window=excluded.window WHERE login_attempts.window<excluded.window RETURNING count',key,day);
  if(!gate)throw h.err(429,'A existat deja o încercare VIES pentru acest CUI astăzi. Consultă portalul oficial; nu reluăm automat.');
  const result=await verifyViesVat({countryCode:'RO',vatNumber:client.cui,confirmLegitimateUse:input.confirmLegitimateUse},{fetcher:(u,o)=>fetch(u,o)});await current();
  if(!['valid','invalid'].includes(result.status))throw h.err(502,'VIES nu a confirmat validitatea TVA. Indisponibilitatea sau eroarea nu înseamnă invaliditate.');
  return h.json({...context,state:'reported',rows:[{label:'Răspuns VIES',value:result.status==='valid'?'valid':'invalid'},{label:'Dată solicitată de sursă',value:result.requestDate}]});
 }
 if(!isSagaKind(input.kind)){
  // Coordinate the stricter one-request-per-second rule with all existing ANAF public registry calls.
  const gate=await h.first(env,'INSERT INTO login_attempts(key,count,window) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1,window=excluded.window WHERE login_attempts.window<=excluded.window-1000 RETURNING count','anaf-registry-global',Date.now());if(!gate)throw h.err(429,'Așteaptă o secundă înainte de o nouă consultare publică ANAF.');
  await current();const evidence=await readPublicEvidence(input,client.cui);await current();return h.json({...context,...evidence});
 }
 if(!sagaReadbackEnabled(env,u))throw h.err(403,'Citirea reală SAGA este dezactivată până la validarea autorizată. Încearcă exemplul fictiv.');
 await current();const initial=await h.first(env,'SELECT state,encrypted FROM saga_connections WHERE workspace_id=?',u.workspace_id);if(!initial||initial.state!=='ready')throw h.err(409,'Configurează sau reautorizează cheia SAGA WEB.');
 if(['saga_trial','saga_stock_report'].includes(input.kind)){
  if(typeof env.TOKEN_ENCRYPTION_KEY!=='string'||env.TOKEN_ENCRYPTION_KEY.length<32)throw h.err(503,'Cheia securizată nu este configurată.');
  const key=await h.sha('saga-heavy|'+client.cui+'|'+env.TOKEN_ENCRYPTION_KEY),gate=await h.first(env,'INSERT INTO login_attempts(key,count,window) VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET count=1,window=excluded.window WHERE login_attempts.window<=excluded.window-600000 RETURNING count',key,Date.now());if(!gate)throw h.err(429,'Așteaptă 10 minute între consultările de balanță și situație stocuri pentru această firmă.');
 }
 const locked=await h.first(env,"UPDATE saga_connections SET state='sending' WHERE workspace_id=? AND state='ready' AND encrypted=? RETURNING workspace_id",u.workspace_id,initial.encrypted);if(!locked)throw h.err(409,'O altă operațiune SAGA este în curs.');
 let result;try{const credential=await h.crypt(env,'decrypt',initial.encrypted);result=await readSagaTrial(input,{key:credential.key,company:client.cui});}catch{result={result:null,httpStatus:null,token:null,reauthorize:true};}
 let encrypted=initial.encrypted;try{if(result.token)encrypted=await h.crypt(env,'encrypt',{key:result.token});}catch{result.reauthorize=true;result.result=null;}
 const saved=await h.first(env,"UPDATE saga_connections SET state=?,encrypted=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND state='sending' AND encrypted=? RETURNING workspace_id",result.reauthorize?'reauthorize':'ready',encrypted,u.workspace_id,initial.encrypted);
 if(!saved)throw h.err(409,'Conexiunea s-a modificat. Repetă verificarea după reautorizare.');
 if(result.reauthorize||!result.result){if(result.httpStatus===429)throw h.err(429,'SAGA limitează apelurile; reîncearcă manual mai târziu.');throw h.err(502,'SAGA nu a returnat un răspuns acceptat sau necesită reautorizare. Verifică sursa.');}
 await current();return h.json({...context,...result.result});
}
