// Explicit, local arithmetic preview only. Never posts to the ledger.
// RFC 4180-inspired bounded comma CSV subset: one physical line per record,
// exact header and opaque ASCII identifiers, integer bani, no formula evaluation.
// A matched independent supplied trial balance is arithmetic agreement only;
// it cannot prove source completeness, ownership, independence or fiscal correctness.
export const LEDGER_MIGRATION_HEADERS=Object.freeze({
 opening:Object.freeze(['source','date','account','currency','debit_minor','credit_minor']),
 transactions:Object.freeze(['source','transaction_id','line_id','date','account','currency','debit_minor','credit_minor']),
 closing:Object.freeze(['source','date','account','currency','debit_minor','credit_minor'])
});
export const LEDGER_MIGRATION_LIMITS=Object.freeze({fileBytes:500000,totalBytes:1200000,rows:2000,accounts:500,amountMinor:9999999999,id:80});
const issue=(code,table,record)=>({code,...(table?{table}:{}),...(record?{record}:{})});
const bad=(code,table,record)=>{throw issue(code,table,record)};
const exactId=x=>typeof x==='string'&&/^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$(?![\s\S])/.test(x);
const exactAccount=x=>typeof x==='string'&&/^[A-Z0-9][A-Z0-9._-]{0,31}$(?![\s\S])/.test(x);
const dateOk=x=>{
 if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}$(?![\s\S])/.test(x))return false;
 const [year,month,day]=x.split('-').map(Number);
 if(year<1||month<1||month>12||day<1)return false;
 const leap=year%4===0&&(year%100!==0||year%400===0);
 return day<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][month-1];
};
const amount=x=>{
 if(!/^(?:0|[1-9][0-9]{0,9})$(?![\s\S])/.test(x))return null;
 const n=Number(x);
 return Number.isSafeInteger(n)&&n<=LEDGER_MIGRATION_LIMITS.amountMinor?n:null;
};
const add=(a,b)=>{
 const n=a+b;if(!Number.isSafeInteger(n))bad('overflow');return n;
};
const columns=(line,table,record)=>{
 // Every schema cell forbids comma/embedded newline/embedded quote. A cell
 // may be quoted exactly, but malformed or partially quoted cells are invalid.
 return line.split(',').map(cell=>{
  if(!cell.includes('"'))return cell;
  if(!/^"[^"]*"$/.test(cell))bad('csv_quotes',table,record);
  return cell.slice(1,-1);
 });
};
function parseCsv(csv,table,context){
 const headers=LEDGER_MIGRATION_HEADERS[table],lines=csv.replace(/^\uFEFF/,'').split(/\r?\n/);
 if(lines.at(-1)==='')lines.pop();
 if(lines.some(line=>/[\r\n]/.test(line)))bad('csv_line_endings',table);
 const header=columns(lines[0]||'',table,1);
 if(header.length!==headers.length||header.some((v,i)=>v!==headers[i]))bad('header',table,1);
 if(lines.length-1>LEDGER_MIGRATION_LIMITS.rows)bad('row_limit',table);
 const data=[];
 for(let i=1;i<lines.length;i++){
  const record=i+1,fields=columns(lines[i],table,record);
  if(fields.length!==headers.length)bad('width',table,record);
  const r=Object.fromEntries(headers.map((h,j)=>[h,fields[j]]));
  if(r.source!==context.source)bad('source',table,record);
  if(r.currency!==context.currency)bad('currency',table,record);
  if(!dateOk(r.date)||r.date<context.from||r.date>context.to||
   table==='opening'&&r.date!==context.from||table==='closing'&&r.date!==context.to)bad('date',table,record);
  if(!exactAccount(r.account))bad('account',table,record);
  const debit=amount(r.debit_minor),credit=amount(r.credit_minor);
  if(debit===null||credit===null||debit>0&&credit>0||table==='transactions'&&debit===0&&credit===0)bad('amount',table,record);
  const parsed={account:r.account,currency:r.currency,date:r.date,record,debit_minor:debit,credit_minor:credit};
  if(table==='transactions'){
   if(!exactId(r.transaction_id)||!exactId(r.line_id))bad('identity',table,record);
   parsed.transaction_id=r.transaction_id;parsed.line_id=r.line_id;
  }
  data.push(parsed);
 }
 if(table!=='transactions'&&!data.length)bad('missing_balance',table);
 return data;
}
function balanceMap(rows,table){
 const map=new Map();let debit=0,credit=0;
 for(const r of rows){
  if(map.has(r.account))bad('duplicate_account',table,r.record);
  map.set(r.account,r);debit=add(debit,r.debit_minor);credit=add(credit,r.credit_minor);
 }
 if(debit!==credit)bad('unbalanced_trial_balance',table);
 return map;
}
const valueFields=Object.freeze(['opening_debit_minor','opening_credit_minor','debit_minor','credit_minor','closing_debit_minor','closing_credit_minor','expected_debit_minor','expected_credit_minor','difference_minor']);
const zeroTotals=()=>Object.fromEntries(valueFields.map(k=>[k,0]));
const base=()=>({status:'invalid',withheld:true,issues:[],accounts:[],totals:null,transactions_count:0,lines_count:0,source:null,from:null,to:null,currency:null,entries:null});
export function projectLedgerMigration(input){
 let context=base();
 try{
  if(!input||typeof input!=='object'||Array.isArray(input)||Object.keys(input).length!==7||Object.keys(input).some(k=>!['opening','transactions','closing','from','to','currency','source'].includes(k)))bad('input');
  const {source,from,to,currency}=input;
  if(!exactId(source))bad('identity');
  if(!dateOk(from)||!dateOk(to)||from>to)bad('period');
  if(currency!=='RON')bad('currency');
  context={...context,source,from,to,currency};
  let totalBytes=0,totalRows=0;
  const entries={};
  for(const table of ['opening','transactions','closing']){
   const csv=input[table];
   if(typeof csv!=='string'||csv.length>LEDGER_MIGRATION_LIMITS.fileBytes)bad('file_limit',table);
   // Bound UTF-8 size before parsing. Allowed cells are ASCII; only initial
   // BOM is optionally removed. All other characters must validate by schema.
   const bytes=new TextEncoder().encode(csv).byteLength;
   totalBytes+=bytes;
   if(bytes>LEDGER_MIGRATION_LIMITS.fileBytes||totalBytes>LEDGER_MIGRATION_LIMITS.totalBytes)bad('file_limit',table);
   entries[table]=parseCsv(csv,table,context);
   totalRows+=entries[table].length;
   if(totalRows>LEDGER_MIGRATION_LIMITS.rows)bad('row_limit',table);
  }
  const opening=balanceMap(entries.opening,'opening'),closing=balanceMap(entries.closing,'closing');
  const accounts=new Set([...opening.keys(),...closing.keys(),...entries.transactions.map(r=>r.account)]);
  if(accounts.size>LEDGER_MIGRATION_LIMITS.accounts)bad('account_limit');
  for(const a of accounts){
   if(!opening.has(a))bad('missing_opening_account','opening');
   if(!closing.has(a))bad('missing_closing_account','closing');
  }
  const movements=new Map(),transactions=new Map(),lineIds=new Set();
  for(const r of entries.transactions){
   if(lineIds.has(r.line_id))bad('duplicate_line','transactions',r.record);
   lineIds.add(r.line_id);
   const t=transactions.get(r.transaction_id)||{date:r.date,debit:0,credit:0,count:0,record:r.record};
   if(t.date!==r.date)bad('transaction_date','transactions',r.record);
   t.debit=add(t.debit,r.debit_minor);t.credit=add(t.credit,r.credit_minor);t.count++;
   transactions.set(r.transaction_id,t);
   const m=movements.get(r.account)||{debit:0,credit:0};
   m.debit=add(m.debit,r.debit_minor);m.credit=add(m.credit,r.credit_minor);movements.set(r.account,m);
  }
  for(const t of transactions.values())if(t.count<2||t.debit!==t.credit)bad('unbalanced_transaction','transactions',t.record);
  const totals=zeroTotals(),rows=[],issues=[];
  for(const account of [...accounts].sort()){
   const o=opening.get(account),c=closing.get(account),m=movements.get(account)||{debit:0,credit:0};
   const expected=add(add(add(o.debit_minor,-o.credit_minor),m.debit),-m.credit);
   const actual=add(c.debit_minor,-c.credit_minor);
   const row={account,currency,opening_debit_minor:o.debit_minor,opening_credit_minor:o.credit_minor,debit_minor:m.debit,credit_minor:m.credit,closing_debit_minor:c.debit_minor,closing_credit_minor:c.credit_minor,expected_debit_minor:Math.max(0,expected),expected_credit_minor:Math.max(0,-expected),difference_minor:add(actual,-expected)};
   for(const k of valueFields)totals[k]=add(totals[k],row[k]);
   if(row.difference_minor!==0)issues.push(issue('closing_mismatch','closing',c.record));
   rows.push(row);
  }
  // The total signed difference alone is always zero for balanced input;
  // compare every account. Never infer successful migration from that sum.
  return {...context,status:issues.length?'mismatch':'matched',withheld:false,issues,accounts:rows,totals,transactions_count:transactions.size,lines_count:entries.transactions.length,entries};
 }catch(e){
  const valid=e&&typeof e==='object'&&typeof e.code==='string'&&!('stack' in e);
  return {...context,issues:[valid?e:issue('invalid')]};
 }
}
