import {readBoundedJSON} from './request-limits.js';
import {createNativeLedger,appendNativeLedger,projectNativeLedger,NativeLedgerError,NATIVE_LEDGER_LIMITS} from './native-ledger-model.js';
const BASE='/api/native-ledger';
const UUID=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$(?![\s\S])/.test(x);
const MONTH=x=>typeof x==='string'&&/^(?:[1-9]\d{3})-(?:0[1-9]|1[0-2])$(?![\s\S])/.test(x);
const exact=(x,fields)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===fields.length&&fields.every(k=>Object.hasOwn(x,k));
const byteLength=x=>new TextEncoder().encode(x).length;
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const auth=async(req,u,h)=>[await h.sha(h.tokenFrom(req)),u.id,u.workspace_id];
const scope='EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?)';
const chartSet=`(SELECT json_group_array(json_object('id',a.id,'revision',a.revision,'code',a.code,'name',a.name)) FROM
 (SELECT id,revision,code,name FROM work_accounts WHERE workspace_id=? AND client_id=? AND archived_at IS NULL ORDER BY id LIMIT 201) a)`;
const eventSet=`(SELECT json_group_array(json_object('seq',e.seq,'event_id',e.event_id,'event_json',e.event_json,'previous_revision',e.previous_revision,'revision',e.revision))
 FROM (SELECT seq,event_id,event_json,previous_revision,revision FROM native_ledger_events WHERE ledger_id=l.id ORDER BY seq LIMIT 501) e)`;
const latestRevision='coalesce((SELECT revision FROM native_ledger_events WHERE ledger_id=l.id ORDER BY seq DESC LIMIT 1),l.initial_revision)';
const messages={
 config:'Confirmă planul și deschiderea fictivă.',accounts:'Sunt necesare solduri pentru toate conturile active.',account:'Cont nevalid.',duplicate_account:'Cont duplicat.',opening:'Sold inițial sau revizie nevalidă.',duplicate_opening:'Sold duplicat.',unbalanced_opening:'Soldul inițial nu este echilibrat.',lines:'Completează 2–20 poziții.',line:'Linie, sumă în bani sau revizie nevalidă.',unbalanced_post:'Debitul și creditul trebuie să fie egale pe conturi distincte.',event_id:'Identificator repetat sau nevalid.',chronology:'Data nu aparține lunii active sau precedă o notă existentă.',close:'Confirmă închiderea interioară a lunii active.',posting:'Completează descrierea și referința fictivă.',duplicate_source:'Referință de înregistrare deja utilizată.',reversal:'Corecție nevalidă.',reversal_target:'Nota originală nu este disponibilă pentru inversare.',event_type:'Tip de eveniment nevalid.',report_period:'Luna nu este disponibilă.',event_limit:'Limita istoricului pilot a fost atinsă.',state_limit:'Limita în octeți a pilotului a fost atinsă.',period_exhausted:'Limita perioadelor a fost atinsă.'
};
const modelError=(e,h)=>{if(!(e instanceof NativeLedgerError))throw e;throw h.err(['duplicate_source','event_id','event_limit','state_limit','reversal_target','chronology','close'].includes(e.code)?409:400,messages[e.code]||'Datele pilot nu sunt valide.')};
async function live(req,env,u,h){
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(!await h.first(env,'SELECT 1 AS ok WHERE '+owner,...await auth(req,u,h)))throw h.err(403,'Doar proprietarul cabinetului are acces.');
}
async function chart(env,h,s){
 const r=await h.first(env,'SELECT '+chartSet+' AS raw',...s);
 if(typeof r?.raw!=='string'||byteLength(r.raw)>120000)throw h.err(409,'Planul nu poate fi citit.');
 let accounts;try{accounts=JSON.parse(r.raw)}catch{throw h.err(409,'Plan nevalid.')}
 if(!Array.isArray(accounts)||accounts.length>NATIVE_LEDGER_LIMITS.accounts)throw h.err(409,'Planul depășește limita pilot.');
 return {raw:r.raw,accounts};
}
async function readLedger(env,h,s){
 const r=await h.first(env,`SELECT l.id,l.client_id,l.config,l.initial_revision,${eventSet} AS event_rows FROM native_ledgers l WHERE l.workspace_id=? AND l.client_id=?`,...s);
 if(!r)return null;
 try{
  if(byteLength(r.config)>600000||byteLength(r.event_rows)>1200000)throw Error();
  const config=JSON.parse(r.config),rows=JSON.parse(r.event_rows);
  if(!Array.isArray(rows)||rows.length>500||config.ledger_id!==r.id||config.firm_id!==s[1]||!UUID(r.initial_revision))throw Error();
  let prev=r.initial_revision;const events=[];
  for(const [i,row] of rows.entries()){
   const e=JSON.parse(row.event_json);
   if(row.seq!==i+1||row.previous_revision!==prev||!UUID(row.revision)||row.event_id!==e.id)throw Error();prev=row.revision;events.push(e);
  }
  const state={version:1,config,events};let month=config.start_month;
  for(const e of events)if(e.type==='close'){
   const [y,m]=e.month.split('-').map(Number);month=m===12?(y===9999?e.month:String(y+1)+'-01'):e.month.slice(0,5)+String(m+1).padStart(2,'0');
  }
  // Replay all events even when the caller requests an earlier month.
  const projection=projectNativeLedger(state,month);
  return {id:r.id,revision:prev,state,projection};
 }catch{throw h.err(409,'Integritatea istoricului pilot nu a putut fi verificată.')}
}
const audit=(env,h,u,action,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,target);
async function result(req,env,u,h,s,month=null,status=200){
 const current=await readLedger(env,h,s);const accounts=current?current.state.config.accounts:(await chart(env,h,s)).accounts;
 let projection=current?.projection||null;
 if(current&&month)try{projection=projectNativeLedger(current.state,month)}catch(e){modelError(e,h);}
 await live(req,env,u,h);await h.checkClient(env,u,s[1]);
 return h.json({ledger:current?{id:current.id,revision:current.revision,config:current.state.config,event_count:current.state.events.length}:null,
  accounts,projection,limits:NATIVE_LEDGER_LIMITS,pilot:true,statutory:false},status);
}
export async function handleNativeLedger(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method;if(p!==BASE&&p!==BASE+'/append')return null;
 await live(req,env,u,h);
 if(m==='GET'&&p===BASE){
  const q=url.searchParams,client=q.get('client'),month=q.get('month');
  h.ok([...q.keys()].every(k=>['client','month'].includes(k)&&q.getAll(k).length===1)&&UUID(client)&&(month===null||MONTH(month)),'Alege firma și luna.');
  await h.checkClient(env,u,client);return result(req,env,u,h,[u.workspace_id,client],month);
 }
 if(m!=='POST'||url.search)throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'native-ledger-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,48_000),creating=p===BASE;
 h.ok(exact(b,creating?['client','start_month','opening','pilot_confirmed']:['client','revision','event','pilot_confirmed'])&&UUID(b.client)&&b.pilot_confirmed===true,'Confirmă folosirea exclusivă a datelor fictive în pilot.');
 await h.checkClient(env,u,b.client);const s=[u.workspace_id,b.client],a=await auth(req,u,h),revision=h.uuid();
 if(creating){
  h.ok(MONTH(b.start_month),'Alege luna de deschidere.');
  const c=await chart(env,h,s),id=h.uuid();let state;
  try{state=createNativeLedger({ledger_id:id,firm_id:b.client,chart_revision:h.uuid(),start_month:b.start_month,accounts:c.accounts,opening:b.opening,opening_confirmed:true})}catch(e){modelError(e,h);}
  try{await env.DB.batch([h.sql(env,`INSERT INTO native_ledgers(id,workspace_id,client_id,config,initial_revision,created_by)
   SELECT ?,?,?,?,?,? WHERE ${owner} AND ${scope} AND ${chartSet}=? AND NOT EXISTS(SELECT 1 FROM native_ledgers WHERE workspace_id=? AND client_id=?)`,
   id,...s,JSON.stringify(state.config),revision,u.id,...a,...s,...s,c.raw,...s),audit(env,h,u,'native_ledger.created',id)])}
  catch(e){if(/native_ledger_guard|UNIQUE constraint/.test(String(e.message)))throw h.err(409,'Planul sau dosarul s-a modificat.');throw e;}
  if(!await h.first(env,'SELECT id FROM native_ledgers WHERE id=? AND workspace_id=? AND client_id=?',id,...s))throw h.err(409,'Dosarul există deja sau planul/sesiunea s-a modificat.');
  return result(req,env,u,h,s,null,201);
 }
 h.ok(UUID(b.revision),'Reîncarcă revizia pilot.');
 const before=await readLedger(env,h,s);
 if(!before||before.revision!==b.revision)throw h.err(409,'Revizia pilot s-a modificat.');
 let next;try{next=appendNativeLedger(before.state,b.event)}catch(e){modelError(e,h);}
 const event=next.events.at(-1),serialized=JSON.stringify(event),seq=next.events.length;
 h.ok(byteLength(serialized)<=16384,'Eveniment prea mare.');
 try{await env.DB.batch([h.sql(env,`INSERT INTO native_ledger_events(ledger_id,seq,event_id,event_json,previous_revision,revision,actor)
 SELECT l.id,?,?,?,?,?,? FROM native_ledgers l WHERE l.id=? AND l.workspace_id=? AND l.client_id=? AND ${latestRevision}=? AND ${owner} AND ${scope}`,
 seq,event.id,serialized,b.revision,revision,u.id,before.id,...s,b.revision,...a,...s),audit(env,h,u,'native_ledger.'+event.type,before.id)])}
 catch(e){if(/native_ledger_guard|UNIQUE constraint/.test(String(e.message)))throw h.err(409,'Revizia pilot s-a modificat.');throw e;}
 if(!await h.first(env,'SELECT e.revision FROM native_ledger_events e JOIN native_ledgers l ON l.id=e.ledger_id WHERE l.workspace_id=? AND l.client_id=? AND e.revision=?',...s,revision))throw h.err(409,'Sesiunea sau revizia s-a modificat.');
 return result(req,env,u,h,s,null,201);
}
