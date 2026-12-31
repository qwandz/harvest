// Reads the text report written by ANAF's D406 validator (DUKIntegrator) and finds every reported place in the XML file.
// Report shape observed with D406Validator J2.2.18: "E: Section (n) sectiune Child (n)" followed by one or more message lines.
export const VALIDATOR_VERSION='J2.2.18',REPORT_BYTES=2_000_000,REPORT_ERRORS=2000;
const PART=/^([A-Za-z]+) \((\d+)\)$/;
export function parseReport(text){
 const lines=String(text??'').replace(/^\ufeff/,'').split(/\r?\n/).map(x=>x.trimEnd()).filter(x=>x.trim());
 if(!lines.length)throw Error('Raportul este gol.');
 if(lines.length===1&&/^ok$/i.test(lines[0].trim()))return {ok:true,items:[],truncated:false};
 const items=[];let place=null,truncated=false;
 for(const l of lines){
  const h=/^([A-Z]):\s*(.+)$/.exec(l);
  if(h){const parts=h[2].split(/ sectiune /).map(x=>PART.exec(x.trim()));place={level:h[1]==='A'?'warning':'error',at:h[2].trim(),path:parts.every(Boolean)?parts.map(m=>[m[1],Number(m[2])]):null};continue}
  if(!place)throw Error('Acesta nu este raportul validatorului ANAF pentru D406.');
  if(items.length>=REPORT_ERRORS){truncated=true;break}
  items.push({level:/^\s*aten[tț]ionare/i.test(l)?'warning':place.level,at:place.at,path:place.path,message:l.trim().slice(0,400)});
 }
 if(!items.length)throw Error('Acesta nu este raportul validatorului ANAF pentru D406.');
 return {ok:false,items,truncated};
}
const TAG=/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w.:-]*)(?:\s+[\w.:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*\s*(\/?)>/g;
const NAMES={TransactionID:'nota',InvoiceNo:'factura',PaymentRefNo:'plata',AssetID:'activul',ProductCode:'produsul',CustomerID:'clientul',SupplierID:'furnizorul',MovementReference:'mișcarea',AccountID:'contul',TaxCode:'codul de taxă'};
const OWNER={Transaction:'TransactionID',Invoice:'InvoiceNo',Payment:'PaymentRefNo',Asset:'AssetID',Product:'ProductCode',Customer:'CustomerID',Supplier:'SupplierID',StockMovement:'MovementReference',Account:'AccountID',TaxCodeDetails:'TaxCode'};
/** Adds line and record name to each item; a place that does not exist means the report belongs to another file. */
export function locateReport(xml,report){
 const wanted=new Map();for(const i of report.items)if(i.path)wanted.set(i.path.map(([n,k])=>n+k).join('/'),null);
 if(wanted.size){
  const stack=[];let m,last=0,line=1,pos=0,left=wanted.size;TAG.lastIndex=0;const open=[];
  while((m=TAG.exec(xml))){
   if(!m[2])continue;const local=m[2].slice(m[2].indexOf(':')+1);
   if(m[1]){const top=stack.pop(),owner=stack.at(-1);if(owner&&OWNER[owner.local]===local&&!owner.id)owner.id=xml.slice(last,m.index).trim().slice(0,80);if(top?.hits)open.push(top);if(!left&&!stack.some(s=>s.hits||s.waiting))break;continue}
   last=TAG.lastIndex;const up=stack.at(-1),n=up?(up.kids[local]=(up.kids[local]||0)+1):1,key=stack.length<1?'':stack.length===1?local+n:up.key+'/'+local+n;
   if(wanted.has(key)&&!wanted.get(key)){for(let p=xml.indexOf('\n',pos);p>=0&&p<m.index;p=xml.indexOf('\n',p+1)){line++;pos=p+1}
    const owners=stack.filter(s=>OWNER[s.local]);if(OWNER[local])owners.push(null);for(const o of owners)if(o)o.waiting=true;wanted.set(key,{line,owners,self:local});left--}
   const frame={local,key,kids:{},id:''},hit=wanted.get(key);if(hit&&hit.self===local&&OWNER[local]&&hit.owners.includes(null)){hit.owners[hit.owners.indexOf(null)]=frame;frame.waiting=true}
   if(!m[3])stack.push(frame);
  }
 }
 let unplaced=0;
 const items=report.items.map(i=>{const hit=i.path&&wanted.get(i.path.map(([n,k])=>n+k).join('/'));if(!hit){unplaced++;return {...i,line:null,record:''}}const o=hit.owners.filter(Boolean).filter(x=>x.id).at(-1);return {...i,line:hit.line,record:o?NAMES[OWNER[o.local]]+' '+o.id:''}});
 return {...report,items,unplaced};
}
/** The same mistake keeps its identity when rows move between two files. */
export const reportKey=i=>i.at.replace(/ \(\d+\)/g,'')+'|'+i.message;
export function compareRuns(now,before){
 const count=l=>{const m=new Map();for(const i of l)m.set(i.key,(m.get(i.key)||0)+1);return m},a=count(now),b=count(before);let fixed=0,fresh=0,left=0;
 for(const [k,n] of b){const x=a.get(k)||0;left+=Math.min(n,x);fixed+=Math.max(0,n-x)}for(const [k,n] of a)fresh+=Math.max(0,n-(b.get(k)||0));return {fixed,left,fresh};
}
/** Parts of the same report not yet accepted by ANAF's validator; the newest check of each part counts. */
export function openParts(runs,r){
 const same=runs.filter(x=>x.report===r.report&&x.starts===r.starts&&x.ends===r.ends&&x.segments===r.segments),out=[];
 for(let n=1;n<=Math.min(r.segments,500);n++)if(same.find(x=>x.segment===n)?.outcome!=='ok')out.push(n);return out;
}
