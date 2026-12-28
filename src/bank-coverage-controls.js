import {readBoundedJSON} from './request-limits.js';
import {validDueDate} from './workflow.js';
const base='/api/bank-coverage-controls',MAX_ACCOUNTS=100,MAX_STATEMENTS=500,MAX_AMOUNT=999999999999999;
const currencies=['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN','JPY'];
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
const version=v=>Number.isSafeInteger(v)&&v>=1&&v<2147483647;
const shape=(v,keys)=>v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).every(k=>keys.includes(k));
const dateRange=(a,b,max=366)=>validDueDate(a)&&validDueDate(b)&&b>=a&&((Date.parse(b)-Date.parse(a))/86400000+1)<=max;
const clean=(s,n)=>typeof s==='string'&&s.trim().length>0&&s.trim().length<=n&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(s)?s.trim():null;
export function bankExpectedInput(v){
 if(!shape(v,['account_key','currency','expected_from','expected_to']))throw Error('Date cont nevalide.');
 let account=typeof v.account_key==='string'?v.account_key.trim().toUpperCase():'';
 if(/^RO[0-9A-Z ]{22,30}$/.test(account))account=account.replace(/ /g,'');
 if(!/^[A-Z0-9 ._\-]{3,64}$/.test(account)||!currencies.includes(v.currency)||!validDueDate(v.expected_from)||!(v.expected_to===null||validDueDate(v.expected_to)&&v.expected_to>=v.expected_from))throw Error('Completează identificatorul exact, moneda și intervalul așteptat.');
 return {account_key:account,currency:v.currency,expected_from:v.expected_from,expected_to:v.expected_to};
}
export function bankControlCents(v){
 if(typeof v!=='string'||!/^[-+]?\d{1,13}(?:[.,]\d{1,2})?$/.test(v))throw Error('Sumă exactă cu maximum două zecimale, fără grupare.');
 const [w,f='']=v.replace(/^[-+]/,'').split(/[.,]/),n=Number(w)*100+Number(f.padEnd(2,'0'));
 if(!Number.isSafeInteger(n)||n>MAX_AMOUNT)throw Error('Sumă prea mare.');
 return n===0?0:v.startsWith('-')?-n:n;
}
const day=n=>new Date(n*86400000).toISOString().slice(0,10),num=x=>Date.parse(x)/86400000;
// Date-span observations, not evidence that every transaction or day is present.
export function bankObservedCoverage(rows,from,to){
 if(!dateRange(from,to))throw Error('Alege un interval de maximum 366 de zile.');
 const n=num(from),m=num(to),counts=Array(m-n+1).fill(0);let invalid=0;
 for(const r of rows){
  if(!validDueDate(r.date_from)||!validDueDate(r.date_to)||r.date_from>r.date_to){invalid++;continue}
  const a=Math.max(n,num(r.date_from)),b=Math.min(m,num(r.date_to));for(let i=a;i<=b;i++)counts[i-n]++;
 }
 const ranges=predicate=>{const out=[];let start=null;for(let i=0;i<=counts.length;i++){const yes=i<counts.length&&predicate(counts[i]);if(yes&&start===null)start=i;if(!yes&&start!==null){out.push({from:day(n+start),to:day(n+i-1)});start=null}}return out};
 return {observed_days:counts.filter(x=>x>0).length,gaps:ranges(x=>x===0),overlaps:ranges(x=>x>1),invalid};
}
// Statement snapshot includes original bytes; avoids claims from detached or altered imports.
export const bankStatementHash=(st,h)=>h.sha(JSON.stringify([st.id,st.account,st.format,st.source_format,st.signature,st.source,st.rows,st.row_count,st.date_from,st.date_to,st.credit,st.debit,st.mt940_statement_key,st.mt940_fingerprint]));
export function bankStoredTotals(st){
 if(!st||!validDueDate(st.date_from)||!validDueDate(st.date_to)||st.date_from>st.date_to||!['csv','camt','mt940'].includes(st.source_format||st.format))throw Error('Metadate extras nevalide.');
 let rows;try{rows=JSON.parse(st.rows)}catch{}
 if(!Array.isArray(rows)||rows.length<1||rows.length>500||st.row_count!==rows.length)throw Error('Rândurile extrasului sunt incomplete sau nevalide.');
 let credit=0,debit=0,first='9999-12-31',last='0000-00-00';
 for(const r of rows){
  if(!r||!validDueDate(r.date)||!Number.isSafeInteger(r.cents)||!r.cents||Math.abs(r.cents)>100000000000)throw Error('Rând bancar nevalid.');
  if(r.date<first)first=r.date;if(r.date>last)last=r.date;if(r.cents>0)credit+=r.cents;else debit-=r.cents;
 }
 if(first!==st.date_from||last!==st.date_to||credit!==st.credit||debit!==st.debit)throw Error('Totalurile sau datele stocate nu coincid cu rândurile; extras indisponibil pentru control.');
 return {credit_cents:credit,debit_cents:debit};
}
export function bankControlInput(v,st,account){
 if(!shape(v,['period_from','period_to','opening','closing','opening_reference','source_reference'])||account?.currency!=='RON'||account.account_key!==st?.account||!dateRange(v.period_from,v.period_to)||v.period_from>st.date_from||v.period_to<st.date_to||v.period_from<account.expected_from||account.expected_to&&v.period_to>account.expected_to)throw Error('Perioada sursei trebuie să includă toate datele tranzacțiilor extrasului și să fie în intervalul declarat al contului RON.');
 const opening_reference=clean(v.opening_reference,180),source_reference=clean(v.source_reference,180);
 if(!opening_reference||!source_reference)throw Error('Declară referințele independente pentru suma inițială și suma finală.');
 const opening_cents=bankControlCents(v.opening),closing_cents=bankControlCents(v.closing),{credit_cents,debit_cents}=bankStoredTotals(st);
 return {period_from:v.period_from,period_to:v.period_to,opening_reference,source_reference,opening_cents,closing_cents,credit_cents,debit_cents,difference_cents:opening_cents+credit_cents-debit_cents-closing_cents};
}
const activeOwner="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>? AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
async function requireActiveOwner(req,env,u,h){
 const sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id];
 if(!await h.first(env,'SELECT 1 AS ok WHERE '+activeOwner,...sa))throw h.err(403,'Sesiunea proprietarului nu mai este activă.');
}
const accountCols='id,account_key,currency,expected_from,expected_to,version,created_at,updated_at';
const statementCols='id,account,name,format,source_format,row_count,date_from,date_to,credit,debit';
const statementGuard='EXISTS(SELECT 1 FROM bank_statements WHERE workspace_id=? AND client_id=? AND id=? AND account=? AND format=? AND source_format IS ? AND signature=? AND source=? AND rows=? AND row_count=? AND date_from=? AND date_to=? AND credit=? AND debit=? AND mt940_statement_key IS ? AND mt940_fingerprint IS ?)';
const guardArgs=(s,st)=>[...s,st.id,st.account,st.format,st.source_format,st.signature,st.source,st.rows,st.row_count,st.date_from,st.date_to,st.credit,st.debit,st.mt940_statement_key,st.mt940_fingerprint];
const statementPublic=st=>st&&Object.fromEntries(statementCols.split(',').map(k=>[k,st[k]]));
async function detail(env,h,s,id){
 const st=await h.first(env,'SELECT * FROM bank_statements WHERE workspace_id=? AND client_id=? AND id=?',...s,id);
 const control=await h.first(env,'SELECT * FROM bank_statement_controls WHERE workspace_id=? AND client_id=? AND statement_id=?',...s,id);
 if(!st&&!control)throw h.err(404,'Extras inexistent.');
 const account=st?await h.first(env,'SELECT '+accountCols+" FROM bank_expected_accounts WHERE workspace_id=? AND client_id=? AND account_key=? AND currency='RON'",...s,st.account):null;
 let hash=null,valid=false;try{if(st){bankStoredTotals(st);hash=await bankStatementHash(st,h);valid=true}}catch{}
 return {statement:statementPublic(st),account,control,source_hash:hash,source_valid:valid,stale:!!control&&(!valid||!account||account.id!==control.account_id||account.version!==control.account_version||hash!==control.source_hash)};
}
export async function handleBankCoverageControls(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method,q=url.searchParams;
 if(p!==base&&!p.startsWith(base+'/'))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(![base+'/accounts',base+'/controls'].includes(p))throw h.err(404,'Registru inexistent.');
 const controls=p.endsWith('/controls'),scope=c=>[u.workspace_id,c];
 if(m==='GET'){
  const client=q.get('client'),statement=q.get('statement'),from=q.get('from'),to=q.get('to'),keys=[...q.keys()];
  h.ok(client&&client.length<=80&&keys.every(k=>q.getAll(k).length===1&&(controls&&statement?['client','statement']:['client','from','to']).includes(k)),'Filtru nevalid.');
  await requireActiveOwner(req,env,u,h);
  await h.checkClient(env,u,client);const s=scope(client);
  const reply=async value=>{await requireActiveOwner(req,env,u,h);return h.json(value)};
  if(controls&&statement){h.ok(uuid(statement),'Extras nevalid.');return reply(await detail(env,h,s,statement))}
  h.ok(dateRange(from,to),'Alege un interval calendaristic de maximum 366 de zile.');
  const stmts=await h.all(env,'SELECT '+statementCols+' FROM bank_statements WHERE workspace_id=? AND client_id=? AND date_from<=? AND date_to>=? ORDER BY date_from,id LIMIT 501',...s,to,from);
  if(stmts.length>MAX_STATEMENTS)throw h.err(409,'Peste 500 de extrase în interval. Restrânge perioada; nu se afișează rezultate parțiale.');
  const limits={accounts:MAX_ACCOUNTS,statements:MAX_STATEMENTS};
  if(controls){
   const saved=await h.all(env,'SELECT id,statement_id,period_from,period_to,version,difference_cents FROM bank_statement_controls WHERE workspace_id=? AND client_id=? AND period_from<=? AND period_to>=? ORDER BY period_from,id LIMIT 501',...s,to,from);
   if(saved.length>MAX_STATEMENTS)throw h.err(409,'Peste 500 de controale. Restrânge perioada.');
   return reply({statements:stmts,saved,limits});
  }
  const accounts=await h.all(env,'SELECT '+accountCols+' FROM bank_expected_accounts WHERE workspace_id=? AND client_id=? ORDER BY account_key,currency,id LIMIT 101',...s);
  if(accounts.length>MAX_ACCOUNTS)throw h.err(409,'Limita registrului a fost depășită.');
  const rows=accounts.map(a=>{
   const from_date=a.expected_from>from?a.expected_from:from,to_date=a.expected_to&&a.expected_to<to?a.expected_to:to;
   const matching=a.currency==='RON'?stmts.filter(r=>r.account===a.account_key&&r.date_from<=to_date&&r.date_to>=from_date):[];
   const active=from_date<=to_date;
   return {...a,active,supported:a.currency==='RON',statement_count:matching.length,coverage:active&&a.currency==='RON'?bankObservedCoverage(matching,from_date,to_date):null};
  });
  const unregistered=stmts.filter(r=>!accounts.some(a=>a.currency==='RON'&&a.account_key===r.account)).map(r=>({id:r.id,account:r.account,date_from:r.date_from,date_to:r.date_to}));
  const outside_expected=stmts.filter(r=>accounts.some(a=>a.currency==='RON'&&a.account_key===r.account&&(r.date_from<a.expected_from||a.expected_to&&r.date_to>a.expected_to))).map(r=>({id:r.id,account:r.account,date_from:r.date_from,date_to:r.date_to}));
  return reply({accounts:rows,unregistered,outside_expected,limits});
 }
 if(m!=='POST')throw h.err(405,'Metodă neacceptată.');
 h.ok(![...q.keys()].length,'Parametri nevalizi.');await h.limit(req,env,'bank-coverage-controls-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,8192),client=b?.client;
 h.ok(shape(b,controls?['client','id','version','statement_id','account_id','account_version','source_hash','data','confirm']:['client','id','version','data','confirm'])&&typeof client==='string'&&client.length<=80&&b.confirm===true,'Confirmă firma și datele manuale.');
 await h.checkClient(env,u,client);const s=scope(client),sa=[await h.sha(h.tokenFrom(req)),u.id,h.now(),u.workspace_id],create=b.id===undefined,id=create?h.uuid():b.id;
 h.ok(create?b.version===undefined:uuid(id)&&version(b.version),'Identificator sau revizie nevalidă.');
 let data,stmt;
 if(!controls){
  try{data=bankExpectedInput(b.data)}catch(e){throw h.err(400,e.message)}
  if(create){
   stmt=h.sql(env,`INSERT INTO bank_expected_accounts(id,workspace_id,client_id,account_key,currency,expected_from,expected_to)
    SELECT ?,?,?,?,?,?,? WHERE ${activeOwner} AND EXISTS(SELECT 1 FROM clients WHERE workspace_id=? AND id=?)
    AND (SELECT COUNT(*) FROM bank_expected_accounts WHERE workspace_id=? AND client_id=?)<100
    AND NOT EXISTS(SELECT 1 FROM bank_expected_accounts WHERE workspace_id=? AND client_id=? AND account_key=? AND currency=?) RETURNING id,version`,
    id,...s,data.account_key,data.currency,data.expected_from,data.expected_to,...sa,...s,...s,...s,data.account_key,data.currency);
  }else{
   const current=await h.first(env,'SELECT * FROM bank_expected_accounts WHERE workspace_id=? AND client_id=? AND id=?',...s,id);
   if(!current)throw h.err(404,'Cont așteptat inexistent.');
   h.ok(current.account_key===data.account_key&&current.currency===data.currency,'Identificatorul și moneda sunt stabile. Creează o referință distinctă pentru alt cont.');
   stmt=h.sql(env,`UPDATE bank_expected_accounts SET expected_from=?,expected_to=?,version=version+1,updated_at=CURRENT_TIMESTAMP
    WHERE workspace_id=? AND client_id=? AND id=? AND version=? AND ${activeOwner} RETURNING id,version`,data.expected_from,data.expected_to,...s,id,b.version,...sa);
  }
 }else{
  h.ok(uuid(b.statement_id)&&uuid(b.account_id)&&version(b.account_version)&&typeof b.source_hash==='string'&&/^[a-f0-9]{64}$/.test(b.source_hash),'Selectează extrasul și revizia contului.');
  const st=await h.first(env,'SELECT * FROM bank_statements WHERE workspace_id=? AND client_id=? AND id=?',...s,b.statement_id);
  if(!st)throw h.err(404,'Extras inexistent.');
  const a=await h.first(env,'SELECT * FROM bank_expected_accounts WHERE workspace_id=? AND client_id=? AND id=?',...s,b.account_id);
  if(!a)throw h.err(404,'Cont așteptat inexistent.');
  if(a.version!==b.account_version||await bankStatementHash(st,h)!==b.source_hash)throw h.err(409,'Extrasul sau contul s-a modificat. Reîncarcă și verifică sursa.');
  try{data=bankControlInput(b.data,st,a)}catch(e){throw h.err(400,e.message)}
  const values=[data.period_from,data.period_to,data.opening_reference,data.source_reference,data.opening_cents,data.credit_cents,data.debit_cents,data.closing_cents,data.difference_cents];
  const accountGuard='EXISTS(SELECT 1 FROM bank_expected_accounts WHERE workspace_id=? AND client_id=? AND id=? AND version=?)',ag=[...s,a.id,a.version],sg=guardArgs(s,st);
  if(create){
   stmt=h.sql(env,`INSERT INTO bank_statement_controls(id,workspace_id,client_id,statement_id,account_id,account_version,source_hash,period_from,period_to,opening_reference,source_reference,opening_cents,credit_cents,debit_cents,closing_cents,difference_cents)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,? WHERE ${activeOwner} AND ${accountGuard} AND ${statementGuard}
    AND NOT EXISTS(SELECT 1 FROM bank_statement_controls WHERE workspace_id=? AND client_id=? AND statement_id=?) RETURNING id,version`,id,...s,st.id,a.id,a.version,b.source_hash,...values,...sa,...ag,...sg,...s,st.id);
  }else{
   if(!await h.first(env,'SELECT id FROM bank_statement_controls WHERE workspace_id=? AND client_id=? AND statement_id=? AND account_id=? AND id=?',...s,st.id,a.id,id))throw h.err(404,'Control inexistent.');
   stmt=h.sql(env,`UPDATE bank_statement_controls SET account_version=?,source_hash=?,period_from=?,period_to=?,opening_reference=?,source_reference=?,opening_cents=?,credit_cents=?,debit_cents=?,closing_cents=?,difference_cents=?,version=version+1,updated_at=CURRENT_TIMESTAMP
    WHERE workspace_id=? AND client_id=? AND statement_id=? AND account_id=? AND id=? AND version=? AND ${activeOwner} AND ${accountGuard} AND ${statementGuard} RETURNING id,version`,a.version,b.source_hash,...values,...s,st.id,a.id,id,b.version,...sa,...ag,...sg);
  }
 }
 const action='bank_coverage.'+(controls?'control':'account')+(create?'_created':'_corrected'),auditId=h.uuid();
 const audit=h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,'' WHERE changes()=1",auditId,u.workspace_id,u.id,action,id);
 const batch=await env.DB.batch([stmt,audit]);
 // D1 returns the mutation RETURNING row; the conditional audit marker also
 // proves success when a native adapter does not return batch result objects.
 const returned=batch?.[0]?.results?.[0];
 if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND user_id=? AND action=? AND target=?',auditId,u.workspace_id,u.id,action,id))throw h.err(409,'Revizie modificată, dublură, limită atinsă sau sursă schimbată. Reîncarcă.');
 return h.json(returned??{id,version:create?1:b.version+1},create?201:200);
}
