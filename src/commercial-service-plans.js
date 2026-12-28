import {validDueDate,accountingDay} from './workflow.js';
import {readBoundedJSON} from './request-limits.js';
const base='/api/commercial-service-plans',LIMITS=Object.freeze({contracts:50,reviews:500,worksheets:500,page:50});
const cadenceMonths={monthly:1,quarterly:3,yearly:12};
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x);
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const shape=(x,keys)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>keys.includes(k));
const range=(a,b)=>validDueDate(a)&&validDueDate(b)&&b>=a&&Date.parse(b)-Date.parse(a)<=365*86400000;
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
export function commercialOccurrences(contract,from,to){
 if(!range(from,to))throw Error('Alege o perioadă de maximum 366 de zile.');
 if(!contract||contract.archived_at||!Object.hasOwn(cadenceMonths,contract.cadence)||!validDueDate(contract.next_date))return [];
 if(contract.start_date&&(!validDueDate(contract.start_date)||contract.next_date<contract.start_date)||contract.end_date&&(!validDueDate(contract.end_date)||contract.next_date>contract.end_date))throw Error('Datele contractului nu sunt coerente.');
 // Fixed day from the declared anchor. February clamping never changes subsequent dates.
 const [y,m,d]=contract.next_date.split('-').map(Number),step=cadenceMonths[contract.cadence],out=[],anchor=y*12+m-1;
 const [fy,fm]=from.split('-').map(Number),first=Math.max(0,Math.floor((fy*12+fm-1-anchor)/step)*step);
 for(let offset=first;offset<first+24;offset+=step){
  const index=anchor+offset,year=Math.floor(index/12),month=index%12+1,days=new Date(Date.UTC(year,month,0)).getUTCDate();
  const occurrence=year+'-'+String(month).padStart(2,'0')+'-'+String(Math.min(d,days)).padStart(2,'0');
  if(occurrence>to||contract.end_date&&occurrence>contract.end_date)break;
  if(occurrence>=from&&occurrence>=contract.next_date)out.push(occurrence);
 }
 return out;
}
export function commercialOccurrenceInput(b,contract,today){
 if(!shape(b,['occurrence_date','disposition','reason'])||!validDueDate(b.occurrence_date)||!['reviewed','missed','waived'].includes(b.disposition)||b.disposition==='missed'&&b.occurrence_date>=today||!commercialOccurrences(contract,b.occurrence_date,b.occurrence_date).length)throw Error('Alege o apariție calculabilă din contractul curent. Omisă se declară numai după data planificată.');
 const reason=clean(b.reason,180);if(!reason)throw Error('Completează motivul explicit.');
 return {occurrence_date:b.occurrence_date,disposition:b.disposition,reason};
}
const fixed=(x,dec)=>{if(typeof x!=='string'||!(dec===3?/^\d{1,9}([.,]\d{1,3})?$/:/^\d{1,8}([.,]\d{1,2})?$/).test(x))throw Error(dec===3?'Index nenegativ, maximum 9 cifre și 3 zecimale.':'Tarif nenegativ, maximum 8 cifre și 2 zecimale.');const [a,b='']=x.split(/[.,]/);return Number(a)*10**dec+Number(b.padEnd(dec,'0'))};
export function commercialMeterInput(v,today){
 if(!shape(v,['meter_reference','unit','currency','from_date','to_date','from_reference','to_reference','from_value','to_value','rate','continuous'])||v.continuous!==true||!range(v.from_date,v.to_date)||v.from_date===v.to_date||v.to_date>today||!['RON','EUR','USD','GBP','CHF'].includes(v.currency))throw Error('Declară un interval încheiat de maximum 366 de zile și confirmă că nu a existat resetare, înlocuire sau depășire a contorului.');
 const meter_reference=clean(v.meter_reference,100),unit=clean(v.unit,24),from_reference=clean(v.from_reference,180),to_reference=clean(v.to_reference,180);
 if(!meter_reference||!unit||!from_reference||!to_reference)throw Error('Completează identificatorul contorului, unitatea și ambele referințe de citire.');
 const from_milli=fixed(v.from_value,3),to_milli=fixed(v.to_value,3),rate_minor=fixed(v.rate,2);
 if(to_milli<from_milli)throw Error('Indexul a scăzut; nu presupunem consum negativ sau resetare.');
 const usage_milli=to_milli-from_milli,raw=BigInt(usage_milli)*BigInt(rate_minor),total=(raw+500n)/1000n;
 if(total>BigInt(Number.MAX_SAFE_INTEGER))throw Error('Valoarea estimată depășește limita exactă.');
 return {meter_reference,meter_key:key(meter_reference),unit,currency:v.currency,from_date:v.from_date,to_date:v.to_date,from_reference,to_reference,from_milli,to_milli,rate_minor,usage_milli,total_minor:Number(total)};
}
const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const summary='id,title,counterparty,start_date,end_date,next_date,cadence,revision,archived_at,template_source_id,template_source_revision';
const scopeSQL='workspace_id=? AND client_id=?';
export async function handleCommercialServicePlans(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(![base+'/occurrences',base+'/meters'].includes(p))throw h.err(404,'Registru inexistent.');
 const meter=p.endsWith('/meters'),scope=client=>[u.workspace_id,client],today=accountingDay();
 const tokenHash=await h.sha(h.tokenFrom(req)),sessionArgs=()=>[tokenHash,u.id,h.now(),u.workspace_id];
 const requireOwner=async()=>{if(!await h.first(env,'SELECT 1 AS allowed WHERE '+session,...sessionArgs()))throw h.err(403,'Sesiune de cabinet indisponibilă.');};
 if(m==='GET')await requireOwner();
 if(m==='GET'){
  const client=q.get('client'),after=q.get('after')||'',contract=q.get('contract'),from=q.get('from'),to=q.get('to');
  h.ok(client&&client.length<=80&&[...q.keys()].every(k=>q.getAll(k).length===1&&(meter?['client','after']:['client','contract','from','to']).includes(k)),'Filtru nevalid.');
  await h.checkClient(env,u,client);const s=scope(client);
  if(meter){
   h.ok(!after||uuid(after),'Cursor nevalid.');
   const rows=await h.all(env,'SELECT * FROM commercial_meter_worksheets WHERE '+scopeSQL+' AND id>? AND '+session+' ORDER BY id LIMIT 51',...s,after,...sessionArgs());
   await requireOwner();
   return h.json({rows:rows.slice(0,50),next:rows.length>50?rows[49].id:null,today,limits:LIMITS});
  }
  const contracts=await h.all(env,'SELECT '+summary+' FROM commercial_contracts WHERE '+scopeSQL+' AND '+session+' ORDER BY archived_at IS NOT NULL,title,id LIMIT 51',...s,...sessionArgs());
  await requireOwner();
  if(contracts.length>50)throw h.err(409,'Limita contractelor a fost depășită.');
  h.ok(range(from,to)&&(!contract||uuid(contract)),'Alege contractul și o perioadă de maximum 366 de zile.');
  if(!contract)return h.json({contracts,contract:null,rows:[],today,limits:LIMITS});
  const c=contracts.find(x=>x.id===contract);if(!c)throw h.err(404,'Contract inexistent.');
  const saved=await h.all(env,'SELECT * FROM commercial_occurrence_reviews WHERE '+scopeSQL+' AND contract_id=? AND occurrence_date BETWEEN ? AND ? AND '+session+' ORDER BY occurrence_date LIMIT 501',...s,c.id,from,to,...sessionArgs());
  await requireOwner();
  if(saved.length>500)throw h.err(409,'Peste 500 de observații; restrânge perioada.');
  let projected;try{projected=commercialOccurrences(c,from,to)}catch(e){throw h.err(409,e.message)}
  const dates=[...new Set([...projected,...saved.map(x=>x.occurrence_date)])].sort();
  const rows=dates.map(date=>{const review=saved.find(r=>r.occurrence_date===date)||null,projected_now=projected.includes(date);return {date,projected_now,review,stale:!!review&&(!projected_now||review.contract_revision!==c.revision),temporal:date<today?'past':date===today?'today':'future'}});
  return h.json({contracts,contract:c,rows,today,limits:LIMITS});
 }
 if(m!=='POST')throw h.err(405,'Metodă neacceptată.');
 h.ok(![...q.keys()].length,'Parametri nevalizi.');
 await h.limit(req,env,'commercial-service-plans-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,8192),client=b?.client;
 h.ok(shape(b,meter?['client','id','version','data','confirm']:['client','id','version','contract_id','contract_revision','data','confirm'])&&typeof client==='string'&&client.length<=80&&b.confirm===true,'Confirmă firma și datele manuale.');
 await h.checkClient(env,u,client);const s=scope(client),sa=sessionArgs(),create=b.id===undefined,id=create?h.uuid():b.id,revision=h.uuid();
 h.ok(create?b.version===undefined:uuid(id)&&uuid(b.version),'Identificator sau revizie nevalidă.');
 let data,stmt,table;
 if(!meter){
  table='commercial_occurrence_reviews';
  h.ok(uuid(b.contract_id)&&uuid(b.contract_revision),'Alege revizia contractului.');
  const c=await h.first(env,'SELECT * FROM commercial_contracts WHERE '+scopeSQL+' AND id=?',...s,b.contract_id);
  if(!c)throw h.err(404,'Contract inexistent.');
  if(c.revision!==b.contract_revision||c.archived_at)throw h.err(409,'Contractul s-a modificat sau este arhivat.');
  try{data=commercialOccurrenceInput(b.data,c,today)}catch(e){throw h.err(400,e.message)}
  const guard='EXISTS(SELECT 1 FROM commercial_contracts WHERE '+scopeSQL+' AND id=? AND revision=? AND archived_at IS NULL)',ga=[...s,c.id,c.revision];
  if(create){
   stmt=h.sql(env,`INSERT INTO commercial_occurrence_reviews(id,workspace_id,client_id,contract_id,contract_revision,occurrence_date,disposition,reason,version)
    SELECT ?,?,?,?,?,?,?,?,? WHERE ${session} AND ${guard} AND (SELECT COUNT(*) FROM commercial_occurrence_reviews WHERE ${scopeSQL})<500
    AND NOT EXISTS(SELECT 1 FROM commercial_occurrence_reviews WHERE ${scopeSQL} AND contract_id=? AND occurrence_date=?)`,
    id,...s,c.id,c.revision,data.occurrence_date,data.disposition,data.reason,revision,...sa,...ga,...s,...s,c.id,data.occurrence_date);
  }else{
   if(!await h.first(env,'SELECT id FROM commercial_occurrence_reviews WHERE '+scopeSQL+' AND contract_id=? AND occurrence_date=? AND id=?',...s,c.id,data.occurrence_date,id))throw h.err(404,'Observație inexistentă.');
   stmt=h.sql(env,`UPDATE commercial_occurrence_reviews SET contract_revision=?,disposition=?,reason=?,version=?,updated_at=CURRENT_TIMESTAMP
    WHERE ${scopeSQL} AND contract_id=? AND occurrence_date=? AND id=? AND version=? AND ${session} AND ${guard}`,
    c.revision,data.disposition,data.reason,revision,...s,c.id,data.occurrence_date,id,b.version,...sa,...ga);
  }
 }else{
  table='commercial_meter_worksheets';
  try{data=commercialMeterInput(b.data,today)}catch(e){throw h.err(400,e.message)}
  if(!create){
   const prior=await h.first(env,'SELECT * FROM commercial_meter_worksheets WHERE '+scopeSQL+' AND id=?',...s,id);
   if(!prior)throw h.err(404,'Fișă inexistentă.');
   h.ok(prior.meter_key===data.meter_key&&prior.unit===data.unit&&prior.currency===data.currency,'Identificatorul, unitatea și moneda sunt stabile; declară un contor distinct pentru altă identitate.');
  }
  // All other recorded intervals must remain non-overlapping and nondecreasing.
  // Touching dates require exactly matching readings; intervening gaps remain unknown.
  const guard=`NOT EXISTS(SELECT 1 FROM commercial_meter_worksheets w WHERE w.workspace_id=? AND w.client_id=? AND w.meter_key=? AND w.id<>?
    AND (w.unit<>? OR w.currency<>? OR (w.from_date<? AND w.to_date>?)
     OR (w.to_date<=? AND (w.to_milli>? OR (w.to_date=? AND w.to_milli<>?)))
     OR (w.from_date>=? AND (w.from_milli<? OR (w.from_date=? AND w.from_milli<>?)))))`;
  const ga=[...s,data.meter_key,id,data.unit,data.currency,data.to_date,data.from_date,data.from_date,data.from_milli,data.from_date,data.from_milli,data.to_date,data.to_milli,data.to_date,data.to_milli];
  const values=[data.from_date,data.to_date,data.from_reference,data.to_reference,data.from_milli,data.to_milli,data.rate_minor,data.usage_milli,data.total_minor];
  if(create)stmt=h.sql(env,`INSERT INTO commercial_meter_worksheets(id,workspace_id,client_id,meter_reference,meter_key,unit,currency,from_date,to_date,from_reference,to_reference,from_milli,to_milli,rate_minor,usage_milli,total_minor,version)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${session} AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?) AND (SELECT COUNT(*) FROM commercial_meter_worksheets WHERE ${scopeSQL})<500 AND ${guard}`,
    id,...s,data.meter_reference,data.meter_key,data.unit,data.currency,...values,revision,...sa,...s,...s,...ga);
  else stmt=h.sql(env,`UPDATE commercial_meter_worksheets SET from_date=?,to_date=?,from_reference=?,to_reference=?,from_milli=?,to_milli=?,rate_minor=?,usage_milli=?,total_minor=?,version=?,updated_at=CURRENT_TIMESTAMP
    WHERE ${scopeSQL} AND id=? AND version=? AND ${session} AND ${guard}`,...values,revision,...s,id,b.version,...sa,...ga);
 }
 const action='commercial_service.'+(meter?'meter':'occurrence')+(create?'_created':'_corrected');
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,action,id);
 await env.DB.batch([stmt,audit]);
 await requireOwner();
 const saved=await h.first(env,'SELECT * FROM '+table+' WHERE '+scopeSQL+' AND id=? AND '+session,...s,id,...sessionArgs());
 await requireOwner();
 if(!saved||saved.version!==revision)throw h.err(409,'Revizie, sesiune, sursă, dublură, suprapunere sau continuitate nevalidă; verifică și reîncarcă.');
 return h.json({record:saved},create?201:200);
}
