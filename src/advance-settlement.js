import {readBoundedJSON} from './request-limits.js';
import {accountingDay,validDueDate} from './workflow.js';
export const ADVANCE_LIMITS=Object.freeze({advances:1000,entries:100,history:200,page:25});
export const ADVANCE_CURRENCIES=Object.freeze(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN']);
const base='/api/advance-settlement';
const uuid=x=>typeof x==='string'&&x.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(x);
const raw=(x,n)=>typeof x==='string'&&x.trim().length>0&&x.length<=n&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(x);
const holderLabel=x=>raw(x,120)&&!/(?:^|\D)\d{13}(?:$|\D)/.test(x)&&!/[A-Z]{2}\d{2}[A-Z0-9]{11,30}/i.test(x.replace(/\s/g,''));
const fields=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const refKey=x=>x.normalize('NFKC').toLocaleLowerCase('ro').replace(/\s+/gu,' ').trim();
export function advanceMinor(v){
 const m=typeof v==='string'&&/^(\d{1,10})(?:[.,](\d{1,2}))?$/.exec(v);
 if(!m||m[0]!==v)throw Error('Sumă nevalidă: maximum zece cifre și două zecimale.');
 const n=Number(m[1])*100+Number((m[2]||'').padEnd(2,'0'));
 if(n<=0)throw Error('Suma trebuie să fie pozitivă.');return n;
}
const session="EXISTS(SELECT 1 FROM sessions s JOIN users owner ON owner.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND owner.workspace_id=? AND owner.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=owner.id))";
const totals="coalesce((SELECT sum(e.amount_minor) FROM advance_settlement_entries e WHERE e.advance_id=a.id AND e.kind='expense'),0) AS expense_minor,coalesce((SELECT sum(e.amount_minor) FROM advance_settlement_entries e WHERE e.advance_id=a.id AND e.kind='return'),0) AS return_minor";
const select="a.id,a.client_id,c.name AS client_name,a.holder,a.reference,a.issued_on,a.amount_text,a.amount_minor,a.currency,a.created_at,"+totals+",coalesce((SELECT id FROM advance_settlement_entries WHERE advance_id=a.id ORDER BY ordinal DESC LIMIT 1),'') AS revision,(SELECT count(*) FROM advance_settlement_entries WHERE advance_id=a.id AND reversal_of IS NULL) AS source_count";
const from=" FROM advance_settlements a JOIN clients c ON c.id=a.client_id AND c.workspace_id=a.workspace_id";
const project=r=>{let remaining_minor=r.amount_minor-r.expense_minor-r.return_minor;return {...r,remaining_minor,state:remaining_minor===0?'covered':'open'}};
async function detail(env,u,h,id){
 const r=await h.first(env,"SELECT "+select+",(SELECT json_group_array(json_object('id',e.id,'ordinal',e.ordinal,'kind',e.kind,'reference',e.reference,'date',e.entry_date,'amount_text',e.amount_text,'amount_minor',e.amount_minor,'reason',e.reason,'reversal_of',e.reversal_of,'created_at',e.created_at,'reversed',EXISTS(SELECT 1 FROM advance_settlement_entries rev WHERE rev.reversal_of=e.id))) FROM (SELECT * FROM advance_settlement_entries WHERE advance_id=a.id ORDER BY ordinal DESC) e) AS entries_json"+from+" WHERE a.id=? AND a.workspace_id=?",id,u.workspace_id);
 if(!r)throw h.err(404,'Avans inexistent.');
 const {entries_json,...advance}=r;return {advance:project(advance),entries:JSON.parse(entries_json)};
}
const amount=(x,h)=>{try{return advanceMinor(x)}catch(e){throw h.err(400,e.message)}};
const reference=(x,h)=>{h.ok(raw(x,100),'Introdu referința documentului sau declarației.');const key=refKey(x);h.ok(key.length>0&&key.length<=200,'Referință nevalidă.');return [x,key]};
async function write(env,h,stmts){try{await env.DB.batch(stmts)}catch(e){if(/advance_settlement_guard|advance_settlement_immutable|UNIQUE constraint failed: advance_|CHECK constraint failed: ordinal/.test(String(e.message)))throw h.err(409,'Referință activă duplicată, sumă peste disponibil, revizie depășită sau limită atinsă.');throw e}}
export async function handleAdvanceSettlement(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams,keys=[...q.keys()],limits=ADVANCE_LIMITS,today=accountingDay();
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(p===base&&m==='GET'){
  const client=q.get('client'),state=q.get('state')??'',pageText=q.get('page')??'0',page=Number(pageText);
  h.ok(typeof client==='string'&&client.length>0&&client.length<=80&&['','open','covered'].includes(state)&&/^\d{1,2}$/.test(pageText)&&page<40&&keys.every(k=>['client','state','page'].includes(k)&&q.getAll(k).length===1),'Alege firma și filtrul.');
  await h.checkClient(env,u,client);
  const rows=await h.all(env,"WITH scoped AS (SELECT "+select+from+" WHERE a.workspace_id=? AND a.client_id=?) SELECT * FROM scoped WHERE ?='' OR (?='covered' AND amount_minor=expense_minor+return_minor) OR (?='open' AND amount_minor>expense_minor+return_minor) ORDER BY issued_on DESC,id LIMIT ? OFFSET ?",u.workspace_id,client,state,state,state,limits.page+1,page*limits.page);
  return h.json({advances:rows.slice(0,limits.page).map(project),page,next:rows.length>limits.page?page+1:null,limits,today});
 }
 h.ok(keys.length===0,'Parametri nevalizi.');
 const match=p.match(/^\/api\/advance-settlement\/([a-f0-9-]{36})(?:\/(entries|reverse))?$/),id=match?.[1],suffix=match?.[2];
 if(p!==base&&!uuid(id))throw h.err(404,'Operațiune inexistentă.');
 if(id&&!suffix&&m==='GET')return h.json(await detail(env,u,h,id));
 if(m!=='POST'||(id&&!suffix))throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'advance-settlement-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,4096),sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id],newId=h.uuid();
 let stmt,event;
 if(p===base){
  h.ok(fields(b,['client','holder','reference','issued_on','amount','currency','confirm'])&&b.confirm===true&&typeof b.client==='string'&&b.client.length>0&&b.client.length<=80&&holderLabel(b.holder)&&validDueDate(b.issued_on)&&b.issued_on<=today&&ADVANCE_CURRENCIES.includes(b.currency),'Confirmă firma, titularul intern, data și moneda avansului.');
  await h.checkClient(env,u,b.client);
  const [ref,key]=reference(b.reference,h),minor=amount(b.amount,h);
  stmt=h.sql(env,'INSERT INTO advance_settlements(id,workspace_id,client_id,holder,reference,reference_key,issued_on,amount_text,amount_minor,currency,created_by) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE '+session,newId,u.workspace_id,b.client,b.holder,ref,key,b.issued_on,b.amount,minor,b.currency,u.id,...sa);event='advance_settlement.created';
 }else{
  h.ok(b.confirm===true&&(b.revision===''||uuid(b.revision)),'Confirmă operațiunea și revizia.');
  const d=await detail(env,u,h,id),a=d.advance;
  if(a.revision!==b.revision)throw h.err(409,'Registrul a fost modificat. Reîncarcă fișa.');
  let entry;
  if(suffix==='entries'){
   h.ok(fields(b,['revision','kind','reference','date','amount','confirm'])&&['expense','return'].includes(b.kind)&&validDueDate(b.date)&&b.date>=a.issued_on&&b.date<=today,'Alege cheltuiala sau restituirea declarată și o dată între emitere și astăzi.');
   const [ref,key]=reference(b.reference,h),minor=amount(b.amount,h);
   entry={kind:b.kind,reference:ref,key,date:b.date,text:b.amount,minor,reversal:null,reason:''};event='advance_settlement.'+(b.kind==='expense'?'expense_added':'return_added');
  }else{
   h.ok(fields(b,['revision','entry_id','reason','confirm'])&&uuid(b.entry_id)&&raw(b.reason,180),'Confirmă înregistrarea originală și motivul.');
   const old=d.entries.find(x=>x.id===b.entry_id&&!x.reversal_of&&!x.reversed);
   if(!old)throw h.err(409,'Înregistrarea nu poate fi corectată.');
   entry={kind:old.kind,reference:old.reference,key:refKey(old.reference),date:today,text:old.amount_text,minor:-old.amount_minor,reversal:old.id,reason:b.reason.trim()};event='advance_settlement.reversed';
  }
  // Latest ordinal/id and owner session are checked atomically. The trigger
  // enforces exact reversal identity, active evidence uniqueness and max sum.
  stmt=h.sql(env,"INSERT INTO advance_settlement_entries(id,workspace_id,client_id,advance_id,ordinal,kind,reference,reference_key,entry_date,amount_text,amount_minor,reversal_of,reason,created_by) SELECT ?,a.workspace_id,a.client_id,a.id,coalesce((SELECT max(ordinal) FROM advance_settlement_entries WHERE advance_id=a.id),0)+1,?,?,?,?,?,?,?,?,? FROM advance_settlements a WHERE a.id=? AND a.workspace_id=? AND coalesce((SELECT id FROM advance_settlement_entries WHERE advance_id=a.id ORDER BY ordinal DESC LIMIT 1),'')=? AND "+session,newId,entry.kind,entry.reference,entry.key,entry.date,entry.text,entry.minor,entry.reversal,entry.reason,u.id,id,u.workspace_id,b.revision,...sa);
 }
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",h.uuid(),u.workspace_id,u.id,event,newId);
 await write(env,h,[stmt,audit]);
 const found=await h.first(env,'SELECT id FROM '+(id?'advance_settlement_entries':'advance_settlements')+' WHERE id=? AND workspace_id=?',newId,u.workspace_id);
 if(!found)throw h.err(409,'Sesiunea sau revizia s-a modificat.');
 const d=await detail(env,u,h,id||newId);return h.json(id?d:{advance:d.advance},201);
}
