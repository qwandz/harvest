import {decimalBani} from './commercial-drafts.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {readBoundedJSON} from './request-limits.js';

export const CASH_LIMIT=200;
export const CASH_KINDS=Object.freeze({cash:'Numerar cu document',transfer:'Transfer bancă – casă',pos:'Încasare POS (nu intră în casă)'});
const clean=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x)?x.trim():null;
const shiftMonth=(p,n)=>new Date(Date.UTC(Number(p.slice(0,4)),Number(p.slice(5))-1+n,1)).toISOString().slice(0,7);
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const fields=(b,allowed)=>b&&typeof b==='object'&&!Array.isArray(b)&&Object.keys(b).every(k=>allowed.includes(k))&&b.confirm===true;
export function cashEntryInput(b,period,today=accountingDay()){
 if(!fields(b,['book','revision','entry_date','direction','amount','description','reference','kind','confirm']))throw Error('Confirmă operațiunea privată.');
 const kind=b.kind??'cash';if(!Object.hasOwn(CASH_KINDS,kind)||kind==='pos'&&b.direction!=='in')throw Error('Alege tipul operațiunii. O încasare POS este întotdeauna intrare.');
 if(!validDueDate(b.entry_date)||!b.entry_date.startsWith(period+'-')||b.entry_date>today||!['in','out'].includes(b.direction))throw Error('Alege o dată din luna selectată, cel mult astăzi, și sensul operațiunii.');
 const amount=decimalBani(b.amount),description=clean(b.description,180),reference=b.reference===''||b.reference==null?null:clean(b.reference,64);
 if(amount<=0||!description||(b.reference!=null&&b.reference!==''&&!reference))throw Error('Introdu o sumă strict pozitivă, explicația și o referință validă.');
 return {date:b.entry_date,direction:b.direction,amount,description,reference,kind};
}
// Corrections cancel the original and remain visible. The internal totals count
// only active originals, never both the original and its reversal.
export function cashProjection(opening,entries){
 if(!Number.isSafeInteger(opening)||opening<0||entries.length>400)throw Error('Datele jurnalului nu sunt disponibile.');
 const reversed=new Set(entries.filter(e=>e.reversal_of).map(e=>e.reversal_of));let balance=opening,incoming=0,outgoing=0,negative=false,pos=0,transfers=0,missing=0;
 const rows=entries.map(e=>{
  if(!Number.isSafeInteger(e.amount)||e.amount<1||!['in','out'].includes(e.direction))throw Error('Datele jurnalului nu sunt disponibile.');
  const state=e.reversal_of?'correction':reversed.has(e.id)?'reversed':'active';
  if(state==='active'&&e.kind==='pos')pos+=e.amount;
  else if(state==='active'){if(e.kind==='transfer')transfers++;else if(!e.reference)missing++;if(e.direction==='in'){incoming+=e.amount;balance+=e.amount}else{outgoing+=e.amount;balance-=e.amount}if(balance<0)negative=true}
  return {...e,state,balance};
 });
 // End-of-day balances: a day can close negative even when the month does not.
 const byDay=new Map();for(const e of rows){const d=byDay.get(e.entry_date)??{date:e.entry_date,incoming:0,outgoing:0,pos:0};if(e.state==='active'){if(e.kind==='pos')d.pos+=e.amount;else if(e.direction==='in')d.incoming+=e.amount;else d.outgoing+=e.amount}d.balance=e.balance;byDay.set(e.entry_date,d)}
 return {entries:rows,days:[...byDay.values()],totals:{opening,incoming,outgoing,balance,negative,pos,transfers,missing,active:rows.filter(e=>e.state==='active').length,originals:rows.filter(e=>!e.reversal_of).length}};
}
export async function handleCashbook(req,env,u,h){
 const url=new URL(req.url),base='/api/cashbook',p=url.pathname,m=req.method;if(p!==base&&!p.startsWith(base+'/'))return null;
 h.accountant(u);const today=accountingDay(),keys=[...url.searchParams.keys()];
 if(p===base&&m==='GET'){
  const client=url.searchParams.get('client'),period=url.searchParams.get('period');
  h.ok(keys.length===2&&new Set(keys).size===2&&keys.every(k=>['client','period'].includes(k))&&client&&validPeriod(period)&&period<=today.slice(0,7),'Alege firma și luna curentă sau anterioară.');await h.checkClient(env,u,client);
  const closing=async month=>{const x=await h.first(env,`SELECT b.period,b.opening+coalesce(sum(CASE WHEN e.kind='pos' THEN 0 WHEN e.direction='in' THEN e.amount ELSE -e.amount END),0) AS balance FROM cash_workbooks b LEFT JOIN cash_work_entries e ON e.book_id=b.id WHERE b.workspace_id=? AND b.client_id=? AND b.period=? GROUP BY b.id`,u.workspace_id,client,month);return x??null};
  const rows=await h.all(env,`SELECT b.id book_id,b.opening,b.revision,b.period,e.id,e.ordinal,e.entry_date,e.direction,e.amount,e.description,e.reference,e.kind,e.reversal_of,e.created_at FROM cash_workbooks b LEFT JOIN cash_work_entries e ON b.id=e.book_id WHERE b.workspace_id=? AND b.client_id=? AND b.period=? ORDER BY e.entry_date,e.ordinal LIMIT 401`,u.workspace_id,client,period);
  const [previous,next]=await Promise.all([closing(shiftMonth(period,-1)),h.first(env,'SELECT period,opening FROM cash_workbooks WHERE workspace_id=? AND client_id=? AND period=?',u.workspace_id,client,shiftMonth(period,1))]);
  if(!rows.length)return h.json({book:null,entries:[],totals:null,previous,today,limit:CASH_LIMIT});
  if(rows.length>400)throw h.err(409,'Jurnalul depășește limita; nu se afișează totaluri parțiale.');
  const {book_id,opening,revision}=rows[0],entries=rows.filter(x=>x.id).map(({id,ordinal,entry_date,direction,amount,description,reference,kind,reversal_of,created_at})=>({id,ordinal,entry_date,direction,amount,description,reference,kind,reversal_of,created_at}));
  const result=cashProjection(opening,entries);
  return h.json({book:{id:book_id,client,period,opening,revision},...result,previous:previous&&{...previous,difference:opening-previous.balance},next:next&&{...next,difference:next.opening-result.totals.balance},today,limit:CASH_LIMIT});
 }
 if(keys.length)throw h.err(400,'Parametri nevalizi.');
 if(m!=='POST'||!['open','opening','entry','reverse'].some(a=>p===base+'/'+a))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'cashbook-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096),id=h.uuid(),current=await h.sha(h.tokenFrom(req)),action=p.slice(base.length+1);
 const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))",sa=[current,u.id,h.now(),u.workspace_id];
 const audit=(event,target)=>h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,target);
 const parseAmount=x=>{try{return decimalBani(x)}catch(e){throw h.err(400,e.message)}};
 try{
  if(action==='open'){
   h.ok(fields(b,['client','period','opening','confirm'])&&typeof b.client==='string'&&validPeriod(b.period)&&b.period<=today.slice(0,7),'Confirmă firma, luna curentă sau anterioară și soldul inițial declarat.');
   const client=await h.checkClient(env,u,b.client),opening=parseAmount(b.opening);
   await env.DB.batch([h.sql(env,'INSERT INTO cash_workbooks(id,workspace_id,client_id,period,opening,revision,created_by) SELECT ?,?,?,?,?,?,? WHERE '+session,id,u.workspace_id,client.id,b.period,opening,id,u.id,...sa),audit('cashbook.opened',id)]);
   if(!(await h.first(env,'SELECT id FROM cash_workbooks WHERE id=? AND workspace_id=?',id,u.workspace_id)))throw h.err(409,'Sesiunea s-a modificat.');
   return h.json({id},201);
  }
  h.ok(b&&uuid(b.book)&&uuid(b.revision),'Reîncarcă jurnalul și confirmă operațiunea.');
  const book=await h.first(env,'SELECT * FROM cash_workbooks WHERE id=? AND workspace_id=?',b.book,u.workspace_id);
  if(!book)throw h.err(404,'Jurnal inexistent.');if(book.revision!==b.revision)throw h.err(409,'Jurnalul s-a modificat. Reîncarcă lista.');
  if(action==='opening'){
   h.ok(fields(b,['book','revision','opening','confirm']),'Confirmă modificarea soldului inițial.');
   const opening=parseAmount(b.opening);
   await env.DB.batch([h.sql(env,'UPDATE cash_workbooks SET opening=?,revision=? WHERE id=? AND workspace_id=? AND revision=? AND NOT EXISTS(SELECT 1 FROM cash_work_entries WHERE book_id=?) AND '+session,opening,id,book.id,u.workspace_id,b.revision,book.id,...sa),audit('cashbook.opening_updated',book.id)]);
   if(!(await h.first(env,'SELECT id FROM cash_workbooks WHERE id=? AND workspace_id=? AND revision=?',book.id,u.workspace_id,id)))throw h.err(409,'Soldul inițial poate fi modificat numai înainte de prima operațiune. Reîncarcă jurnalul.');
   return h.json({id:book.id});
  }
  let v;
  if(action==='entry'){try{v=cashEntryInput(b,book.period,today)}catch(e){throw h.err(400,e.message)}v.reversal=null;}
  else{
   h.ok(fields(b,['book','revision','entry','reason','confirm'])&&uuid(b.entry)&&clean(b.reason,180),'Confirmă operațiunea de corecție și motivul.');
   const source=await h.first(env,'SELECT e.* FROM cash_work_entries e WHERE e.id=? AND e.book_id=? AND e.reversal_of IS NULL AND NOT EXISTS(SELECT 1 FROM cash_work_entries r WHERE r.reversal_of=e.id)',b.entry,book.id);
   if(!source)throw h.err(409,'Operațiunea nu este disponibilă pentru corecție.');
   v={date:source.entry_date,direction:source.direction==='in'?'out':'in',amount:source.amount,description:b.reason.trim(),reference:null,kind:source.kind,reversal:source.id};
  }
  await env.DB.batch([h.sql(env,`INSERT INTO cash_work_entries(id,book_id,ordinal,entry_date,direction,amount,description,reference,kind,reversal_of,created_by)
   SELECT ?,b.id,(SELECT coalesce(max(ordinal),0)+1 FROM cash_work_entries WHERE book_id=b.id),?,?,?,?,?,?,?,? FROM cash_workbooks b WHERE b.id=? AND b.workspace_id=? AND b.revision=? AND `+session,
   id,v.date,v.direction,v.amount,v.description,v.reference,v.kind,v.reversal,u.id,book.id,u.workspace_id,b.revision,...sa),audit(action==='reverse'?'cashbook.corrected':'cashbook.entry_added',id)]);
  if(!await h.first(env,'SELECT id FROM cash_work_entries WHERE id=? AND book_id=?',id,book.id))throw h.err(409,'Jurnalul s-a modificat. Reîncarcă lista.');
  return h.json({id},201);
 }catch(e){const msg=String(e.message);if(/cash_entry_guard|cash_workbook_limit|UNIQUE constraint failed: cash_(workbooks|work_entries)|CHECK constraint failed: ordinal/.test(msg))throw h.err(409,'Jurnalul a fost modificat, operațiunea există deja sau limita a fost atinsă. Reîncarcă lista.');if(msg.includes('cash_workbook_immutable'))throw h.err(409,'Soldul inițial este blocat după prima operațiune.');throw e}
}
