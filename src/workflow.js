export const validPeriod = value => typeof value === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(value);
export const validDueDate = value => typeof value === 'string' && /^20\d{2}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value+'T00:00:00Z')) && new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
export const accountingDay = (date=new Date()) => {
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Bucharest',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
 const part=type=>parts.find(p=>p.type===type).value;
 return part('year')+'-'+part('month')+'-'+part('day');
};
export const workflowTemplate = [
 ['collect','Verifică documentele primite și eventualele lipsuri'],
 ['efactura','Verifică e-Factura / SPV, dacă se aplică'],
 ['reconcile','Reconciliază casa și banca, dacă se aplică'],
 ['saga','Verifică înregistrările și importul în SAGA'],
 ['tax','Verifică declarațiile și obligațiile fiscale aplicabile'],
 ['archive','Arhivează dosarul perioadei']
];
export const taskStates={open:'De făcut',submitted:'Documente primite',done:'Finalizat',cancelled:'Nu se aplică'};
export function summarizeTasks(tasks,today=accountingDay()){
 const active=tasks.filter(t=>t.status!=='cancelled'),done=active.filter(t=>t.status==='done').length;
 return {total:active.length,done,progress:active.length?Math.round(done/active.length*100):0,
 waiting:active.filter(t=>t.kind&&t.status==='open').length,
 submitted:active.filter(t=>t.status==='submitted').length,
 overdue:active.filter(t=>t.status!=='done'&&t.due_date&&t.due_date<today).length,
 open:active.filter(t=>t.status!=='done').length};
}
