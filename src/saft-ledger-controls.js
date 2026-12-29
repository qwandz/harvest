// Read-only arithmetic controls for the exact, already-scoped SAF-T original.
// Uses the field definitions in ANAF Ro_SAFT_Schema_v249_2025.xsd (test
// namespace). Only normal namespace, one segment, calendar-date matching
// source is eligible here. These checks are NOT XSD or official validation.
import {XMLParser} from 'fast-xml-parser';
import {SAFT_SOURCE_NAMESPACE} from './saft-source-model.js';
export const SAFT_LEDGER_LIMITS=Object.freeze({bytes:1024*1024,accounts:2000,transactions:3000,lines:6000,examples:25});
export const SAFT_LEDGER_RULES='D406-GL-2.4.9-v1';
const parser=new XMLParser({preserveOrder:true,removeNSPrefix:true,ignoreAttributes:true,parseTagValue:false,trimValues:false,processEntities:false,cdataPropName:'#cdata',commentPropName:'#comment'});
const structure=()=>{throw Error('structure')};
const children=(a,k)=>{if(!Array.isArray(a))structure();return a.filter(x=>Object.hasOwn(x,k)).map(x=>x[k])};
const maybe=(a,k)=>{const xs=children(a,k);if(xs.length>1)structure();return xs.length===1?xs[0]:null};
const one=(a,k)=>{const x=maybe(a,k);if(!x)structure();return x};
function scalar(a,k,optional=false){
 const x=maybe(a,k);if(x===null&&optional)return null;if(!Array.isArray(x)||x.length!==1||Object.keys(x[0]).length!==1||typeof x[0]['#text']!=='string')structure();
 const s=x[0]['#text'];if(s.length>128||s.includes('&'))structure();return s;
}
function accountId(a,k){const s=scalar(a,k);if(!s||s!==s.trim()||[...s].length>70||/[\u0000-\u001f\u007f]/.test(s))structure();return s}
function monetary(s){
 const v=typeof s==='string'?s.trim():'';
 // XSD monetaryType: max 18 digits, fractionDigits 2. Canonical bounded
 // decimal subset; no rounding, exponent, floating point or absent zeros.
 const m=/^([+-]?)([0-9]{1,18})(?:\.([0-9]{1,2}))?$/.exec(v);if(!m||m[2].length+(m[3]?.length||0)>18)structure();
 return (m[1]==='-'?-1n:1n)*(BigInt(m[2])*100n+BigInt((m[3]||'').padEnd(2,'0')));
}
function count(s){const v=typeof s==='string'?s.trim():'';if(!/^\d{1,12}$/.test(v))structure();return BigInt(v)}
function choice(a,d,c,amount){const dr=maybe(a,d),cr=maybe(a,c);if((dr===null)===(cr===null))structure();return dr!==null?{side:'debit',value:amount(dr,d)}:{side:'credit',value:amount(cr,c)}}
function balance(a,d,c){const v=choice(a,d,c,(_x,k)=>monetary(scalar(a,k)));return v.side==='debit'?v.value:-v.value}
const money=n=>{const a=n<0n?-n:n;return (n<0n?'-':'')+(a/100n)+'.'+String(a%100n).padStart(2,'0')};
const compare=(declared,actual)=>declared===null?{declared:null,calculated:money(actual),difference:null,match:null}:{declared:money(declared),calculated:money(actual),difference:money(actual-declared),match:declared===actual};
const date=v=>{if(!/^20\d{2}-\d{2}-\d{2}$/.test(v))structure();const d=new Date(v+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)structure();return v};
const closed=(reason)=>({version:SAFT_LEDGER_RULES,status:'not_calculated',reason});
/** Caller MUST use inspectSaftSource on these exact bytes before calling. */
export function inspectSaftLedgerControls(bytes,metadataResult){
 const m=metadataResult?.metadata;
 if(!(bytes instanceof Uint8Array)||bytes.byteLength<1||bytes.byteLength>SAFT_LEDGER_LIMITS.bytes)return closed('local_size_limit');
 if(metadataResult?.namespace!==SAFT_SOURCE_NAMESPACE||metadataResult.company_match!==true||metadataResult.period_match!==true||metadataResult.period_comparison_basis!=='calendar_dates'||m?.audit_file_country!=='RO'||m?.segment_index!==1||m?.total_segments!==1||m?.sections?.MasterFiles!==1||m?.sections?.GeneralLedgerEntries!==1||!m?.default_currency)return closed('scope_unconfirmed');
 try{
  const xml=new TextDecoder('utf-8',{fatal:true}).decode(bytes),root=one(parser.parse(xml),'AuditFile'),masters=one(root,'MasterFiles'),gl=one(root,'GeneralLedgerEntries');
  const accounts=children(one(masters,'GeneralLedgerAccounts'),'Account'),byId=new Map();
  if(accounts.length>SAFT_LEDGER_LIMITS.accounts)return closed('local_record_limit');
  let openNet=0n,closeNet=0n,d=0n,c=0n,transactionCount=0,lineCount=0,outside=0,unbalanced=0,unmapped=0;const badTransactions=[],missingLines=[];
  for(const [i,a] of accounts.entries()){
   const id=accountId(a,'AccountID');if(byId.has(id))structure();
   const opening=balance(a,'OpeningDebitBalance','OpeningCreditBalance'),closing=balance(a,'ClosingDebitBalance','ClosingCreditBalance');
   byId.set(id,{ordinal:i+1,opening,closing,net:0n});openNet+=opening;closeNet+=closing;
  }
  const journals=children(gl,'Journal');
  for(const [j,journal] of journals.entries()){
   const transactions=children(journal,'Transaction');if(!transactions.length)structure();
   for(const [t,transaction] of transactions.entries()){
    if(++transactionCount>SAFT_LEDGER_LIMITS.transactions)return closed('local_record_limit');
    const posting=date(scalar(transaction,'GLPostingDate'));let td=0n,tc=0n;
    if(posting<m.period.start_date||posting>m.period.end_date)outside++;
    const lines=children(transaction,'TransactionLine');if(!lines.length)structure();
    for(const [l,line] of lines.entries()){
     if(++lineCount>SAFT_LEDGER_LIMITS.lines)return closed('local_record_limit');
     const id=accountId(line,'AccountID'),x=choice(line,'DebitAmount','CreditAmount',a=>monetary(scalar(a,'Amount'))),record=byId.get(id);
     if(x.side==='debit'){td+=x.value;d+=x.value}else{tc+=x.value;c+=x.value}
     if(record)record.net+=x.side==='debit'?x.value:-x.value;
     else{unmapped++;if(missingLines.length<SAFT_LEDGER_LIMITS.examples)missingLines.push({journal:j+1,transaction:t+1,line:l+1})}
    }
    if(td!==tc){unbalanced++;if(badTransactions.length<SAFT_LEDGER_LIMITS.examples)badTransactions.push({journal:j+1,transaction:t+1,difference:money(td-tc)})}
   }
  }
  const rawCount=scalar(gl,'NumberOfEntries',true),declaredCount=rawCount===null?null:count(rawCount);
  const rawD=scalar(gl,'TotalDebit',true),rawC=scalar(gl,'TotalCredit',true),declaredDebit=rawD===null?null:monetary(rawD),declaredCredit=rawC===null?null:monetary(rawC);
  let different=0;const badAccounts=[];
  for(const a of byId.values()){const diff=a.opening+a.net-a.closing;if(diff!==0n){different++;if(badAccounts.length<SAFT_LEDGER_LIMITS.examples)badAccounts.push({account:a.ordinal,difference:money(diff)})}}
  // Do not claim full report completeness or legal validity. Counts are of
  // nodes actually present; optional absent control values remain null.
  return {version:SAFT_LEDGER_RULES,status:'calculated',currency:m.default_currency,accounts:accounts.length,journals:journals.length,transactions:transactionCount,lines:lineCount,
   entry_count:{declared:declaredCount===null?null:String(declaredCount),calculated:transactionCount,match:declaredCount===null?null:declaredCount===BigInt(transactionCount)},
   total_debit:compare(declaredDebit,d),total_credit:compare(declaredCredit,c),journal_net:money(d-c),
   opening_net:money(openNet),closing_net:money(closeNet),balance_difference:money(openNet+d-c-closeNet),
   unbalanced_transactions:unbalanced,out_of_period_transactions:outside,unmapped_lines:unmapped,account_differences:different,
   examples:{transactions:badTransactions,unmapped_lines:missingLines,accounts:badAccounts}};
 }catch{return closed('ambiguous_or_unsupported_structure')}
}
