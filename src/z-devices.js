import {validDueDate,validPeriod,accountingDay} from './workflow.js';
import {zIdentity} from './paperwork.js';
const serialOf=value=>typeof value==='string'?zIdentity({device:value,number:'1'})?.split('|')[1]||'':'';
export function deviceCalendar(device,days,sources,notes,today=accountingDay()){
 const groups=new Map();
 for(const row of sources){
  if(serialOf(row.device)!==device.serial||!row.calendar_date)continue;
  if(!groups.has(row.calendar_date))groups.set(row.calendar_date,[]);
  groups.get(row.calendar_date).push(row);
 }
 return days.map(({date})=>{
  const rows=groups.get(date)||[],note=notes.find(n=>n.device_id===device.id&&n.day===date);
  const inactive=note?.classification==='inactive';
  if(date<device.first_day||device.last_day&&date>device.last_day)return null;
  const state=rows.length?(inactive?'conflict':rows.some(x=>x.flags.length||x.cents===null)?'unclear':'verified'):
   inactive?'inactive':date>today?'future':'review';
  return {date,state,reason:note?.reason||'',reports:rows.length,cents:state==='verified'?rows.reduce((sum,x)=>sum+x.cents,0):null};
 }).filter(Boolean);
}
export async function handleZDevices(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/z-devices')return null;
 h.accountant(u);
 if(!['GET','POST'].includes(req.method))throw h.err(405,'Metodă nepermisă.');
 const b=req.method==='GET'?Object.fromEntries(url.searchParams):await h.body();
 h.ok(typeof b?.client==='string'&&validPeriod(b.period),'Verifică firma și luna.');
 const c=await h.checkClient(env,u,b.client),scope=[u.workspace_id,c.id];
 if(req.method==='GET'){
  const devices=await h.all(env,`SELECT id,serial,driver,first_day,last_day,revision FROM z_devices WHERE workspace_id=? AND client_id=? AND substr(first_day,1,7)<=? AND (last_day IS NULL OR substr(last_day,1,7)>=?) ORDER BY serial,first_day LIMIT 101`,...scope,b.period,b.period);
  if(devices.length>100)throw h.err(409,'Peste 100 de intervale active. Verifică evidența pe firmă.');
  const notes=await h.all(env,`SELECT n.id,n.device_id,n.day,n.reason,n.classification FROM z_device_days n JOIN z_devices z ON z.id=n.device_id
   WHERE z.workspace_id=? AND z.client_id=? AND substr(n.day,1,7)=? AND n.id=(SELECT max(id) FROM z_device_days WHERE device_id=n.device_id AND day=n.day)`,...scope,b.period);
  return h.json({devices,notes});
 }
 const clean=(s,max)=>typeof s==='string'&&s.trim().length>0&&s.length<=max&&!/[\u0000-\u001f]/.test(s);
 h.ok(b.confirm===true,'Confirmă modificarea.');
 if(b.action==='add'){
  const serial=serialOf(b.serial),end=b.end||null;
  h.ok(serial&&clean(b.driver,60)&&validDueDate(b.start)&&(!end||validDueDate(end)&&end>=b.start)&&b.start.slice(0,7)<=b.period&&(!end||end.slice(0,7)>=b.period),'Verifică seria, șoferul și intervalul activ din luna aleasă.');
  const result=await h.run(env,`INSERT INTO z_devices(id,workspace_id,client_id,serial,driver,first_day,last_day,revision,updated_by)
   SELECT ?,?,?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM z_devices WHERE workspace_id=? AND client_id=? AND serial=? AND first_day<=coalesce(?,'9999-12-31') AND (last_day IS NULL OR last_day>=?))`,h.uuid(),...scope,serial,b.driver.trim(),b.start,end,h.uuid(),u.id,...scope,serial,end,b.start);
  if(!result.meta.changes)throw h.err(409,'Aparatul are deja un interval activ pentru aceste zile.');
 }else{
  h.ok(clean(b.id,80)&&clean(b.revision,80)&&validDueDate(b.day)&&b.day.startsWith(b.period)&&b.day<=accountingDay(),'Verifică ziua și aparatul.');
  let result;
  if(b.action==='end'){
   result=await h.run(env,`UPDATE z_devices SET last_day=?,revision=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND client_id=? AND id=? AND revision=? AND first_day<=? AND last_day IS NULL AND NOT EXISTS(SELECT 1 FROM z_device_days WHERE device_id=z_devices.id AND day>?)`,b.day,h.uuid(),u.id,...scope,b.id,b.revision,b.day,b.day);
  }else{
   h.ok(Number.isSafeInteger(b.previous)&&b.previous>=0&&['inactive','review'].includes(b.action)&&clean(b.reason,200),'Explică decizia pentru ziua selectată.');
   result=await h.run(env,`INSERT INTO z_device_days(device_id,day,classification,reason,created_by)
    SELECT id,?,?,?,? FROM z_devices WHERE workspace_id=? AND client_id=? AND id=? AND revision=? AND first_day<=? AND (last_day IS NULL OR last_day>=?)
     AND coalesce((SELECT max(id) FROM z_device_days WHERE device_id=z_devices.id AND day=?),0)=?`,b.day,b.action,b.reason.trim(),u.id,...scope,b.id,b.revision,b.day,b.day,b.day,b.previous);
  }
  if(!result.meta.changes)throw h.err(409,'Verifică perioada și reîncarcă aparatul. O decizie ulterioară poate împiedica închiderea.');
 }
 return h.json({saved:true});
}
