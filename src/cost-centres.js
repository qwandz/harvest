import {decimalBani} from './commercial-drafts.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {readBoundedJSON} from './request-limits.js';
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const key=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const fields=(b,allowed)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>allowed.includes(k))&&b.confirm===true;
export function costProjection(budget,entries){
 if(entries.length>200||!Number.isSafeInteger(budget)||budget<0)throw Error('Buget nevalid.');
 let spent=0;const reversed=new Set(entries.filter(e=>e.reversal_of).map(e=>e.reversal_of));
 const rows=entries.map(e=>{if(!Number.isSafeInteger(e.amount)||e.amount<=0)throw Error('Sumă nevalidă.');const state=e.reversal_of?'correction':reversed.has(e.id)?'reversed':'active';if(state==='active')spent+=e.amount;return {...e,state}});
 return {entries:rows,spent,remaining:budget-spent,originals:entries.filter(e=>!e.reversal_of).length};
}
export async function handleCostCentres(req,env,u,h){
 const url=new URL(req.url),base='/api/cost-centres',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;h.accountant(u);
 const keys=[...url.searchParams.keys()],today=accountingDay();
 if(p===base&&m==='GET'){
  const client=url.searchParams.get('client'),period=url.searchParams.get('period'),centre=url.searchParams.get('centre')||'';
  h.ok(keys.length===3&&new Set(keys).size===3&&keys.every(k=>['client','period','centre'].includes(k))&&client&&validPeriod(period),'Alege firma și luna.');await h.checkClient(env,u,client);
  const centres=await h.all(env,`SELECT c.id,c.name,b.id budget_id,b.budget,b.revision,coalesce((SELECT sum(e.amount) FROM cost_entries e WHERE e.budget_id=b.id AND e.reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM cost_entries r WHERE r.reversal_of=e.id)),0) spent FROM cost_centres c LEFT JOIN cost_budgets b ON b.centre_id=c.id AND b.period=? WHERE c.workspace_id=? AND c.client_id=? ORDER BY c.name_key LIMIT 31`,period,u.workspace_id,client);
  if(centres.length>30)throw h.err(409,'Prea multe centre.');
  const selected=centre?centres.find(c=>c.id===centre):centres[0];if(centre&&!selected)throw h.err(404,'Centru inexistent.');
  // Read the selected month's entries and budget in one snapshot.
  let detail=null;
  if(selected?.budget_id){
   const rows=await h.all(env,`SELECT b.id budget_id,b.budget,b.revision,e.id,e.ordinal,e.entry_date,e.amount,e.description,e.reference,e.reversal_of,e.created_at FROM cost_budgets b LEFT JOIN cost_entries e ON e.budget_id=b.id WHERE b.id=? AND b.centre_id=? ORDER BY e.entry_date,e.ordinal LIMIT 201`,selected.budget_id,selected.id);
   if(!rows.length||rows.length>200)throw h.err(409,'Reîncarcă bugetul.');
   const {budget,revision,budget_id}=rows[0];detail={id:budget_id,budget,revision,...costProjection(budget,rows.filter(e=>e.id).map(({id,ordinal,entry_date,amount,description,reference,reversal_of,created_at})=>({id,ordinal,entry_date,amount,description,reference,reversal_of,created_at})))};Object.assign(selected,{budget,revision,spent:detail.spent});
  }
  return h.json({centres,selected:selected?.id||'',detail,today});
 }
 if(keys.length||m!=='POST'||!['create','budget','edit-budget','expense','reverse'].some(a=>p===base+'/'+a))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'cost-centres-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096),action=p.slice(base.length+1),id=h.uuid();
 h.ok(typeof b?.client==='string'&&b.confirm===true,'Confirmă firma și operațiunea.');await h.checkClient(env,u,b.client);
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 const audit=(event,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,target);
 const amount=x=>{try{return decimalBani(x)}catch(e){throw h.err(400,e.message)}};
 let stmt,verify,event,target=id;
 if(action==='create'){
  const name=clean(b.name,100);h.ok(fields(b,['client','name','confirm'])&&name&&key(name),'Introdu denumirea centrului.');
  stmt=h.sql(env,'INSERT INTO cost_centres(id,workspace_id,client_id,name,name_key) SELECT ?,?,?,?,? WHERE '+session,id,u.workspace_id,b.client,name,key(name),...sa);verify=['SELECT id FROM cost_centres WHERE id=?',id];event='cost.centre_created';
 }else{
  h.ok(uuid(b.centre)&&validPeriod(b.period),'Alege centrul și luna.');
  const c=await h.first(env,'SELECT id FROM cost_centres WHERE id=? AND client_id=? AND workspace_id=?',b.centre,b.client,u.workspace_id);if(!c)throw h.err(404,'Centru inexistent.');
  if(action==='budget'){
   h.ok(fields(b,['client','centre','period','budget','confirm']),'Confirmă bugetul lunar.');
   stmt=h.sql(env,'INSERT INTO cost_budgets(id,centre_id,period,budget,revision) SELECT ?,?,?,?,? WHERE '+session,id,c.id,b.period,amount(b.budget),id,...sa);verify=['SELECT id FROM cost_budgets WHERE id=?',id];event='cost.budget_created';
  }else{
   const book=await h.first(env,'SELECT * FROM cost_budgets WHERE centre_id=? AND period=?',c.id,b.period);
   if(!book||book.revision!==b.revision)throw h.err(409,'Bugetul s-a modificat. Reîncarcă pagina.');
   if(action==='edit-budget'){
    h.ok(fields(b,['client','centre','period','revision','budget','confirm']),'Confirmă bugetul.');
    stmt=h.sql(env,'UPDATE cost_budgets SET budget=?,revision=? WHERE id=? AND revision=? AND NOT EXISTS(SELECT 1 FROM cost_entries WHERE budget_id=?) AND '+session,amount(b.budget),id,book.id,b.revision,book.id,...sa);verify=['SELECT id FROM cost_budgets WHERE id=? AND revision=?',book.id,id];event='cost.budget_updated';target=book.id;
   }else{
    let v;
    if(action==='expense'){
     const description=clean(b.description,180),reference=clean(b.reference,80);
     h.ok(fields(b,['client','centre','period','revision','entry_date','amount','description','reference','confirm'])&&validDueDate(b.entry_date)&&b.entry_date.startsWith(b.period+'-')&&b.entry_date<=today&&description&&reference&&key(reference).length<=80,'Introdu luna, data, explicația și referința unică.');
     const amt=amount(b.amount);h.ok(amt>0,'Suma trebuie să fie pozitivă.');
     v={date:b.entry_date,amount:amt,description,reference:key(reference),reversal:null};
    }else{
     h.ok(fields(b,['client','centre','period','revision','entry','reason','confirm'])&&uuid(b.entry)&&clean(b.reason,180),'Confirmă corecția și motivul.');
     const e=await h.first(env,'SELECT * FROM cost_entries WHERE id=? AND budget_id=? AND reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM cost_entries r WHERE r.reversal_of=cost_entries.id)',b.entry,book.id);
     if(!e)throw h.err(409,'Cheltuiala nu poate fi corectată.');
     v={date:e.entry_date,amount:e.amount,description:b.reason.trim(),reference:e.reference,reversal:e.id};
    }
    stmt=h.sql(env,`INSERT INTO cost_entries(id,budget_id,ordinal,entry_date,amount,description,reference,reversal_of,created_by) SELECT ?,b.id,(SELECT coalesce(max(ordinal),0)+1 FROM cost_entries WHERE budget_id=b.id),?,?,?,?,?,? FROM cost_budgets b WHERE b.id=? AND b.revision=? AND `+session,id,v.date,v.amount,v.description,v.reference,v.reversal,u.id,book.id,b.revision,...sa);verify=['SELECT id FROM cost_entries WHERE id=?',id];event=action==='reverse'?'cost.corrected':'cost.expense_added';
   }
  }
 }
 try{await env.DB.batch([stmt,audit(event,target)]);}catch(e){if(/cost_guard|UNIQUE constraint failed: cost_|CHECK constraint failed: ordinal/.test(e.message))throw h.err(409,'Referință duplicată, buget blocat sau limită atinsă. Actualizează lista.');throw e}
 if(!await h.first(env,...verify))throw h.err(409,'Bugetul sau sesiunea s-a modificat. Reîncarcă lista.');
 return h.json({id:target},201);
}
