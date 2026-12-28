import {readBoundedJSON} from './request-limits.js';
import {validDueDate} from './workflow.js';

export const PAYROLL_INPUT_LIMITS=Object.freeze({employees:500,months_per_employee:240,page:50});
const root='/api/payroll-inputs';
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const shape=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const ver=v=>Number.isSafeInteger(v)&&v>=1&&v<2147483647;
const minute=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
export function payrollMonthBounds(month){
 if(typeof month!=='string'||!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||!validDueDate(month+'-01'))throw Error('Lună calendaristică nevalidă.');
 const [year,m]=month.split('-').map(Number);
 const days=new Date(Date.UTC(year,m,0)).getUTCDate();
 return {start:month+'-01',end:month+'-'+String(days).padStart(2,'0'),days};
}
export function payrollEmployeeInput(b){
 if(!shape(b,['contract_start','contract_end','daily_minutes'])||!validDueDate(b.contract_start)||!(b.contract_end===null||validDueDate(b.contract_end)&&b.contract_end>=b.contract_start)||!minute(b.daily_minutes,1,1440))throw Error('Declară data de început, data de sfârșit (sau fără termen) și minutele zilnice întregi, între 1 și 1.440.');
 return {contract_start:b.contract_start,contract_end:b.contract_end,daily_minutes:b.daily_minutes};
}
export function payrollTimeInput(b,employee){
 if(!shape(b,['month','worked_minutes','absence_minutes']))throw Error('Date de pontaj nevalide.');
 const {start,end,days}=payrollMonthBounds(b.month);
 if(!employee||employee.contract_start>end||employee.contract_end&&employee.contract_end<start)throw Error('Luna trebuie să intersecteze intervalul contractual declarat.');
 const from=employee.contract_start>start?employee.contract_start:start,to=employee.contract_end&&employee.contract_end<end?employee.contract_end:end;
 const max=(Math.floor((Date.parse(to)-Date.parse(from))/86400000)+1)*1440;
 if(!minute(b.worked_minutes,0,days*1440)||!minute(b.absence_minutes,0,days*1440)||b.worked_minutes+b.absence_minutes>max)throw Error('Declară minute întregi nenegative. Totalul nu poate depăși durata calendaristică din intervalul declarat.');
 return {month:b.month,worked_minutes:b.worked_minutes,absence_minutes:b.absence_minutes};
}
const ownerSession="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
async function auditedMutation(env,u,h,event,target,statement,...params){
 const result=await env.DB.batch([
  h.sql(env,statement,...params),
  h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,target)
 ]);
 return result[0]?.results?.[0]??null;
}
const employeeCols='e.id,e.employee_ref,e.contract_start,e.contract_end,e.daily_minutes,e.version,e.created_at,e.updated_at';
export async function handlePayrollInputs(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==root&&!p.startsWith(root+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(!['employees','monthly-time'].some(x=>p===root+'/'+x))throw h.err(404,'Registru inexistent.');
 const monthly=p.endsWith('/monthly-time'),scope=client=>[u.workspace_id,client];
 const tokenHash=await h.sha(h.tokenFrom(req)),sessionArgs=()=>[tokenHash,u.id,h.now(),u.workspace_id];
 const requireOwner=async()=>{if(!await h.first(env,'SELECT 1 AS allowed WHERE '+ownerSession,...sessionArgs()))throw h.err(403,'Sesiune de cabinet indisponibilă.');};
 if(m==='GET')await requireOwner();
 if(m==='GET'){
  const keys=[...q.keys()],allowed=monthly?['client','month','after']:['client','after'];
  const client=q.get('client'),after=q.get('after')||'',month=q.get('month');
  h.ok(keys.every(k=>allowed.includes(k)&&q.getAll(k).length===1)&&client&&client.length<=80&&(!after||uuid(after)),'Filtru nevalid.');
  await h.checkClient(env,u,client);
  let rows;
  if(monthly){
   let bounds;try{bounds=payrollMonthBounds(month)}catch(e){throw h.err(400,e.message)}
   // Include existing rows, plus declared employees intersecting the selected month.
   rows=await h.all(env,`SELECT ${employeeCols},t.id AS time_id,t.version AS time_version,t.employee_version,t.worked_minutes,t.absence_minutes
    FROM payroll_employees e LEFT JOIN payroll_monthly_time t ON t.workspace_id=e.workspace_id AND t.client_id=e.client_id AND t.employee_id=e.id AND t.month=?
    WHERE e.workspace_id=? AND e.client_id=? AND e.id>? AND (t.id IS NOT NULL OR (e.contract_start<=? AND (e.contract_end IS NULL OR e.contract_end>=?))) AND ${ownerSession} ORDER BY e.id LIMIT 51`,month,...scope(client),after,bounds.end,bounds.start,...sessionArgs());
  }else rows=await h.all(env,`SELECT ${employeeCols} FROM payroll_employees e WHERE e.workspace_id=? AND e.client_id=? AND e.id>? AND ${ownerSession} ORDER BY e.id LIMIT 51`,...scope(client),after,...sessionArgs());
  await requireOwner();
  return h.json({rows:rows.slice(0,50),next:rows.length>50?rows[49].id:null,limits:PAYROLL_INPUT_LIMITS});
 }
 if(m!=='POST')throw h.err(405,'Metodă neacceptată.');
 h.ok(![...q.keys()].length,'Parametri nevalizi.');
 await h.limit(req,env,'payroll-inputs-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096),client=b?.client;
 h.ok(shape(b,monthly?['client','employee_id','employee_version','id','version','data','confirm']:['client','id','version','data','confirm'])&&typeof client==='string'&&client.length<=80&&b.confirm===true,'Confirmă firma și datele declarate.');
 await h.checkClient(env,u,client);
 const s=scope(client),sa=sessionArgs();
 const creating=b.id===undefined;
 h.ok(creating?b.version===undefined:uuid(b.id)&&ver(b.version),'Identificator sau revizie nevalidă.');
 const id=creating?h.uuid():b.id;
 let data,result;
 if(!monthly){
  try{data=payrollEmployeeInput(b.data)}catch(e){throw h.err(400,e.message)}
  if(creating){
   // The reference is generated locally; no user-supplied name or identity field.
   result=await auditedMutation(env,u,h,'payroll.employee_created',id,`INSERT INTO payroll_employees(id,workspace_id,client_id,employee_ref,contract_start,contract_end,daily_minutes)
    SELECT ?,?,?,?,?,?,? WHERE ${ownerSession}
    AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?)
    AND (SELECT COUNT(*) FROM payroll_employees WHERE workspace_id=? AND client_id=?)<500 RETURNING id,version`,id,...s,'EMP-'+id.replace(/-/g,'').slice(0,16).toUpperCase(),data.contract_start,data.contract_end,data.daily_minutes,...sa,...s,...s);
  }else{
   if(!await h.first(env,'SELECT id FROM payroll_employees WHERE workspace_id=? AND client_id=? AND id=?',...s,id))throw h.err(404,'Referință inexistentă.');
   // Keep every prior time row within the contractual calendar; changing terms makes
   // prior declared time stale via employee_version, never silently recalculated.
   result=await auditedMutation(env,u,h,'payroll.employee_updated',id,`UPDATE payroll_employees SET contract_start=?,contract_end=?,daily_minutes=?,version=version+1,updated_at=CURRENT_TIMESTAMP
    WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND ${ownerSession}
    AND NOT EXISTS(SELECT 1 FROM payroll_monthly_time t WHERE t.workspace_id=? AND t.client_id=? AND t.employee_id=?
      AND (t.month<substr(?,1,7) OR (? IS NOT NULL AND t.month>substr(?,1,7)))) RETURNING id,version`,
    data.contract_start,data.contract_end,data.daily_minutes,...s,id,b.version,...sa,...s,id,data.contract_start,data.contract_end,data.contract_end);
  }
 }else{
  h.ok(uuid(b.employee_id)&&ver(b.employee_version),'Alege referința de salariat și revizia.');
  const employee=await h.first(env,'SELECT * FROM payroll_employees WHERE workspace_id=? AND client_id=? AND id=?',...s,b.employee_id);
  if(!employee)throw h.err(404,'Referință inexistentă.');
  if(employee.version!==b.employee_version)throw h.err(409,'Fișa salariatului s-a modificat. Reîncarcă înainte de confirmare.');
  try{data=payrollTimeInput(b.data,employee)}catch(e){throw h.err(400,e.message)}
  const guard='EXISTS(SELECT 1 FROM payroll_employees WHERE workspace_id=? AND client_id=? AND id=? AND version=?)',ga=[...s,employee.id,employee.version];
  if(creating){
   result=await auditedMutation(env,u,h,'payroll.time_created',id,`INSERT INTO payroll_monthly_time(id,workspace_id,client_id,employee_id,employee_version,month,worked_minutes,absence_minutes)
    SELECT ?,?,?,?,?,?,?,? WHERE ${ownerSession} AND ${guard}
    AND (SELECT COUNT(*) FROM payroll_monthly_time WHERE workspace_id=? AND client_id=? AND employee_id=?)<240
    AND NOT EXISTS(SELECT 1 FROM payroll_monthly_time WHERE workspace_id=? AND client_id=? AND employee_id=? AND month=?) RETURNING id,version`,
    id,...s,employee.id,employee.version,data.month,data.worked_minutes,data.absence_minutes,...sa,...ga,...s,employee.id,...s,employee.id,data.month);
  }else{
   if(!await h.first(env,'SELECT id FROM payroll_monthly_time WHERE workspace_id=? AND client_id=? AND employee_id=? AND month=? AND id=?',...s,employee.id,data.month,id))throw h.err(404,'Pontaj inexistent.');
   result=await auditedMutation(env,u,h,'payroll.time_updated',id,`UPDATE payroll_monthly_time SET worked_minutes=?,absence_minutes=?,employee_version=?,version=version+1,updated_at=CURRENT_TIMESTAMP
    WHERE workspace_id=? AND client_id=? AND employee_id=? AND month=? AND id=? AND version=? AND ${ownerSession} AND ${guard} RETURNING id,version`,
    data.worked_minutes,data.absence_minutes,employee.version,...s,employee.id,data.month,id,b.version,...sa,...ga);
  }
 }
 if(!result)throw h.err(409,'Revizie modificată, înregistrare existentă, limită atinsă sau perioadă incompatibilă. Reîncarcă datele.');
 return h.json(result,creating?201:200);
}
