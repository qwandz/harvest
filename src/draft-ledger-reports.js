import {validPeriod,validDueDate} from './workflow.js';
import {JOURNAL_LIMITS} from './journal-drafts.js';
import {WORK_ACCOUNT_LIMIT} from './work-accounts.js';

export const DRAFT_LEDGER_LIMITS=Object.freeze({drafts:JOURNAL_LIMITS.drafts,lines_per_draft:JOURNAL_LIMITS.lines,accounts:WORK_ACCOUNT_LIMIT});
export const DRAFT_LEDGER_REASONS=Object.freeze({
 stale_source:'Documentul sursă s-a modificat, nu mai este aprobat sau a fost exportat. Arhivează ciorna și refă-o după verificare.',
 legacy_source:'Ciornă preexistentă bazată pe document, fără revizie sursă verificată. Arhivează și pregătește din nou.',
 invalid_date:'Data ciornei este nevalidă; nu poate fi atribuită unei luni.',
 invalid_identity:'Identificatorul sau revizia sursă nu este utilizabilă.',
 invalid_description:'Descrierea salvată nu este utilizabilă.',
 invalid_lines:'Pozițiile sursă nu au structura și sumele întregi exacte așteptate.',
 invalid_account:'Un cont sursă nu aparține firmei sau instantaneul salvat este nevalid.',
 unbalanced:'Debit și Credit nu sunt matematic egale în ciornă.',
 overflow:'Sumele depășesc limita de calcul exact.',
 limit:'Limita registrului de lucru a fost depășită.'
});
const uuid=x=>typeof x==='string'&&/^[a-f0-9-]{36}$/.test(x);
const clean=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max&&x.trim()===x&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(x);
const accountKey=x=>JSON.stringify([x.account_id,x.code,x.name]);
const exact=n=>Number.isSafeInteger(n);
const add=(a,b)=>{const n=a+b;if(!exact(n))throw Error('overflow');return n};
const exception=(r,reason)=>({source_id:typeof r?.id==='string'?r.id.slice(0,80):null,entry_date:typeof r?.entry_date==='string'?r.entry_date.slice(0,30):null,reason,message:DRAFT_LEDGER_REASONS[reason]});
const empty=(active_count,selected_count,valid_count,exceptions,over_limit=false)=>({active_count,selected_count,valid_count,withheld:true,over_limit,exceptions,accounts:[],totals:null,selected_account:null,activity:[]});

// shape_ok comes from SQLite's JSON type/shape checks in the same snapshot.
// JSON.parse alone would accept 1.0 or an exponent as an integer and discard
// duplicate object keys, so an unverified source row is not eligible.
function readDraft(r,scopedAccounts){
 if(r.source_state==='stale')throw Error('stale_source');
 if(r.source_state==='legacy_unverified')throw Error('legacy_source');
 if(r.source_state!==undefined&&!['manual','current'].includes(r.source_state))throw Error('stale_source');
 if(!uuid(r.id)||!uuid(r.revision))throw Error('invalid_identity');
 if(!clean(r.description,180))throw Error('invalid_description');
 if(r.shape_ok!==1||typeof r.lines!=='string')throw Error('invalid_lines');
 let lines;try{lines=JSON.parse(r.lines)}catch{throw Error('invalid_lines')}
 if(!Array.isArray(lines)||lines.length<2||lines.length>DRAFT_LEDGER_LIMITS.lines_per_draft)throw Error('invalid_lines');
 let debit=0,credit=0;
 for(const l of lines){
  if(!l||typeof l!=='object'||Array.isArray(l)||Object.keys(l).length!==6||Object.keys(l).some(k=>!['account_id','account_revision','code','name','side','amount'].includes(k))||!['debit','credit'].includes(l.side)||!exact(l.amount)||l.amount<1||l.amount>9999999999)throw Error('invalid_lines');
  if(!uuid(l.account_id)||!uuid(l.account_revision)||!scopedAccounts.has(l.account_id)||typeof l.code!=='string'||!/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(l.code)||!clean(l.name,160))throw Error('invalid_account');
  if(l.side==='debit')debit=add(debit,l.amount);else credit=add(credit,l.amount);
 }
 if(debit!==credit)throw Error('unbalanced');
 return {id:r.id,revision:r.revision,entry_date:r.entry_date,description:r.description,lines,debit,credit,document_id:uuid(r.document_id)?r.document_id:null};
}
const compareGroup=(a,b)=>a.code.localeCompare(b.code,'ro')||a.name.localeCompare(b.name,'ro')||a.account_id.localeCompare(b.account_id);
const orderDraft=(a,b)=>a.entry_date.localeCompare(b.entry_date)||a.id.localeCompare(b.id);
const otherSnapshots=(lines,side)=>{
 const groups=new Map();
 for(const l of lines)if(l.side!==side){const key=accountKey(l),v=groups.get(key)||{account_id:l.account_id,code:l.code,name:l.name,line_count:0};v.line_count++;groups.set(key,v);}
 return [...groups.values()].sort(compareGroup);
};
export function projectDraftLedger(rows,accountIds,period,selectedKey=''){
 if(!validPeriod(period)||!Array.isArray(rows)||!Array.isArray(accountIds))throw Error('Perioadă sau sursă nevalidă.');
 // Archive state is excluded even if this projection is called separately.
 const active=rows.filter(r=>r&&r.archived_at==null);
 if(active.length>DRAFT_LEDGER_LIMITS.drafts||accountIds.length>DRAFT_LEDGER_LIMITS.accounts)return empty(active.length,0,0,[exception(null,'limit')],true);
 const scopedAccounts=new Set(accountIds),drafts=[],exceptions=[];let selected_count=0;
 for(const r of active){
  if(!validDueDate(r.entry_date)){selected_count++;exceptions.push(exception(r,'invalid_date'));continue}
  if(!r.entry_date.startsWith(period+'-'))continue;
  selected_count++;
  try{drafts.push(readDraft(r,scopedAccounts))}catch(e){exceptions.push(exception(r,Object.hasOwn(DRAFT_LEDGER_REASONS,e.message)?e.message:'invalid_lines'));}
 }
 if(exceptions.length)return empty(active.length,selected_count,drafts.length,exceptions);
 const accounts=new Map(),totals={debit:0,credit:0,difference:0,lines:0,drafts:drafts.length};
 let activity=[],cumulative=0;
 try{
  for(const d of drafts.sort(orderDraft)){
   totals.debit=add(totals.debit,d.debit);totals.credit=add(totals.credit,d.credit);totals.lines=add(totals.lines,d.lines.length);
   const seen=new Set(),opposites={debit:otherSnapshots(d.lines,'debit'),credit:otherSnapshots(d.lines,'credit')};
   d.lines.forEach((l,i)=>{
    const key=accountKey(l),g=accounts.get(key)||{key,account_id:l.account_id,code:l.code,name:l.name,debit:0,credit:0,net_movement:0,line_count:0,draft_count:0};
    g[l.side]=add(g[l.side],l.amount);g.line_count++;if(!seen.has(key)){g.draft_count++;seen.add(key)}accounts.set(key,g);
    if(selectedKey&&key===selectedKey){const movement=l.side==='debit'?l.amount:-l.amount;cumulative=add(cumulative,movement);activity.push({source_id:d.id,document_id:d.document_id,source_revision:d.revision,entry_date:d.entry_date,description:d.description,line_no:i+1,account_id:l.account_id,code:l.code,name:l.name,side:l.side,amount:l.amount,movement,cumulative_movement:cumulative,opposite_accounts:opposites[l.side]});}
   });
  }
  for(const g of accounts.values())g.net_movement=add(g.debit,-g.credit);
  totals.difference=add(totals.debit,-totals.credit);
 }catch{return empty(active.length,selected_count,drafts.length,[exception(null,'overflow')]);}
 if(totals.difference!==0)return empty(active.length,selected_count,drafts.length,[exception(null,'unbalanced')]);
 return {active_count:active.length,selected_count,valid_count:drafts.length,withheld:false,over_limit:false,exceptions:[],accounts:[...accounts.values()].sort(compareGroup),totals,selected_account:selectedKey?accounts.get(selectedKey)||null:null,activity};
}
export async function handleDraftLedgerReports(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/draft-ledger-reports')return null;if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams,client=q.get('client'),period=q.get('period'),mode=q.get('mode'),account=q.get('account')||'',keys=[...q.keys()];
 h.ok(keys.every(k=>['client','period','mode','account'].includes(k)&&q.getAll(k).length===1)&&typeof client==='string'&&client.length>0&&client.length<=80&&validPeriod(period)&&['activity','balance'].includes(mode)&&account.length<=512&&(!account||mode==='activity'),'Alege firma, luna și tipul situației.');
 await h.checkClient(env,u,client);
 // Current active journal_drafts only; never join journal_draft_versions,
 // staging data or mutable account names. Invalid date records must be seen
 // even when their month cannot be inferred. One bounded SQL read snapshot.
 const r=await h.first(env,`SELECT
 (SELECT json_group_array(json_patch(json_object('id',d.id,'entry_date',d.entry_date,'description',d.description,'lines',d.lines,'revision',d.revision,'archived_at',d.archived_at,'shape_ok',
 CASE WHEN json_valid(d.lines) THEN CASE WHEN json_type(d.lines)='array' THEN CASE WHEN EXISTS(
 SELECT 1 FROM json_each(d.lines) j WHERE CASE WHEN j.type<>'object' THEN 1 ELSE json_type(j.value,'$.amount') IS NOT 'integer' OR (SELECT count(*) FROM json_each(j.value))<>6 END
 ) THEN 0 ELSE 1 END ELSE 0 END ELSE 0 END),CASE WHEN d.source_state='manual' THEN '{}' ELSE json_object('source_state',d.source_state,'document_id',d.source_document_id) END))
 FROM (SELECT id,entry_date,description,lines,revision,archived_at,source_state,source_document_id FROM journal_drafts_source_view WHERE workspace_id=? AND client_id=? AND archived_at IS NULL ORDER BY id LIMIT ${DRAFT_LEDGER_LIMITS.drafts+1}) d) AS drafts_json,
 (SELECT json_group_array(a.id) FROM (SELECT id FROM work_accounts WHERE workspace_id=? AND client_id=? ORDER BY id LIMIT ${DRAFT_LEDGER_LIMITS.accounts+1}) a) AS account_ids_json`,u.workspace_id,client,u.workspace_id,client);
 const report=projectDraftLedger(JSON.parse(r.drafts_json),JSON.parse(r.account_ids_json),period,account);
 if(account&&!report.withheld&&!report.selected_account)throw h.err(404,'Instantaneul contului nu mai este prezent în luna selectată. Reîncarcă lista.');
 return h.json({client,period,mode,currency:'RON',limits:DRAFT_LEDGER_LIMITS,...report});
}
