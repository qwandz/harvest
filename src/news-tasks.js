import {validDueDate,accountingDay} from './workflow.js';
import {readBoundedJSON} from './request-limits.js';
import {latestSheet,deadlineAllowed} from './law-sheets.js';
import {vectorForMonth,unknown} from './tax-vector.js';
// Which saved fact answers each news subject. Unknown stays unknown: the accountant decides.
const match={
 tva:f=>f.vat.value==='Neînregistrat'?'no':f.vat.value===unknown?'unknown':'yes',
 pay:f=>f.staff.value===unknown?'unknown':f.staff.value==='Da'?'yes':'no',
 saft:f=>f.saft.value===unknown?'unknown':f.saft.value==='Aplicabil'?'yes':'no',
 pfa:f=>f.legal.value===unknown?'unknown':['PFA','II','IF'].includes(f.legal.value)?'yes':'no'
};
export const NEWS_TOPICS={tva:'TVA',pay:'Salariați',saft:'SAF-T',pfa:'PFA, II, IF'};
export async function handleNewsTasks(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/news-tasks')return null;h.accountant(u);
 if(req.method==='GET'){
  const topic=url.searchParams.get('topic')||'';h.ok(!topic||Object.hasOwn(match,topic),'Subiect invalid.');
  const [clients,events]=await Promise.all([h.all(env,'SELECT id,name,cui FROM clients WHERE workspace_id=? ORDER BY name,id',u.workspace_id),
   topic?h.all(env,'SELECT v.client_id,v.cui,v.attribute,v.seq,v.starts,v.ends,v.value FROM tax_vector_events v JOIN clients c ON c.id=v.client_id AND c.cui=v.cui AND c.workspace_id=v.workspace_id WHERE v.workspace_id=?',u.workspace_id):[]]);
  const by=new Map();for(const e of events){if(!by.has(e.client_id))by.set(e.client_id,[]);by.get(e.client_id).push(e)}
  const month=accountingDay().slice(0,7);
  return h.json({firms:clients.map(c=>({...c,match:topic?match[topic](vectorForMonth(by.get(c.id)||[],month).facts):'unknown'}))});
 }
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,65536);let link;try{link=new URL(b?.url)}catch{}
 const title=typeof b?.title==='string'?b.title.replace(/\s+/g,' ').trim():'';
 h.ok(b?.confirm===true&&link?.protocol==='https:'&&link.href.length<=600&&title.length>=5&&title.length<=400&&Array.isArray(b.clients)&&b.clients.length>0&&b.clients.length<=500&&b.clients.every(x=>typeof x==='string')&&new Set(b.clients).size===b.clients.length&&(b.due_date===null||validDueDate(b.due_date)&&b.due_date>=accountingDay()),'Alege firmele și un termen valabil, apoi confirmă.');
 if(b.due_date)h.ok(deadlineAllowed(await latestSheet(h,env,u.workspace_id,link.href),title),'Numai un act publicat oficial poate stabili un termen. Creează sarcina fără termen sau completează fișa „Ce se schimbă?”.');
 const known=new Set((await h.all(env,'SELECT id FROM clients WHERE workspace_id=?',u.workspace_id)).map(c=>c.id));
 if(!b.clients.every(id=>known.has(id)))throw h.err(404,'O firmă nu mai este disponibilă. Reîncarcă lista.');
 const key='news:'+(await h.sha(link.href)).slice(0,32),period=accountingDay().slice(0,7);let created=0;
 for(let i=0;i<b.clients.length;i+=40){
  const r=await env.DB.batch(b.clients.slice(i,i+40).map(id=>h.sql(env,"INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,note,due_date,template_key,created_by) SELECT ?,workspace_id,id,?,?,?,?,?,? FROM clients WHERE id=? AND workspace_id=? AND NOT EXISTS(SELECT 1 FROM workflow_tasks t WHERE t.client_id=clients.id AND t.template_key=?) ON CONFLICT DO NOTHING",h.uuid(),period,('Verifică: '+title).slice(0,160),'Sursa: '+link.href,b.due_date,key,u.id,id,u.workspace_id,key)));
  created+=r.reduce((n,x)=>n+(x.meta?.changes??x.changes??0),0);
 }
 await h.audit(env,u,'news.tasks_created',key,String(created)).run();
 return h.json({created,existing:b.clients.length-created},201);
}
