// Pilot RON double-entry event model. No official books, tax decisions, or I/O.
// Persistence must authenticate ownership, bind sources, serialize append with CAS,
// and independently preserve every immutable prefix. Pure replay cannot prove that
// a persisted, otherwise-valid history was not replaced or truncated.
export const NATIVE_LEDGER_LIMITS=Object.freeze({
 accounts:200,events:500,lines_per_post:20,amount_bani:9_999_999_999,state_bytes:600_000
});
export class NativeLedgerError extends Error{
 constructor(code){super(code);this.name='NativeLedgerError';this.code=code;}
}
const fail=code=>{throw new NativeLedgerError(code)};
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x)&&(Object.getPrototypeOf(x)===Object.prototype||Object.getPrototypeOf(x)===null);
const keys=(x,expected)=>object(x)&&Object.keys(x).length===expected.length&&expected.every(k=>Object.hasOwn(x,k));
const id=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$(?![\s\S])/.test(x);
const accountCode=x=>typeof x==='string'&&/^[A-Z0-9][A-Z0-9._-]{0,31}$(?![\s\S])/.test(x);
const clean=(x,max)=>typeof x==='string'&&x.length>0&&x.length<=max&&x.trim()===x&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(x);
const amount=(x,zero=false)=>Number.isSafeInteger(x)&&!Object.is(x,-0)&&x>=(zero?0:1)&&x<=NATIVE_LEDGER_LIMITS.amount_bani;
const add=(a,b)=>{const n=a+b;if(!Number.isSafeInteger(n))fail('overflow');return n};
const monthOk=x=>typeof x==='string'&&/^(?:[1-9]\d{3})-(?:0[1-9]|1[0-2])$(?![\s\S])/.test(x);
const dateOk=x=>{
 if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$(?![\s\S])/.test(x)||!monthOk(x.slice(0,7)))return false;
 const [y,m,d]=x.split('-').map(Number),leap=y%4===0&&(y%100!==0||y%400===0);
 return d>=1&&d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
};
const nextMonth=x=>{const [y,m]=x.split('-').map(Number);return m<12?x.slice(0,5)+String(m+1).padStart(2,'0'):y<9999?String(y+1)+'-01':null};
const freeze=x=>{if(x&&typeof x==='object'){for(const v of Object.values(x))freeze(v);Object.freeze(x)}return x};
const bytes=x=>new TextEncoder().encode(JSON.stringify(x)).byteLength;
const split=n=>({debit_bani:Math.max(0,n),credit_bani:Math.max(0,-n)});
const blank=()=>({debit_bani:0,credit_bani:0});
const total=(rows,field)=>rows.reduce((a,r)=>({debit_bani:add(a.debit_bani,r[field].debit_bani),credit_bani:add(a.credit_bani,r[field].credit_bani)}),blank());
function config(raw){
 if(!keys(raw,['ledger_id','firm_id','chart_revision','start_month','accounts','opening','opening_confirmed'])||
 !id(raw.ledger_id)||!id(raw.firm_id)||!id(raw.chart_revision)||!monthOk(raw.start_month)||raw.opening_confirmed!==true)fail('config');
 if(!Array.isArray(raw.accounts)||raw.accounts.length<2||raw.accounts.length>NATIVE_LEDGER_LIMITS.accounts||
 !Array.isArray(raw.opening)||raw.opening.length!==raw.accounts.length)fail('accounts');
 let byId=new Map(),codes=new Set(),accounts=[];
 for(const a of raw.accounts){
  if(!keys(a,['id','revision','code','name'])||!id(a.id)||!id(a.revision)||!accountCode(a.code)||!clean(a.name,160))fail('account');
  if(byId.has(a.id)||codes.has(a.code))fail('duplicate_account');
  const item={id:a.id,revision:a.revision,code:a.code,name:a.name};
  byId.set(a.id,item);codes.add(a.code);accounts.push(item);
 }
 let opening=[],seen=new Set(),debit=0,credit=0;
 for(const r of raw.opening){
  if(!keys(r,['account_id','account_revision','debit_bani','credit_bani'])||!byId.has(r.account_id)||
  byId.get(r.account_id).revision!==r.account_revision||!amount(r.debit_bani,true)||!amount(r.credit_bani,true)||
  (r.debit_bani>0&&r.credit_bani>0))fail('opening');
  if(seen.has(r.account_id))fail('duplicate_opening');
  seen.add(r.account_id);debit=add(debit,r.debit_bani);credit=add(credit,r.credit_bani);
  opening.push({account_id:r.account_id,account_revision:r.account_revision,debit_bani:r.debit_bani,credit_bani:r.credit_bani});
 }
 if(debit!==credit)fail('unbalanced_opening');
 return {ledger_id:raw.ledger_id,firm_id:raw.firm_id,chart_revision:raw.chart_revision,start_month:raw.start_month,accounts,opening,opening_confirmed:true};
}
function postLines(raw,accounts){
 if(!Array.isArray(raw)||raw.length<2||raw.length>NATIVE_LEDGER_LIMITS.lines_per_post)fail('lines');
 let sumD=0,sumC=0,distinct=new Set(),lines=[];
 for(const l of raw){
  if(!keys(l,['account_id','account_revision','side','amount_bani'])||!accounts.has(l.account_id)||
   accounts.get(l.account_id).revision!==l.account_revision||!['debit','credit'].includes(l.side)||!amount(l.amount_bani))fail('line');
  distinct.add(l.account_id);
  if(l.side==='debit')sumD=add(sumD,l.amount_bani);else sumC=add(sumC,l.amount_bani);
  lines.push({account_id:l.account_id,account_revision:l.account_revision,side:l.side,amount_bani:l.amount_bani});
 }
 if(distinct.size<2||sumD!==sumC)fail('unbalanced_post');
 return lines;
}
function replay(raw,extra){
 if(!keys(raw,['version','config','events'])||raw.version!==1||!Array.isArray(raw.events))fail('state');
 if(raw.events.length+(extra===undefined?0:1)>NATIVE_LEDGER_LIMITS.events)fail('event_limit');
 const c=config(raw.config),accounts=new Map(c.accounts.map(a=>[a.id,a]));
 const events=[],postings=[],closed=new Map(),usedIds=new Set(),sourceRefs=new Set(),originals=new Map(),reversed=new Set();
 let active=c.start_month,lastDate=null;
 for(const event of extra===undefined?raw.events:[...raw.events,extra]){
  if(!object(event)||!id(event.id)||usedIds.has(event.id))fail('event_id');
  if(!active)fail('period_exhausted');
  let item;
  if(event.type==='close'){
   if(!keys(event,['id','type','month','review_note'])||event.month!==active||!clean(event.review_note,240))fail('close');
   item={id:event.id,type:'close',month:event.month,review_note:event.review_note};
   closed.set(active,{id:item.id,review_note:item.review_note});active=nextMonth(active);lastDate=null;
  }else{
   if(!dateOk(event.date)||event.date.slice(0,7)!==active||lastDate!==null&&event.date<lastDate)fail('chronology');
   if(event.type==='post'){
    if(!keys(event,['id','type','date','description','source_ref','lines'])||!clean(event.description,180)||!id(event.source_ref))fail('posting');
    if(sourceRefs.has(event.source_ref))fail('duplicate_source');
    item={id:event.id,type:'post',date:event.date,description:event.description,source_ref:event.source_ref,lines:postLines(event.lines,accounts)};
    sourceRefs.add(item.source_ref);originals.set(item.id,item);postings.push({...item,sequence:events.length+1});
   }else if(event.type==='reverse'){
    if(!keys(event,['id','type','date','target_id','reason'])||!id(event.target_id)||!clean(event.reason,180))fail('reversal');
    const original=originals.get(event.target_id);
    if(!original||reversed.has(event.target_id)||event.date<original.date)fail('reversal_target');
    item={id:event.id,type:'reverse',date:event.date,target_id:event.target_id,reason:event.reason};
    const lines=original.lines.map(l=>({...l,side:l.side==='debit'?'credit':'debit'}));
    postings.push({...item,source_ref:original.source_ref,description:event.reason,sequence:events.length+1,lines});
    reversed.add(item.target_id);
   }else fail('event_type');
   lastDate=event.date;
  }
  usedIds.add(item.id);events.push(item);
 }
 const state={version:1,config:c,events};
 if(bytes(state)>NATIVE_LEDGER_LIMITS.state_bytes)fail('state_limit');
 return {state,postings,closed,active};
}
export function createNativeLedger(raw){return freeze(replay({version:1,config:raw,events:[]}).state)}
// Every accepted event produces a new frozen copy. Duplicate IDs (including
// retry IDs), sources and stale chart revisions are rejected; callers must
// perform a revision/CAS check, never accept a submitted complete state.
export function appendNativeLedger(state,event){
 if(event===undefined)fail('event_type');
 return freeze(replay(state,event).state);
}
/** Read model of recorded entries, NOT an official register/tax report. */
export function projectNativeLedger(state,month){
 const {state:{config:c,events},postings,closed,active}=replay(state);
 if(!monthOk(month)||month<c.start_month||(!closed.has(month)&&month!==active))fail('report_period');
 const rows=new Map(c.accounts.map(a=>[a.id,{account_id:a.id,account_revision:a.revision,code:a.code,name:a.name,opening:blank(),turnover:blank(),closing:blank(),activity:[]}]));
 for(const r of c.opening)rows.get(r.account_id).opening={debit_bani:r.debit_bani,credit_bani:r.credit_bani};
 for(const p of postings){
  const period=p.date.slice(0,7);
  if(period>month)break;
  for(const [i,l] of p.lines.entries()){
   const row=rows.get(l.account_id),side=l.side+'_bani';
   if(period<month){
    const net=add(add(row.opening.debit_bani,-row.opening.credit_bani),l.side==='debit'?l.amount_bani:-l.amount_bani);
    row.opening=split(net);
   }else{
    row.turnover[side]=add(row.turnover[side],l.amount_bani);
    const cumulative=add(add(row.opening.debit_bani,-row.opening.credit_bani),add(row.turnover.debit_bani,-row.turnover.credit_bani));
    row.activity.push({posting_id:p.id,sequence:p.sequence,line_no:i+1,date:p.date,type:p.type,source_ref:p.source_ref,
     description:p.description,side:l.side,amount_bani:l.amount_bani,balance_after:split(cumulative)});
   }
  }
 }
 for(const row of rows.values())row.closing=split(add(add(row.opening.debit_bani,-row.opening.credit_bani),add(row.turnover.debit_bani,-row.turnover.credit_bani)));
 const ordered=[...rows.values()].sort((a,b)=>a.code<b.code?-1:a.code>b.code?1:0),journal=postings.filter(p=>p.date.slice(0,7)===month);
 const trialBalance=ordered.map(({activity,...row})=>row);
 const totals={opening:total(trialBalance,'opening'),turnover:total(trialBalance,'turnover'),closing:total(trialBalance,'closing')};
 for(const t of Object.values(totals))if(t.debit_bani!==t.credit_bani)fail('unbalanced_projection');
 return freeze({ledger_id:c.ledger_id,firm_id:c.firm_id,chart_revision:c.chart_revision,currency:'RON',month,
  event_count:events.length,active_month:active,period_state:closed.has(month)?'closed_internal':'open',
  close:closed.get(month)||null,coverage:{opening_declared_all_chart_accounts:true,observed_postings:journal.length,
   observed_lines:journal.reduce((n,p)=>n+p.lines.length,0),externally_verified:false,statement_complete:false,
   statutory:false,scope:'recorded_events_only'},journal,general_ledger:ordered,trial_balance:trialBalance,totals});
}
