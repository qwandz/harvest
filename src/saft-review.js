// Checks a D406 file in the browser: which report it is, which sections it must hold, whether its codes and balances agree.
// Sections per report type: ANAF, RO_SAFT_SchemaDefCod_05.02.2026.xlsx; element names: Ro_SAFT_Schema_v249_2025.xsd.
// This is not ANAF's validator and never says that a file is valid.
export const REVIEW_BYTES=120_000_000,EXAMPLES=20;
const NS=['mfp:anaf:dgti:d406:declaratie:v1','mfp:anaf:dgti:d406t:declaratie:v1'];
export const REPORTS=Object.freeze({
 L:['periodic','Raportare lunară'],T:['periodic','Raportare trimestrială'],A:['assets','Active, raportare anuală'],C:['stocks','Stocuri, la cererea ANAF'],
 NL:['special','Raportare lunară, nerezidenți sau fără scop patrimonial'],NT:['special','Raportare trimestrială, nerezidenți']});
const M='MasterFiles/',D='SourceDocuments/';
// path, name, record element, reports that carry data, false when the empty tag may be left out
export const SECTIONS=Object.freeze([
 [M+'GeneralLedgerAccounts','Conturi contabile','Account','periodic stocks assets'],
 [M+'Customers','Clienți','Customer','periodic'],[M+'Suppliers','Furnizori','Supplier','periodic'],
 [M+'TaxTable','Coduri de taxe','TaxTableEntry','periodic stocks special'],[M+'UOMTable','Unități de măsură','UOMTableEntry','periodic stocks special'],
 [M+'AnalysisTypeTable','Tipuri de analiză','AnalysisTypeTableEntry','periodic stocks assets'],
 [M+'MovementTypeTable','Tipuri de mișcări','MovementTypeTableEntry','stocks'],[M+'Products','Produse','Product','periodic stocks special'],
 [M+'PhysicalStock','Stocuri','PhysicalStockEntry','stocks',false],[M+'Owners','Proprietari','Owner','stocks'],[M+'Assets','Active','Asset','assets'],
 ['GeneralLedgerEntries','Registrul jurnal','Journal','periodic'],
 [D+'SalesInvoices','Facturi de vânzare','Invoice','periodic special'],[D+'PurchaseInvoices','Facturi de achiziție','Invoice','periodic special'],[D+'Payments','Plăți','Payment','periodic'],
 [D+'MovementOfGoods','Mișcări de bunuri','StockMovement','stocks'],[D+'AssetTransactions','Tranzacții cu active','AssetTransaction','assets',false]]);
const RECORDS=new Set(['Account','Customer','Supplier','TaxTableEntry','TaxCodeDetails','UOMTableEntry','AnalysisTypeTableEntry','MovementTypeTableEntry','Product','PhysicalStockEntry','Owner','Asset','Valuation','Journal','Transaction','TransactionLine','TaxInformation','Invoice','InvoiceLine','Payment','PaymentLine','StockMovement','StockMovementLine','AssetTransaction']);
const decode=s=>s.includes('&')?s.replace(/&(?:amp|lt|gt|quot|apos|#(\d{1,7})|#x([\da-f]{1,6}));/gi,(m,d,x)=>{const n=d?Number(d):x?parseInt(x,16):0;return n?(n<=0x10ffff?String.fromCodePoint(n):m):({'&amp;':'&','&lt;':'<','&gt;':'>','&quot;':'"','&apos;':"'"})[m.toLowerCase()]??m}):s;
/** Exact hundredths. Null when the text is not an amount with at most two decimals. */
export function hundredths(v){const m=/^([+-]?)(\d{1,18})(?:\.(\d{1,2})0*)?$/.exec(String(v??'').trim());if(!m)return null;const n=Number(m[2])*100+Number((m[3]||'').padEnd(2,'0'));return n<=Number.MAX_SAFE_INTEGER?(m[1]==='-'&&n?-n:n):null}
const quantity=v=>/^[+-]?\d{1,15}(\.\d{1,10})?$/.test(String(v??'').trim())?Number(v):null;
const TAG=/<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<(\/?)([A-Za-z_][\w.:-]*)((?:\s+[\w.:-]+\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/g;
/** One pass, no tree: leaf texts go to the nearest record, each record is handed over when it closes. */
function walk(xml,{open,leaf,record}){
 const names=[],recs=[{f:{}}];let last=0,text='',parentHasChild=false,m,root=null;TAG.lastIndex=0;
 while((m=TAG.exec(xml))){
  const between=xml.slice(last,m.index);if(between.includes('<'))throw Error('Fișierul XML este incomplet sau deteriorat.');
  text+=decode(between);last=TAG.lastIndex;
  if(m[0].startsWith('<!--')||m[0].startsWith('<?'))continue;
  if(m[1]!==undefined){text+=m[1];continue}
  const local=m[3].slice(m[3].indexOf(':')+1);
  if(m[2]){
   if(names.at(-1)!==local)throw Error('Fișierul XML este incomplet sau deteriorat.');
   const path=names.join('/');if(!parentHasChild)leaf(path,local,text.trim(),recs.at(-1));
   if(recs.length>1&&recs.at(-1).path===path){const r=recs.pop();record(r,recs)}
   names.pop();text='';parentHasChild=true;continue;
  }
  if(!names.length){if(root)throw Error('Fișierul XML are mai multe rădăcini.');const pre=m[3].includes(':')?m[3].split(':')[0]:'',ns=new RegExp('\\sxmlns'+(pre?':'+pre:'')+'\\s*=\\s*["\']([^"\']*)').exec(m[4]);root={local,ns:ns?.[1]??''};if(local!=='AuditFile'||!NS.includes(root.ns))throw Error('Acesta nu este un fișier D406 (SAF-T).')}
  names.push(local);if(names.length>40)throw Error('Fișierul XML are o structură neașteptată.');
  const path=names.join('/');open(path,local);text='';parentHasChild=false;
  if(RECORDS.has(local))recs.push({path,local,at:m.index,f:{}});
  if(m[5]){leaf(path,local,'',recs.at(-1));if(recs.length>1&&recs.at(-1).path===path)record(recs.pop(),recs);names.pop();parentHasChild=true}
 }
 if(!root||names.length||xml.slice(last).trim())throw Error('Fișierul XML este incomplet sau deteriorat.');
 return root;
}
const taxId=v=>{const m=/^(?:RO\s*)?(\d{2,12})$/i.exec(String(v??'').trim());return m?m[1].replace(/^0+/,''):null};
const lastDay=(y,m)=>y+'-'+String(m).padStart(2,'0')+'-'+String(new Date(Date.UTC(y,m,0)).getUTCDate()).padStart(2,'0');
/** Everything the screen needs, from the text of one file. */
export function reviewSaft(xml,{cui=null}={}){
 if(typeof xml!=='string'||!xml.trim())throw Error('Fișierul este gol.');
 if(/<!(DOCTYPE|ENTITY)/i.test(xml))throw Error('Fișierul conține definiții nepermise.');
 const header={},counts=new Map(),tags=new Set(),accounts=new Map(),customers=new Set(),suppliers=new Set(),products=new Set(),uoms=new Set(),taxes=new Set(),movements=new Set(),owners=new Set(),assets=new Map(),use=new Map(),found=new Map(),declared={},sums={d:0,c:0};
 const stock={openQ:0,closeQ:0,factor:true,rows:0,lines:0},sectionOf=new Map(SECTIONS.map(s=>['AuditFile/'+s[0]+'/'+s[2],s[0]]));const totalled=new Set();let transactions=0,cursor=0,line=1;
 const lineAt=i=>{if(i<cursor){cursor=0;line=1}for(let n=xml.indexOf('\n',cursor);n>=0&&n<i;n=xml.indexOf('\n',n+1)){line++;cursor=n+1}return line};
 const hit=(id,rec,what)=>{const x=found.get(id)||{count:0,examples:[]};x.count++;if(x.examples.length<EXAMPLES)x.examples.push({at:rec?.at??0,what:String(what??'').slice(0,120)});found.set(id,x)};
 // Codes may be declared after they are used, so references are settled at the end.
 const refer=(kind,code,rec,what)=>{if(!code)return;const k=kind+'|'+code,x=use.get(k);if(x)x.count++;else use.set(k,{kind,code,count:1,at:rec.at,what})};
 const amount=(rec,key,problem='amounts')=>{const v=rec.f[key];if(v===undefined)return null;const n=hundredths(v);if(n===null)hit(problem,rec,key.split('/')[0]+' '+v);return n};
 const net=(rec,a,b)=>{const d=amount(rec,a),c=amount(rec,b);if(rec.f[a]===undefined&&rec.f[b]===undefined)hit('amounts',rec,'Sold lipsă');return (d??0)-(c??0)};
 const unique=(set,code,rec,what)=>{if(!code)return hit('ids',rec,what+' fără cod');if(set.has(code))hit('ids',rec,what+' repetat: '+code)};
 const root=walk(xml,{
  open(path,local){if(/^(NumberOf|Total)/.test(local)&&path.split('/').length===4)totalled.add(path.slice(10,-local.length-1));const s=sectionOf.get(path);if(s)counts.set(s,(counts.get(s)||0)+1);if(path.split('/').length<=3)tags.add(path.slice(10))},
  leaf(path,local,text,rec){
   if(path.startsWith('AuditFile/Header/'))header[path.slice(17)]??=text;
   else if(rec.path)rec.f[path.slice(rec.path.length+1)]??=text;
   else declared[path.slice(10)]=text;
  },
  record(r,recs){const f=r.f,up=recs.at(-1);
   switch(r.local){
   case'Account':{const id=f.AccountID;unique(accounts,id,r,'Cont');if(id&&!accounts.has(id))accounts.set(id,{at:r.at,open:net(r,'OpeningDebitBalance','OpeningCreditBalance'),close:net(r,'ClosingDebitBalance','ClosingCreditBalance'),d:0,c:0});break}
   case'Customer':case'Supplier':{const set=r.local==='Customer'?customers:suppliers,id=f[r.local+'ID'],k=id&&id+'|'+(f.AccountID||'');if(k&&set.has(k))hit('ids',r,(r.local==='Customer'?'Client':'Furnizor')+' repetat pe același cont: '+id);if(!id)hit('ids',r,'Partener fără cod');else{set.add(id);set.add(k)}refer('account',f.AccountID,r,'partener');break}
   case'TaxCodeDetails':(up.codes??=[]).push(f.TaxCode);break;
   case'TaxTableEntry':for(const c of r.codes||[])taxes.add(f.TaxType+'/'+c);break;
   case'UOMTableEntry':unique(uoms,f.UnitOfMeasure,r,'Unitate de măsură');uoms.add(f.UnitOfMeasure);break;
   case'MovementTypeTableEntry':unique(movements,f.MovementType,r,'Tip de mișcare');movements.add(f.MovementType);break;
   case'Product':unique(products,f.ProductCode,r,'Produs');products.add(f.ProductCode);refer('uom',f.UOMBase,r,'produs');break;
   case'Owner':if(f.OwnerID)owners.add(f.OwnerID);break;
   case'PhysicalStockEntry':{stock.rows++;refer('product',f.ProductCode,r,'stoc');if(f.OwnerID!=='0')refer('owner',f.OwnerID,r,'stoc');refer('uom',f.UOMPhysicalStock,r,'stoc');
    const o=quantity(f.OpeningStockQuantity),c=quantity(f.ClosingStockQuantity);if(o===null||c===null)hit('amounts',r,'Cantitate de stoc');else{stock.openQ+=o;stock.closeQ+=c;if(o<0||c<0)hit('negative_stock',r,f.ProductCode)}
    if(Number(f.UOMToUOMBaseConversionFactor)!==1)stock.factor=false;amount(r,'OpeningStockValue');amount(r,'ClosingStockValue');break}
   case'Valuation':{const v=k=>amount(r,k),cost=v('AcquisitionAndProductionCostsEnd'),worn=v('AccumulatedDepreciation'),book=v('BookValueEnd');for(const k of ['AcquisitionAndProductionCostsBegin','BookValueBegin','DepreciationForPeriod'])v(k);
    if([cost,worn,book].every(x=>x!==null)&&cost-worn!==book)hit('asset_value',r,(up.f.AssetID||'activ')+' · diferență '+((cost-worn-book)/100).toFixed(2));up.valued=true;break}
   case'Asset':unique(assets,f.AssetID,r,'Activ');if(f.AssetID)assets.set(f.AssetID,r.at);if(!r.valued)hit('asset_value',r,(f.AssetID||'activ')+' · fără evaluare');refer('account',f.AccountID,r,'activ');break;
   case'AssetTransaction':refer('asset',f.AssetID,r,'tranzacție');inPeriod(f.AssetTransactionDate,r);break;
   case'TaxInformation':if(!/^0+$/.test(f.TaxCode||'')||!/^0+$/.test(f.TaxType||''))refer('tax',(f.TaxType||'')+'/'+(f.TaxCode||''),r,'linie');break;
   case'TransactionLine':{refer('account',f.AccountID,r,'notă');if(f.CustomerID!=='0')refer('customer',f.CustomerID,r,'notă');if(f.SupplierID!=='0')refer('supplier',f.SupplierID,r,'notă');
    const d=amount(r,'DebitAmount/Amount'),c=amount(r,'CreditAmount/Amount');if((f['DebitAmount/Amount']===undefined)===(f['CreditAmount/Amount']===undefined))hit('amounts',r,'Linie fără o singură sumă, debit sau credit');
    up.d=(up.d||0)+(d||0);up.c=(up.c||0)+(c||0);sums.d+=d||0;sums.c+=c||0;(up.moves??=[]).push([f.AccountID,d||0,c||0]);break}
   case'Transaction':{transactions++;if((r.d||0)!==(r.c||0))hit('unbalanced',r,(f.TransactionID||'notă')+' · diferență '+(((r.d||0)-(r.c||0))/100).toFixed(2));inPeriod(f.GLPostingDate,r);
    for(const [id,d,c] of r.moves||[]){const a=accounts.get(id);if(a){a.d+=d;a.c+=c}}break}
   case'InvoiceLine':refer('account',f.AccountID,r,'factură');refer('product',f.ProductCode,r,'factură');refer('uom',f.InvoiceUOM,r,'factură');break;
   case'Invoice':if(r.path.includes('/SalesInvoices/')){if(f['CustomerInfo/CustomerID']!=='0')refer('customer',f['CustomerInfo/CustomerID'],r,'factură')}else if(f['SupplierInfo/SupplierID']!=='0')refer('supplier',f['SupplierInfo/SupplierID'],r,'factură');break;
   case'PaymentLine':refer('account',f.AccountID,r,'plată');if(f.CustomerID!=='0')refer('customer',f.CustomerID,r,'plată');if(f.SupplierID!=='0')refer('supplier',f.SupplierID,r,'plată');break;
   case'StockMovementLine':stock.lines++;refer('product',f.ProductCode,r,'mișcare');refer('uom',f.UnitOfMeasure,r,'mișcare');refer('account',f.AccountID,r,'mișcare');if(Number(f.UOMToUOMPhysicalStockConversionFactor)!==1)stock.factor=false;if(quantity(f.Quantity)===null)hit('amounts',r,'Cantitate mișcată');break;
   case'StockMovement':refer('movement',f.MovementType,r,'mișcare');inPeriod(f.MovementDate,r);break;
   }}
 });
 function inPeriod(date,rec){const p=period();if(!p)return;if(!/^20\d\d-\d\d-\d\d$/.test(date||'')||date<p.start||date>p.end)hit('dates',rec,date||'fără dată')}
 function period(){
  if(header.__p!==undefined)return header.__p;const g=k=>header['SelectionCriteria/'+k];let p=null;
  if(/^20\d\d-\d\d-\d\d$/.test(g('SelectionStartDate')||'')&&/^20\d\d-\d\d-\d\d$/.test(g('SelectionEndDate')||''))p={start:g('SelectionStartDate'),end:g('SelectionEndDate')};
  else{const [a,ay,b,by]=['PeriodStart','PeriodStartYear','PeriodEnd','PeriodEndYear'].map(k=>Number(g(k)));if([a,b].every(n=>n>=1&&n<=12)&&[ay,by].every(n=>n>=2020&&n<2100))p={start:ay+'-'+String(a).padStart(2,'0')+'-01',end:lastDay(by,b)}}
  if(p&&p.start>p.end)p=null;Object.defineProperty(header,'__p',{value:p,enumerable:false});return p;
 }
 const sets={account:accounts,customer:customers,supplier:suppliers,product:products,uom:uoms,tax:taxes,movement:movements,owner:owners,asset:assets};
 const type=String(header.HeaderComment||'').trim().toUpperCase(),report=Object.hasOwn(REPORTS,type)?type:null,scope=report?REPORTS[report][0]:null,segments=Number(header.TotalSegmentsInsequence)||null,p=period();
 for(const u of use.values())if(!sets[u.kind].has(u.code)){const x=found.get('missing_'+u.kind)||{count:0,examples:[]};x.count+=u.count;if(x.examples.length<EXAMPLES)x.examples.push({at:u.at,what:u.code.slice(0,80)+' · '+u.what});found.set('missing_'+u.kind,x)}
 let open=0,close=0;for(const [id,a] of accounts){open+=a.open;close+=a.close;if(scope==='periodic'&&a.open+a.d-a.c!==a.close)hit('account_balance',a,id+' · diferență '+((a.open+a.d-a.c-a.close)/100).toFixed(2))}
 const problems=[],add=(id,level,title,x)=>problems.push({id,level,title,count:x?.count??1,examples:(x?.examples||[]).map(e=>({line:lineAt(e.at),what:e.what}))});
 // Header
 if(root.ns===NS[1])add('test','check','Fișierul folosește formatul de test, nu cel de depunere.');
 if(!report)add('report','bad','Nu scrie ce fel de raport este. În antet, HeaderComment trebuie să fie L, T, A, C, NL sau NT.');
 const company=taxId(header['Company/RegistrationNumber']),own=taxId(cui);
 if(cui!==null){if(!company||!own)add('company','check','CUI-ul din fișier nu poate fi comparat cu firma aleasă.');else if(company!==own)add('company','bad','Fișierul este al altei firme: CUI '+company+'.')}
 if(!p)add('period','bad','Perioada raportului lipsește sau este greșită.');
 else{const [y,m]=p.start.split('-').map(Number),months={L:1,NL:1,T:3,NT:3}[report];
  if(months&&(p.start!==y+'-'+String(m).padStart(2,'0')+'-01'||p.end!==lastDay(y,m+months-1)||months===3&&m%3!==1))add('period','check','Perioada '+p.start+' – '+p.end+' nu este '+(months===1?'o lună întreagă.':'un trimestru întreg.'))}
 if(!segments||!(Number(header.SegmentIndex)>=1&&Number(header.SegmentIndex)<=segments))add('segment','bad','Numerotarea părților raportului lipsește sau este greșită.');
 else if(segments>1)add('segment','check','Aceasta este partea '+header.SegmentIndex+' din '+segments+'. Verifică pe rând toate părțile; una singură nu arată raportul întreg.');
 // Sections: a present tag is never enough for a green mark.
 const sections=SECTIONS.map(([path,label,,due,mustExist=true])=>{
  const records=counts.get(path)||0,tag=tags.has(path),wanted=!!scope&&due.split(' ').includes(scope);
  const state=!scope?'unknown':!records&&totalled.has(path)?'only_totals':wanted?(records?'ok':tag?'empty':'missing'):records?'extra':!tag&&mustExist?'no_tag':'not_due';
  return {path,label,records,wanted,state};
 });
 const LABEL={account:'Conturi folosite, dar nedeclarate',customer:'Clienți folosiți, dar nedeclarați',supplier:'Furnizori folosiți, dar nedeclarați',product:'Produse folosite, dar nedeclarate',uom:'Unități de măsură nedeclarate',tax:'Coduri de taxe nedeclarate',movement:'Tipuri de mișcări nedeclarate',owner:'Proprietari nedeclarați',asset:'Tranzacții cu active nedeclarate'};
 for(const [k,label] of Object.entries(LABEL))if(found.has('missing_'+k))add('missing_'+k,['account','customer','supplier','asset'].includes(k)?'bad':'check',label,found.get('missing_'+k));
 for(const [id,level,title] of [['ids','bad','Coduri lipsă sau repetate'],['amounts','bad','Sume lipsă sau scrise greșit'],['unbalanced','bad','Note cu debit diferit de credit'],['account_balance','bad','Conturi la care sold inițial + rulaj nu dă soldul final'],['dates','check','Înregistrări cu data în afara perioadei'],['asset_value','check','Active la care cost minus amortizare nu dă valoarea rămasă'],['negative_stock','check','Stocuri negative']])if(found.has(id))add(id,level,title,found.get(id));
 const same=(path,actual,label)=>{const v=declared[path];if(v===undefined||v==='')return;const n=/Debit|Credit/.test(path)?hundredths(v):Number(v);if(n!==actual)add('total_'+path,'bad',label+': fișierul declară '+v+', numărate '+(/Debit|Credit/.test(path)?(actual/100).toFixed(2):actual)+'.')};
 same('GeneralLedgerEntries/NumberOfEntries',transactions,'Număr de note');same('GeneralLedgerEntries/TotalDebit',sums.d,'Total debit');same('GeneralLedgerEntries/TotalCredit',sums.c,'Total credit');
 for(const [s,l] of [['SalesInvoices','Facturi de vânzare'],['PurchaseInvoices','Facturi de achiziție'],['Payments','Plăți']])same(D+s+'/NumberOfEntries',counts.get(D+s)||0,l);
 same(D+'MovementOfGoods/NumberOfMovementLines',stock.lines,'Linii de mișcări');same(D+'AssetTransactions/NumberOfAssetTransactions',counts.get(D+'AssetTransactions')||0,'Tranzacții cu active');
 if(scope==='periodic'&&accounts.size){if(open)add('open_net','bad','Soldurile inițiale nu sunt echilibrate: diferență '+(open/100).toFixed(2)+'.');if(close)add('close_net','bad','Soldurile finale nu sunt echilibrate: diferență '+(close/100).toFixed(2)+'.')}
 let stockCheck=null;
 if(scope==='stocks'&&stock.rows){const i=quantity(declared[D+'MovementOfGoods/TotalQuantityReceived']),o=quantity(declared[D+'MovementOfGoods/TotalQuantityIssued']);
  if(i===null||o===null||!stock.factor)stockCheck='unknown';else if(Math.abs(stock.openQ+i-o-stock.closeQ)>1e-6){stockCheck='different';add('stock_quantity','bad','Stoc inițial + intrări − ieșiri nu dă stocul final: diferență '+Number((stock.openQ+i-o-stock.closeQ).toFixed(6))+'.')}else stockCheck='ok';
  if(stockCheck==='unknown')add('stock_quantity','check','Cantitățile nu pot fi verificate pe total: lipsesc totalurile sau se folosesc unități diferite.')}
 for(const s of sections){if(s.state==='only_totals')add('section_'+s.path,'bad',s.label+': are totaluri, dar nicio înregistrare. Validatorul ANAF cere o etichetă complet goală.');if(s.state==='missing'||s.state==='no_tag')add('section_'+s.path,'bad',s.state==='missing'?s.label+': secțiunea lipsește.':s.label+': lipsește eticheta goală cerută de schemă.');if(s.state==='empty')add('section_'+s.path,'check',s.label+': secțiune goală. Confirmă că firma nu are astfel de date.');if(s.state==='extra')add('section_'+s.path,'check',s.label+': are date, deși nu face parte din acest raport.')}
 problems.sort((a,b)=>(a.level==='bad'?0:1)-(b.level==='bad'?0:1));
 return {report,label:report?REPORTS[report][1]:'Tip de raport neprecizat',scope,company,period:p,version:header.AuditFileVersion||'',segment:Number(header.SegmentIndex)||null,segments,sections,problems,bad:problems.filter(x=>x.level==='bad').length,check:problems.filter(x=>x.level==='check').length,
  totals:{transactions,debit:sums.d,credit:sums.c,accounts:accounts.size},stockCheck,accounts:[...accounts].map(([id,a])=>({id,open:a.open,close:a.close,d:a.d,c:a.c}))};
}
export const BALANCE_COLUMNS=Object.freeze([['account','Cont',true],['openD','Sold inițial debitor',false],['openC','Sold inițial creditor',false],['moveD','Rulaj debitor al perioadei',false],['moveC','Rulaj creditor al perioadei',false],['closeD','Sold final debitor',true],['closeC','Sold final creditor',true]]);
const fold=s=>String(s??'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
export function guessBalance(head){
 const h=head.map(fold),used=new Set(),pick=(a,b)=>{const i=h.findIndex((x,n)=>!used.has(n)&&a.test(x)&&b.test(x));if(i>=0)used.add(i);return i},d=/deb|(^|[\s_])d$/,c=/cred|(^|[\s_])c$/;
 return {account:pick(/^(cont|simbol)/,/./),openD:pick(/init/,d),openC:pick(/init/,c),moveD:pick(/rulaj/,d),moveC:pick(/rulaj/,c),closeD:pick(/final/,d),closeC:pick(/final/,c)};
}
/** The accountant's own trial balance against the file, account by account. A parent account is compared with the sum of its analytic accounts. */
export function compareBalance(review,rows,cols,cents){
 const has=k=>cols[k]>=0,file=new Map(review.accounts.map(a=>[a.id,a])),covered=new Set(),out=[],seen=new Set();let same=0,skipped=0;
 if(!BALANCE_COLUMNS.every(([k,,must])=>!must||has(k)))throw Error('Alege coloanele: cont, sold final debitor și sold final creditor.');
 const under=(id,p)=>id.startsWith(p+'.')||id.startsWith(p+'-')||id.startsWith(p+' ');
 for(const r of rows){
  const id=String(r[cols.account]??'').trim();if(!/^\d/.test(id)){skipped++;continue}
  if(seen.has(id)){out.push({account:id,what:'Apare de două ori în balanță.'});continue}seen.add(id);
  const n=k=>{if(!has(k))return 0;const raw=String(r[cols[k]]??'').trim();if(!raw)return 0;const v=cents(raw);if(v===null)throw Error('Sumă necitită la contul '+id+': '+raw.slice(0,30));return v};
  const found=file.has(id)?[file.get(id)]:review.accounts.filter(a=>under(a.id,id)),mine={open:n('openD')-n('openC'),d:n('moveD'),c:n('moveC'),close:n('closeD')-n('closeC')};
  if(!found.length){if(mine.open||mine.d||mine.c||mine.close)out.push({account:id,what:'Este în balanță, dar lipsește din fișier.'});else same++;continue}
  for(const a of found)covered.add(a.id);
  const sum=k=>found.reduce((t,a)=>t+a[k],0),diff=[];
  for(const [k,label,on] of [['open','sold inițial',has('openD')&&has('openC')],['d','rulaj debitor',has('moveD')],['c','rulaj creditor',has('moveC')],['close','sold final',true]])if(on&&sum(k)!==mine[k])diff.push(label+': balanță '+(mine[k]/100).toFixed(2)+', fișier '+(sum(k)/100).toFixed(2));
  if(diff.length)out.push({account:id,what:diff.join(' · ')});else same++;
 }
 if(!seen.size)throw Error('Nu am găsit niciun cont în coloana aleasă.');
 for(const a of review.accounts)if(!covered.has(a.id)&&(a.open||a.d||a.c||a.close)&&![...seen].some(p=>under(a.id,p)))out.push({account:a.id,what:'Este în fișier, dar lipsește din balanță.'});
 return {same,differences:out,skipped,partial:!(has('openD')&&has('openC')&&has('moveD')&&has('moveC'))};
}
