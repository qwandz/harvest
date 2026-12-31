// Reads a list the way an accounting program exports it and turns it into the order the takeover needs.
// Pure functions. Nothing is guessed silently: an unclear column stays unchosen and skipped rows are counted.
import {parseTable,cellCents} from './saga-compare.js';
const fold=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
const ACCOUNT=/^\d{3,}(?:\.\w+)*$/;
// key, name, kind, required, words that fit, words that exclude, words that decide between several
const DEBIT=[/\b(debit\w*|sfd|sd)\b/,/\b(rulaj\w*|initial\w*|precedent\w*|total\w*|cumulat\w*|sume)\b/,/\b(final\w*|sfd)\b/];
const CREDIT=[/\b(credit\w*|sfc|sc)\b/,DEBIT[1],/\b(final\w*|sfc)\b/];
const CUI=/\b(cui|cif|cod fiscal|cod de identificare fiscala)\b/,CONT=[/\b(cont|simbol)\b/,/amortiz|bancar|denumire|corespondent/,/^cont( contabil)?$/];
export const PART_FIELDS=Object.freeze({
 balance:[['account','Cont','account',true,...CONT],['debit','Sold final debitor','money',true,...DEBIT],['credit','Sold final creditor','money',true,...CREDIT]],
 partners:[['account','Cont','account',true,...CONT],['cui','CUI','text',true,CUI],['name','Denumire','text',true,/\b(denumire\w*|nume\w*|partener\w*|client\w*|furnizor\w*)\b/,/\b(cod|cont)\b/,/^denumire/],['debit','Sold debitor','money',true,...DEBIT],['credit','Sold creditor','money',true,...CREDIT]],
 open:[['account','Cont','account',true,...CONT],['cui','CUI','text',true,CUI],['number','Număr document','text',true,/\b(nr|numar\w*|document\w*|factura)\b/,/\b(crt|data|tip|scaden\w*)\b/,/^(nr|numar)/],['date','Data','date',true,/\bdata\b/,/scaden/,/^data( (document\w*|factur\w*|emiter\w*))?$/],['due','Scadența','date',false,/scaden/],['amount','Suma rămasă','money',true,/\b(rest\w*|ramas\w*|neachitat\w*|sold\w*)\b/,/\binitial/,/\b(rest\w*|ramas\w*|neachitat\w*)\b/]],
 assets:[['account','Cont','account',true,...CONT],['code','Număr de inventar','text',true,/\b(inventar|cod|nr)\b/,/\b(crt|valoare|clasificare|cont|clasa)\b/,/inventar/],['name','Denumire','text',true,/\b(denumire\w*|nume)\b/,/cont/],['cost','Valoare de intrare','money',true,/\b(valoare\w*|cost\w*)\b/,/amortiz|ramas|neamortiz|fiscal/,/(intrare|inventar|achizit)/],['depreciation_account','Cont amortizare','account',false,/\bcont\b.*amortiz/],['depreciation','Amortizare cumulată','money',true,/amortiz/,/\b(cont|lunar\w*|luna|neamortiz\w*|ramas\w*|metoda|fiscal\w*)\b/,/(cumulat|total|calculat|inregistrat)/]]
});
/** Column names (two heading lines are joined) and the rows under them. */
export function readList(text){
 let rows;try{rows=parseTable(text)}catch(e){throw Error(/peste/.test(e.message)?'Lista are peste 3.000 de rânduri.':e.message)}
 const width=Math.max(...rows.map(r=>r.length)),filled=r=>r.filter(Boolean).length;
 let start=rows.findIndex(r=>filled(r)>=3&&r.some(c=>cellCents(c)!==null));if(start<0)start=1;
 // A title line above the table fills one cell; it is not a heading.
 const low=start?rows[start-1]:[],up=start>1&&filled(rows[start-2])>1?rows[start-2]:null;
 let group='';const labels=Array.from({length:width},(_,i)=>{if(up?.[i])group=up[i];return [up&&(low[i]?group:up[i]||''),low[i]].filter(Boolean).join(' ').slice(0,80)});
 return {labels,rows:rows.slice(start),width};
}
/** Remembered names win only when every one of them is found exactly once. */
export function guess(part,labels,known=null){
 const names=labels.map(fold),fields=PART_FIELDS[part],out={};
 if(known){let all=true;for(const [k] of fields){out[k]=-1;if(!known[k])continue;const at=names.flatMap((n,i)=>n===fold(known[k])?[i]:[]);if(at.length===1)out[k]=at[0];else all=false}if(all)return out}
 const used=new Set();
 for(const [k,,,,good,bad,best] of [...fields].sort((a,b)=>/amortiz/.test(b[4].source)-/amortiz/.test(a[4].source))){let at=names.flatMap((n,i)=>!used.has(i)&&good.test(n)&&!(bad&&bad.test(n))?[i]:[]);if(at.length>1&&best){const b=at.filter(i=>best.test(names[i]));if(b.length)at=b}out[k]=at.length===1?at[0]:-1;if(at.length===1)used.add(at[0])}
 return out;
}
/** True when the text already has exactly the columns the takeover expects, in order. */
export function inOrder(part,text){
 const n=PART_FIELDS[part].length,lines=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());if(!lines.length)return true;
 if(!lines.every(l=>l.split(l.includes('\t')?'\t':';').length===n))return false;
 const cells=lines[0].split(lines[0].includes('\t')?'\t':';').map(c=>c.trim().replace(/^"(.*)"$/,'$1'));if(/^\d/.test(cells[0]))return ACCOUNT.test(cells[0]);
 const at=guess(part,cells);return PART_FIELDS[part].every(([k],i)=>at[k]===-1||at[k]===i);
}
const day=v=>{const m=/^(\d{1,2})[./-](\d{1,2})[./-](20\d\d)(?:\s.*)?$/.exec(v.trim());return m?m[1]+'.'+m[2]+'.'+m[3]:v.trim().replace(/[T ]\d\d:.*$/,'')};
const plain=n=>(n<0?'-':'')+Math.floor(Math.abs(n)/100)+'.'+String(Math.abs(n)%100).padStart(2,'0');
/** Ordered text for the takeover, plus what was left out and why. */
export function convert(part,list,columns,fixed={}){
 const fields=PART_FIELDS[part],kept=[],skipped=[],folded=[],unequal=[];
 for(const [k,name,kind,must] of fields)if(must&&!(columns[k]>=0)&&!(kind==='account'&&ACCOUNT.test(fixed[k]||'')))throw Error('Alege coloana „'+name+'”.');
 const chosen=fields.map(([k])=>columns[k]).filter(i=>i>=0);if(new Set(chosen).size!==chosen.length)throw Error('O coloană este aleasă de două ori.');
 list.rows.forEach(r=>{
  const at=k=>columns[k]>=0?String(r[columns[k]]??'').trim():fixed[k]||'',account=at('account').replace(/\s/g,'');
  // Totals, class headings and repeated page headings have no account.
  if(!ACCOUNT.test(account)||columns.account<0&&!fields.some(([k,,kind])=>kind==='money'&&cellCents(at(k)))){if(r.some(Boolean))skipped.push(r.filter(Boolean).slice(0,3).join(' · ').slice(0,90));return}
  const row={account},cents={};
  for(const [k,name,kind] of fields){if(k==='account')continue;const v=at(k);
   if(kind==='money'){const c=v===''||v==='-'?0:cellCents(v);if(c===null)throw Error('Contul '+account+': „'+v.slice(0,30)+'” nu este o sumă în coloana „'+name+'”.');cents[k]=c;row[k]=plain(c)}
   else row[k]=kind==='date'?day(v):v.replace(/[\t\r\n]+/g,' ')}
  if(Object.values(cents).every(c=>!c))return;
  kept.push({row,cents});
 });
 let use=kept;
 if(part==='balance'){
  // A program often lists 401 and also 401.0001, 401.0002. Counting both would double the balance.
  const above=k=>{const out=[];for(let i=k.indexOf('.');i>0;i=k.indexOf('.',i+1))out.push(k.slice(0,i));return out},parents=new Set(kept.flatMap(x=>above(x.row.account))),sums=new Map();
  for(const x of kept)if(!parents.has(x.row.account))for(const a of above(x.row.account))sums.set(a,(sums.get(a)||0)+x.cents.debit-x.cents.credit);
  use=kept.filter(x=>{const a=x.row.account;if(!sums.has(a))return true;if(sums.get(a)===x.cents.debit-x.cents.credit){folded.push(a);return false}unequal.push(a);return true});
 }
 if(!use.length)throw Error('Nu a fost găsit niciun rând cu cont și sumă.');
 return {text:use.map(x=>fields.map(([k])=>x.row[k]).join('\t')).join('\n'),count:use.length,skipped,folded,unequal};
}
/** Names of the chosen columns, to recognise the same program next time. Null when a name is not unique. */
export function layout(part,labels,columns){
 const out={};for(const [k] of PART_FIELDS[part])if(columns[k]>=0){const n=labels[columns[k]];if(!n||labels.filter(l=>fold(l)===fold(n)).length!==1)return null;out[k]=n}
 return Object.keys(out).length?out:null;
}
export const program=s=>String(s??'').trim().replace(/\s+/g,' ').toLowerCase();
export function validLayouts(v){
 if(v===undefined)return {};if(!v||typeof v!=='object'||Array.isArray(v))return null;
 for(const [part,cols] of Object.entries(v)){if(!Object.hasOwn(PART_FIELDS,part)||!cols||typeof cols!=='object'||Array.isArray(cols))return null;const keys=PART_FIELDS[part].map(f=>f[0]);if(!Object.keys(cols).length||Object.entries(cols).some(([k,n])=>!keys.includes(k)||typeof n!=='string'||!n.trim()||n.length>80))return null}
 return v;
}
