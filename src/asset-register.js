import {decimalBani} from './commercial-drafts.js';
import {validDueDate,accountingDay} from './workflow.js';
import {reminderDates} from './reminders.js';
import {readBoundedJSON} from './request-limits.js';
export const ASSET_KINDS={vehicle:'Vehicul',equipment:'Echipament',property:'Imobil',other:'Alt bun'};
export const DEADLINE_KINDS={itp:'ITP',rca:'RCA',taximeter:'Verificare taximetru / AMEF',taxi_permit:'Autorizație taxi',road:'Rovinietă',service:'Revizie / service',warranty:'Garanție',inspection:'Verificare tehnică',other:'Alt termen'};
const VEHICLE_ONLY=new Set(['itp','rca','taximeter','taxi_permit','road']);
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const fields=(b,allowed)=>b&&typeof b==='object'&&!Array.isArray(b)&&b.confirm===true&&Object.keys(b).every(k=>allowed.includes(k));
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
export function assetInput(b,kind,today=accountingDay()){
 const name=clean(b.name,120);if(!name)throw Error('Introdu denumirea bunului.');
 const opt=(v,n)=>{if(v===''||v==null)return null;const s=clean(v,n);if(!s)throw Error('Datele opționale sunt nevalide.');return s};
 const acquired=b.acquired_date||null;if(acquired&&(!validDueDate(acquired)||acquired>today))throw Error('Data achiziției nu poate fi în viitor.');
 const value=b.declared_value===''||b.declared_value==null?null:decimalBani(b.declared_value);
 const plate=opt(b.plate,32);if(plate&&kind!=='vehicle')throw Error('Număr de înmatriculare doar pentru vehicule.');
 return {name,acquired_date:acquired,declared_value:value,location:opt(b.location,100),plate,reference:opt(b.reference,100)};
}
export function deadlineStatus(d,today,week){return d.status!=='open'?d.status:d.due_date<today?'overdue':d.due_date===today?'today':d.due_date<=week?'week':'upcoming'}
export async function handleAssetRegister(req,env,u,h){
 const url=new URL(req.url),base='/api/work-assets',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;h.accountant(u);
 const dates=reminderDates();
 if(p===base&&m==='GET'){
  const client=url.searchParams.get('client'),asset=url.searchParams.get('asset')||'';h.ok([...url.searchParams.keys()].length===2&&new Set(url.searchParams.keys()).size===2&&url.searchParams.has('asset')&&client,'Alege firma.');await h.checkClient(env,u,client);
  const assets=await h.all(env,`SELECT a.id,a.code,a.name,a.kind,a.acquired_date,a.declared_value,a.location,a.plate,a.reference,a.revision,a.archived_at,
   coalesce(sum(d.status='open'),0) open_count,coalesce(sum(d.status='open' AND d.due_date<?),0) overdue,coalesce(sum(d.status='open' AND d.due_date BETWEEN ? AND ?),0) due_soon
   FROM work_assets a LEFT JOIN asset_deadlines d ON d.asset_id=a.id WHERE a.workspace_id=? AND a.client_id=? GROUP BY a.id ORDER BY a.archived_at IS NOT NULL,a.code_key LIMIT 101`,dates.today,dates.today,dates.week,u.workspace_id,client);
  if(assets.length>100)throw h.err(409,'Prea multe bunuri.');const selected=asset?assets.find(a=>a.id===asset):assets[0];if(asset&&!selected)throw h.err(404,'Bun inexistent.');
  const deadlines=selected?await h.all(env,'SELECT id,kind,title,due_date,status,outcome_date,outcome_note,odometer,revision,created_at FROM asset_deadlines WHERE asset_id=? ORDER BY status!=\'open\',due_date,id LIMIT 101',selected.id):[];
  if(deadlines.length>100)throw h.err(409,'Prea multe termene.');return h.json({assets,selected:selected?.id||'',deadlines:deadlines.map(d=>({...d,planning:deadlineStatus(d,dates.today,dates.week)})),dates});
 }
 if(url.search||m!=='POST'||!['create','edit','archive','deadline','close'].some(x=>p===base+'/'+x))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'work-assets-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096),action=p.slice(base.length+1),id=h.uuid();h.ok(typeof b?.client==='string'&&b.confirm===true,'Confirmă firma și operațiunea.');await h.checkClient(env,u,b.client);
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 const audit=(event,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,target);
 const parse=(kind)=>{try{return assetInput(b,kind,dates.today)}catch(e){throw h.err(400,e.message)}};
 let stmt,event,target=id,verify;
 if(action==='create'){
  const code=clean(b.code,48);h.ok(fields(b,['client','code','name','kind','acquired_date','declared_value','location','plate','reference','confirm'])&&code&&Object.hasOwn(ASSET_KINDS,b.kind),'Introdu codul unic și tipul bunului.');
  const v=parse(b.kind);stmt=h.sql(env,'INSERT INTO work_assets(id,workspace_id,client_id,code,code_key,name,kind,acquired_date,declared_value,location,plate,reference,revision,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE '+session,id,u.workspace_id,b.client,code,key(code),v.name,b.kind,v.acquired_date,v.declared_value,v.location,v.plate,v.reference,id,u.id,...sa);event='asset.created';verify=['SELECT id FROM work_assets WHERE id=?',id];
 }else{
  h.ok(uuid(b.asset)&&uuid(b.revision),'Reîncarcă bunul și confirmă operațiunea.');
  const a=await h.first(env,'SELECT * FROM work_assets WHERE id=? AND workspace_id=? AND client_id=?',b.asset,u.workspace_id,b.client);if(!a)throw h.err(404,'Bun inexistent.');if(a.archived_at||a.revision!==b.revision)throw h.err(409,'Bunul a fost modificat sau arhivat.');
  const guard='id=? AND workspace_id=? AND client_id=? AND revision=? AND archived_at IS NULL AND '+session,args=[a.id,u.workspace_id,b.client,b.revision,...sa];
  if(action==='edit'){
   h.ok(fields(b,['client','asset','revision','name','acquired_date','declared_value','location','plate','reference','confirm']),'Confirmă modificarea.');
   const v=parse(a.kind);stmt=h.sql(env,'UPDATE work_assets SET name=?,acquired_date=?,declared_value=?,location=?,plate=?,reference=?,revision=? WHERE '+guard,v.name,v.acquired_date,v.declared_value,v.location,v.plate,v.reference,id,...args);target=a.id;event='asset.updated';verify=['SELECT id FROM work_assets WHERE id=? AND revision=?',a.id,id];
  }else if(action==='archive'){
   h.ok(fields(b,['client','asset','revision','confirm']),'Confirmă arhivarea.');
   stmt=h.sql(env,'UPDATE work_assets SET archived_at=CURRENT_TIMESTAMP,revision=? WHERE '+guard,id,...args);target=a.id;event='asset.archived';verify=['SELECT id FROM work_assets WHERE id=? AND revision=?',a.id,id];
  }else if(action==='deadline'){
   const title=clean(b.title,120);h.ok(fields(b,['client','asset','revision','kind','title','due_date','confirm'])&&Object.hasOwn(DEADLINE_KINDS,b.kind)&&(!VEHICLE_ONLY.has(b.kind)||a.kind==='vehicle')&&title&&validDueDate(b.due_date),'Alege tipul, denumirea și data confirmată.');
   stmt=h.sql(env,'INSERT INTO asset_deadlines(id,asset_id,kind,title,title_key,due_date,revision) SELECT ?,id,?,?,?,?,? FROM work_assets WHERE '+guard,id,b.kind,title,key(title),b.due_date,id,...args);event='asset.deadline_created';verify=['SELECT id FROM asset_deadlines WHERE id=?',id];
  }else{
   const note=clean(b.outcome_note,180),odo=b.odometer===''||b.odometer==null?null:Number(b.odometer);
   h.ok(fields(b,['client','asset','revision','deadline','status','outcome_date','outcome_note','odometer','confirm'])&&uuid(b.deadline)&&['done','cancelled'].includes(b.status)&&validDueDate(b.outcome_date)&&b.outcome_date<=dates.today&&note&&(odo===null||(a.kind==='vehicle'&&b.status==='done'&&typeof b.odometer==='string'&&/^\d{1,7}$/.test(b.odometer)&&Number.isSafeInteger(odo))),'Confirmă rezultatul, data și motivul; kilometraj opțional doar pentru o acțiune finalizată la vehicul.');
   stmt=h.sql(env,'UPDATE asset_deadlines SET status=?,outcome_date=?,outcome_note=?,odometer=?,revision=? WHERE id=? AND asset_id=? AND status=\'open\' AND EXISTS(SELECT 1 FROM work_assets WHERE '+guard+')',b.status,b.outcome_date,note,odo,id,b.deadline,a.id,...args);target=b.deadline;event='asset.deadline_closed';verify=['SELECT id FROM asset_deadlines WHERE id=? AND revision=?',target,id];
  }
 }
 try{await env.DB.batch([stmt,audit(event,target)]);}catch(e){if(/asset_guard|UNIQUE constraint failed: (work_assets|asset_deadlines)/.test(e.message))throw h.err(409,'Cod sau termen duplicat, limită atinsă ori termene încă deschise. Reîncarcă lista.');throw e}
 if(!await h.first(env,...verify))throw h.err(409,'Sesiunea sau bunul s-a modificat. Reîncarcă lista.');return h.json({id:target},201);
}
