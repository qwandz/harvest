import {summarizeTasks,accountingDay} from './workflow.js';
export const portfolioLabels={
 overdue:'Termene depășite',correction:'Corecturi necesare',review:'Documente de verificat',waiting:'Așteaptă clientul',unconfirmed:'Dosar neconfirmat',work:'Sarcini interne deschise',unplanned:'Listă neîncepută',ready:'Verificări interne finalizate'
};
export function portfolioRows(clients,packets,tasks,today=accountingDay()){
 const byPacket=new Map(packets.map(p=>[p.client_id,p])),byTask=new Map();
 for(const t of tasks){if(!byTask.has(t.client_id))byTask.set(t.client_id,[]);byTask.get(t.client_id).push(t)}
 const rows=clients.map(c=>{
  const p=byPacket.get(c.id),s=summarizeTasks(byTask.get(c.id)||[],today);
  const status=s.overdue?'overdue':p?.rejected?'correction':p?.review?'review':s.waiting?'waiting':p?.status!=='submitted'?'unconfirmed':s.open?'work':!s.total?'unplanned':'ready';
  return {id:c.id,name:c.name,cui:c.cui,status,confirmed:p?.status==='submitted',review:p?.review??0,rejected:p?.rejected??0,z:p?.z??0,invoice:p?.invoice??0,...s,docs:p?.total??0};
 });
 const order=Object.keys(portfolioLabels);
 return rows.sort((a,b)=>order.indexOf(a.status)-order.indexOf(b.status)||b.overdue-a.overdue||b.rejected-a.rejected||b.review-a.review||a.name.localeCompare(b.name,'ro'));
}
export function filterPortfolio(rows,{status='',query=''}={}){
 const normalized=x=>String(x??'').normalize('NFD').replace(/\p{Diacritic}/gu,'').toLowerCase();
 const q=normalized(query.trim());return rows.filter(r=>(!status||r.status===status)&&(!q||normalized(r.name).includes(q)||normalized(r.cui).includes(q)));
}
