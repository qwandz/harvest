import {readBoundedJSON} from './request-limits.js';
import {validDueDate,validPeriod,accountingDay} from './workflow.js';

export const ANNUAL_FINANCE_LIMITS=Object.freeze({records:1000,page:10,versions:50,openingLines:100,controls:100,pfaLines:100,months:12,documents:100});
export const ANNUAL_FINANCE_CURRENCIES=Object.freeze(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN']);
export const PFA_CATEGORIES=Object.freeze(['activity','transfer','financing','personal','unclassified']);
const base='/api/annual-finance-work',kinds=['opening','budget','pfa'],states=['pending','reviewed','cancelled'];
const uuid=x=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const shape=(x,ks)=>x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).every(k=>ks.includes(k));
const ask=(on,text)=>{if(!on)throw Error(text)};
const req=(v,n)=>{const x=clean(v,n);ask(x,'Completează referința sau descrierea declarată.');return x};
const curr=x=>ANNUAL_FINANCE_CURRENCIES.includes(x);
export function annualMinor(v){const m=typeof v==='string'&&/^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(v);ask(m&&m[0]===v,'Sumă nevalidă: până la 10 cifre și 2 zecimale, fără semn.');return Number(m[1])*100+Number((m[2]||'').padEnd(2,'0'))}
const positive=v=>{const x=annualMinor(v);ask(x>0,'Suma trebuie să fie pozitivă.');return x};
const fmtGroup=(party,side,currency)=>JSON.stringify([key(party),side,currency]);
const boundedArray=(x,min,max)=>Array.isArray(x)&&x.length>=min&&x.length<=max;
function nextMonth(period,i){const [y,m]=period.split('-').map(Number),n=y*12+m-1+i;return String(Math.floor(n/12))+'-'+String(n%12+1).padStart(2,'0')}
export function buildOpening(input,today){
 ask(shape(input,['cutover','invoice_source','control_source','items','controls'])&&validDueDate(input.cutover)&&input.cutover<=today&&boundedArray(input.items,1,100)&&boundedArray(input.controls,1,100),'Alege data migrării și 1–100 poziții și controale independente.');
 const invoice_source=req(input.invoice_source,160),control_source=req(input.control_source,160);
 ask(key(invoice_source)!==key(control_source),'Declară două referințe sursă distincte.');
 const seen=new Set(),groups=new Map();
 const items=input.items.map(x=>{
  ask(shape(x,['party','side','currency','invoice','invoice_date','due','outstanding'])&&['receivable','payable'].includes(x.side)&&curr(x.currency)&&validDueDate(x.invoice_date)&&x.invoice_date<=input.cutover&&(x.due===null||validDueDate(x.due)&&x.due>=x.invoice_date),'Poziție de factură nevalidă sau ulterioară datei migrării.');
  const party=req(x.party,100),invoice=req(x.invoice,100),identity=JSON.stringify([key(party),x.side,key(invoice)]);
  ask(!seen.has(identity),'Factură duplicată pentru același partener și sens.');seen.add(identity);
  const k=fmtGroup(party,x.side,x.currency),g=groups.get(k)||{party,side:x.side,currency:x.currency,items_minor:0,declared_minor:null,count:0};
  const outstanding=positive(x.outstanding);g.items_minor+=outstanding;g.count++;groups.set(k,g);
  return {party,side:x.side,currency:x.currency,invoice,invoice_date:x.invoice_date,due:x.due,outstanding,};
 });
 const controls=input.controls.map(x=>{
  ask(shape(x,['party','side','currency','balance'])&&['receivable','payable'].includes(x.side)&&curr(x.currency),'Control partener nevalid.');
  const party=req(x.party,100),k=fmtGroup(party,x.side,x.currency),g=groups.get(k)||{party,side:x.side,currency:x.currency,items_minor:0,declared_minor:null,count:0};
  ask(g.declared_minor===null,'Control duplicat pentru același partener, sens și monedă.');
  const balance=annualMinor(x.balance);g.declared_minor=balance;groups.set(k,g);
  return {party,side:x.side,currency:x.currency,balance};
 });
 const comparison=[...groups.values()].map(g=>({...g,difference_minor:g.declared_minor===null?null:g.items_minor-g.declared_minor,status:g.declared_minor===null?'missing_control':g.count===0?(g.declared_minor===0?'zero_control':'missing_items'):g.items_minor===g.declared_minor?'match':'difference'}));
 return {scope_key:input.cutover,snapshot:{cutover:input.cutover,invoice_source,control_source,items,controls,comparison,matched:comparison.filter(x=>['match','zero_control'].includes(x.status)).length,unresolved:comparison.filter(x=>!['match','zero_control'].includes(x.status)).length}};
}
export function buildBudget(input,today){
 ask(shape(input,['target_type','target_id','start','currency','plan_source','months'])&&['centre','project'].includes(input.target_type)&&uuid(input.target_id)&&validPeriod(input.start)&&curr(input.currency)&&boundedArray(input.months,2,12),'Alege centrul/proiectul, moneda și 2–12 luni consecutive.');
 const plan_source=req(input.plan_source,160);let revenue=0,expense=0,actualRevenue=0,actualExpense=0,complete=0;
 const months=input.months.map((x,i)=>{
  const month=nextMonth(input.start,i);
  ask(validPeriod(month)&&shape(x,['month','plan_revenue','plan_expense','actual_revenue','actual_expense','actual_source','actual_on'])&&x.month===month,'Lunile trebuie să fie consecutive și în ordine.');
  const pr=annualMinor(x.plan_revenue),pe=annualMinor(x.plan_expense),has=x.actual_revenue!==null||x.actual_expense!==null;
  ask(has?(x.actual_revenue!==null&&x.actual_expense!==null&&validDueDate(x.actual_on)&&x.actual_on<=today&&x.actual_on>=month+'-01'&&month<=today.slice(0,7)&&clean(x.actual_source,160)):x.actual_source===null&&x.actual_on===null,'Actualul necesită ambele valori, sursă și dată deja atinsă; altfel lasă necunoscut.');
  const ar=has?annualMinor(x.actual_revenue):null,ae=has?annualMinor(x.actual_expense):null;
  revenue+=pr;expense+=pe;if(has){complete++;actualRevenue+=ar;actualExpense+=ae;}
  return {month,plan_revenue:pr,plan_expense:pe,actual_revenue:ar,actual_expense:ae,actual_source:has?x.actual_source.trim():null,actual_on:has?x.actual_on:null,revenue_difference:has?ar-pr:null,expense_difference:has?ae-pe:null,net_difference:has?(ar-ae)-(pr-pe):null};
 });
 const full=complete===months.length;
 return {scope_key:input.target_type+':'+input.target_id+':'+input.start,snapshot:{target_type:input.target_type,target_id:input.target_id,start:input.start,end:months.at(-1).month,currency:input.currency,plan_source,months,totals:{plan_revenue:revenue,plan_expense:expense,plan_net:revenue-expense,actual_revenue:full?actualRevenue:null,actual_expense:full?actualExpense:null,actual_net:full?actualRevenue-actualExpense:null,net_difference:full?(actualRevenue-actualExpense)-(revenue-expense):null,complete,expected:months.length}}};
}
export function buildPfa(input,today){
 ask(shape(input,['period','source','lines'])&&validPeriod(input.period)&&input.period<=today.slice(0,7)&&boundedArray(input.lines,1,100),'Alege luna curentă/anterioară și 1–100 poziții declarate.');
 const source=req(input.source,160),seen=new Set(),summary=new Map();
 const lines=input.lines.map(x=>{
  ask(shape(x,['date','direction','channel','category','currency','amount','reference','description','document_id'])&&validDueDate(x.date)&&x.date.startsWith(input.period+'-')&&x.date<=today&&['receipt','payment'].includes(x.direction)&&['cash','bank','other'].includes(x.channel)&&PFA_CATEGORIES.includes(x.category)&&curr(x.currency)&&(x.document_id===null||uuid(x.document_id)),'Poziție nevalidă: verifică luna, sensul, canalul, categoria și sursa.');
  const reference=req(x.reference,100),identity=key(reference);
  ask(!seen.has(identity),'Referință de operațiune duplicată.');seen.add(identity);
  const amount=positive(x.amount),description=req(x.description,160),group=JSON.stringify([x.currency,x.category,x.channel]),g=summary.get(group)||{currency:x.currency,category:x.category,channel:x.channel,receipts_minor:0,payments_minor:0,count:0};
  g[x.direction==='receipt'?'receipts_minor':'payments_minor']+=amount;g.count++;summary.set(group,g);
  return {date:x.date,direction:x.direction,channel:x.channel,category:x.category,currency:x.currency,amount,reference,description,document_id:x.document_id};
 }).sort((a,b)=>a.date.localeCompare(b.date)||key(a.reference).localeCompare(key(b.reference)));
 return {scope_key:input.period,snapshot:{period:input.period,source,lines,summary:[...summary.values()],unclassified:lines.filter(x=>x.category==='unclassified').length}};
}
const builders={opening:buildOpening,budget:buildBudget,pfa:buildPfa};
const cols='id,client_id,kind,reference,scope_key,snapshot,state,revision,reason,created_at,updated_at';
const project=r=>({...r,snapshot:JSON.parse(r.snapshot),stale:false});
const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
async function loadRow(env,u,h,id){const row=await h.first(env,'SELECT '+cols+' FROM annual_finance_work WHERE id=? AND workspace_id=?',id,u.workspace_id);if(!row)throw h.err(404,'Fișă inexistentă.');await h.checkClient(env,u,row.client_id);return project(row)}
async function target(env,u,h,client,s){
 if(s.target_type==='centre')return await h.first(env,'SELECT id,name title,NULL revision FROM cost_centres WHERE id=? AND workspace_id=? AND client_id=?',s.target_id,u.workspace_id,client);
 return await h.first(env,"SELECT id,title,revision FROM practice_projects_work WHERE id=? AND workspace_id=? AND client_id=? AND archived_at IS NULL AND state<>'cancelled'",s.target_id,u.workspace_id,client)
}
async function documents(env,u,h,client,ids){
 if(!ids.length)return [];
 return await h.all(env,"SELECT id,name,sha256,status FROM documents WHERE workspace_id=? AND client_id=? AND status<>'rejected' AND id IN (SELECT value FROM json_each(?)) ORDER BY id",u.workspace_id,client,JSON.stringify(ids))
}
function guardFor(u,client,s,kind){
 if(kind==='budget')return s.target_type==='centre'?{sql:' AND EXISTS(SELECT 1 FROM cost_centres WHERE id=? AND workspace_id=? AND client_id=? AND name=?)',args:[s.target_id,u.workspace_id,client,s.target_title]}:{sql:" AND EXISTS(SELECT 1 FROM practice_projects_work WHERE id=? AND workspace_id=? AND client_id=? AND revision=? AND archived_at IS NULL AND state<>'cancelled')",args:[s.target_id,u.workspace_id,client,s.target_revision]};
 if(kind==='pfa'&&s.documents.length)return {sql:" AND NOT EXISTS(SELECT 1 FROM json_each(?) x WHERE NOT EXISTS(SELECT 1 FROM documents d WHERE d.id=json_extract(x.value,'$.id') AND d.workspace_id=? AND d.client_id=? AND d.sha256=json_extract(x.value,'$.sha256') AND d.name=json_extract(x.value,'$.name') AND d.status=json_extract(x.value,'$.status') AND d.status<>'rejected'))",args:[JSON.stringify(s.documents),u.workspace_id,client]};
 return {sql:'',args:[]};
}
async function attachSources(env,u,h,client,kind,s){
 if(kind==='budget'){const t=await target(env,u,h,client,s);if(!t)throw h.err(404,'Centrul sau proiectul nu este disponibil în firma selectată.');s.target_title=t.title;s.target_revision=t.revision}
 if(kind==='pfa'){
  const ids=[...new Set(s.lines.map(x=>x.document_id).filter(Boolean))].sort();
  s.documents=await documents(env,u,h,client,ids);if(s.documents.length!==ids.length)throw h.err(404,'Originalul nu este disponibil în firma selectată.');
 }
 return s;
}
async function stale(env,u,h,row){
 const s=row.snapshot;
 if(row.kind==='budget'){const t=await target(env,u,h,row.client_id,s);return !t||t.title!==s.target_title||t.revision!==s.target_revision}
 if(row.kind==='pfa'){const current=await documents(env,u,h,row.client_id,s.documents.map(d=>d.id));return JSON.stringify(current)!==JSON.stringify(s.documents)}
 return false;
}
async function write(env,h,statements){try{return await env.DB.batch(statements)}catch(e){if(/annual_finance_guard|annual_finance_immutable|UNIQUE constraint failed: annual_finance|CHECK constraint failed/.test(String(e.message)))throw h.err(409,'Fișă duplicată, revizie/sursă schimbată sau limită atinsă.');throw e}}
export async function handleAnnualFinanceWork(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,keys=[...q.keys()],today=accountingDay(),limits=ANNUAL_FINANCE_LIMITS;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(await h.first(env,'SELECT user_id FROM team_members WHERE user_id=?',u.id))throw h.err(403,'Doar titularul cabinetului are acces.');
 if(p===base&&m==='GET'){
  const client=q.get('client'),kind=q.get('kind'),pageText=q.get('page')??'0',page=Number(pageText);
  h.ok(uuid(client)&&kinds.includes(kind)&&/^\d{1,2}$/.test(pageText)&&page<100&&keys.every(k=>['client','kind','page'].includes(k)&&q.getAll(k).length===1),'Alege firma, fișa și pagina.');await h.checkClient(env,u,client);
  const records=(await h.all(env,'SELECT '+cols+' FROM annual_finance_work WHERE workspace_id=? AND client_id=? AND kind=? ORDER BY created_at DESC,id LIMIT 11 OFFSET ?',u.workspace_id,client,kind,page*limits.page)).map(project);
  const rows=records.slice(0,limits.page);for(const row of rows)row.stale=await stale(env,u,h,row);
  let targets=[],docs=[],documents_truncated=false,targets_truncated=false;
  if(kind==='budget'){
   const centres=await h.all(env,"SELECT id,name title,'centre' type FROM cost_centres WHERE workspace_id=? AND client_id=? ORDER BY name,id LIMIT 31",u.workspace_id,client);
   const projects=await h.all(env,"SELECT id,title,'project' type FROM practice_projects_work WHERE workspace_id=? AND client_id=? AND archived_at IS NULL AND state<>'cancelled' ORDER BY title,id LIMIT 101",u.workspace_id,client);
   targets=[...centres.slice(0,30),...projects.slice(0,100)];targets_truncated=projects.length>100||centres.length>30;
  }
  if(kind==='pfa'){docs=await h.all(env,"SELECT id,name FROM documents WHERE workspace_id=? AND client_id=? AND status<>'rejected' ORDER BY created_at DESC,id LIMIT 101",u.workspace_id,client);documents_truncated=docs.length>100}
  return h.json({today,rows,page,next:records.length>limits.page?page+1:null,targets,targets_truncated,documents:docs.slice(0,100),documents_truncated,limits});
 }
 h.ok(keys.length===0,'Parametri nevalizi.');
 const match=p.match(/^\/api\/annual-finance-work\/([a-f0-9-]{36})\/(history|review|edit)$/),id=match?.[1],action=match?.[2],kind=kinds.find(k=>p===base+'/'+k||p===base+'/'+k+'/preview'),preview=kind&&p.endsWith('/preview');
 if(!kind&&!uuid(id))throw h.err(404,'Operațiune inexistentă.');
 if(action==='history'&&m==='GET'){const row=await loadRow(env,u,h,id);row.stale=await stale(env,u,h,row);const versions=await h.all(env,'SELECT version_no,revision,state,reason,snapshot,changed_at FROM annual_finance_versions WHERE record_id=? ORDER BY version_no DESC LIMIT 51',id);return h.json({row,versions:versions.map(v=>({...v,snapshot:JSON.parse(v.snapshot)})),limit:limits.versions})}
 if(m!=='POST'||action==='history')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'annual-finance-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,64000),revision=h.uuid(),newId=id||h.uuid(),sa=[await h.sha(h.tokenFrom(req)),u.id,u.workspace_id];
 let stmt,event,old=null,snapshot;
 if(kind||action==='edit'){
  if(kind){h.ok(shape(b,['client','reference','data','confirm','preview_digest'])&&uuid(b.client)&&clean(b.reference,120)&&key(b.reference).length<=240&&(preview||b.confirm===true),'Confirmă firma, referința și datele.');await h.checkClient(env,u,b.client)}
  else {h.ok(shape(b,['revision','reason','data','confirm','preview_digest'])&&uuid(b.revision)&&clean(b.reason,180)&&b.confirm===true,'Confirmă revizia, motivul și datele.');old=await loadRow(env,u,h,id);if(old.revision!==b.revision||old.state!=='pending')throw h.err(409,'Revizie schimbată sau fișă blocată. Redeschide întâi.')}
  const selectedKind=kind||old.kind,client=kind?b.client:old.client_id;let built;
  try{built=builders[selectedKind](b.data,today)}catch(e){throw h.err(400,e.message)}
  if(old&&built.scope_key!==old.scope_key)throw h.err(400,'Firma, perioada și obiectul nu se pot modifica într-o corecție.');
  snapshot=await attachSources(env,u,h,client,selectedKind,built.snapshot);
  const json=JSON.stringify(snapshot);h.ok(new TextEncoder().encode(json).length<=90000,'Fișa depășește limita.');
  const preview_digest=await h.sha(JSON.stringify([u.workspace_id,client,selectedKind,kind?b.reference.trim():old.reference,built.scope_key,snapshot]));
  if(preview)return h.json({snapshot,scope_key:built.scope_key,preview_digest});
  if(b.preview_digest!==preview_digest)throw h.err(409,'Previzualizarea nu mai corespunde datelor sau sursei curente. Repetă verificarea.');
  const guard=guardFor(u,client,snapshot,selectedKind);
  if(kind){stmt=h.sql(env,'INSERT INTO annual_finance_work(id,workspace_id,client_id,kind,reference,reference_key,scope_key,snapshot,revision,created_by,changed_by) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE '+session+guard.sql,newId,u.workspace_id,client,kind,b.reference.trim(),key(b.reference),built.scope_key,json,revision,u.id,u.id,...sa,...guard.args);event='created'}
  else {stmt=h.sql(env,"UPDATE annual_finance_work SET snapshot=?,revision=?,reason=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND state='pending' AND "+session+guard.sql,json,revision,b.reason.trim(),u.id,id,u.workspace_id,b.revision,...sa,...guard.args);event='edited'}
 }else{
  h.ok(action==='review'&&shape(b,['revision','state','reason','confirm'])&&uuid(b.revision)&&states.includes(b.state)&&clean(b.reason,180)&&b.confirm===true,'Confirmă revizia, starea și motivul.');old=await loadRow(env,u,h,id);
  if(old.revision!==b.revision||old.state===b.state||old.state==='cancelled')throw h.err(409,'Revizie schimbată sau stare indisponibilă.');
  if(b.state==='reviewed'&&await stale(env,u,h,old))throw h.err(409,'Sursa s-a modificat. Corectează fișa înainte de verificare.');
  const guard=b.state==='reviewed'?guardFor(u,old.client_id,old.snapshot,old.kind):{sql:'',args:[]};
  stmt=h.sql(env,"UPDATE annual_finance_work SET state=?,revision=?,reason=?,changed_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND workspace_id=? AND revision=? AND state<>'cancelled' AND "+session+guard.sql,b.state,revision,b.reason.trim(),u.id,id,u.workspace_id,b.revision,...sa,...guard.args);event=b.state==='pending'?'reopened':b.state;
 }
 await write(env,h,[stmt,h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,'annual_finance.'+event,newId)]);
 const saved=await loadRow(env,u,h,newId).catch(e=>{if(e.status===404)throw h.err(409,'Sesiunea sau sursa s-a modificat.');throw e});
 if(saved.revision!==revision)throw h.err(409,'Sesiunea, sursa sau revizia s-a modificat.');
 return h.json({row:saved},kind?201:200);
}
