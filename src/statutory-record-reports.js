// Printable accounting-register test artefacts, not statutory posting or ANAF filings.
// Pure/browser-safe: no storage, network, credentials or official status.
const MF='https://www.mfinante.gov.ro/static/10/Mfp/noutati_legislative/anexe2_3ordin2634_2015.pdf';
const ANAF170='https://static.anaf.ro/static/10/Anaf/legislatie/OMFP_170_2015.pdf';
const WATERMARK='PILOT — DATE FICTIVE — NU ESTE REGISTRU CONTABIL OFICIAL';
const sourceDate='2026-12-29';
const spec=[
 ['pfa-receipts-payments','Registrul-jurnal de încasări și plăți','14-1-1/b','single','year-or-month',ANAF170+'#page=9','Întocmit'],
 ['pfa-inventory','Registrul-inventar (partidă simplă)','14-1-2/b','single','date',ANAF170+'#page=10','Întocmit'],
 ['double-journal','Registrul-jurnal (partidă dublă)','14-1-1','double','month',MF+'#page=17','Întocmit / Verificat'],
 ['double-inventory','Registrul-inventar (partidă dublă)','14-1-2','double','date',MF+'#page=18','Întocmit / Verificat'],
 ['double-cash','Registrul de casă (lei)','14-4-7A','double','date',MF+'#page=44','Casier / Compartiment financiar-contabil'],
 ['double-trial-balance','Balanță de verificare (patru egalități)','14-6-30','double','month',MF+'#page=56','Întocmit / Conducător compartiment financiar-contabil'],
 ['double-general-ledger','Cartea mare (pe jurnale)','14-1-3','double','year-to-month',MF+'#page=19','Întocmit / Verificat'],
];
export const STATUTORY_RECORD_CATALOG=Object.freeze(spec.map(([id,title,code,regime,periodKind,sourceUrl,signers])=>Object.freeze({id,title,code,regime,periodKind,sourceUrl,signers,sourceDate})));
const MAX_ROWS=1000,MAX_BANI=1_000_000_000_000;
function fail(message){throw new Error(message)}
const own=(v,k)=>Object.hasOwn(v,k);
function exact(v,keys){return v!==null&&typeof v==='object'&&!Array.isArray(v)&&Object.getPrototypeOf(v)===Object.prototype&&Object.keys(v).length===keys.length&&keys.every(k=>own(v,k))}
function shape(v,keys,label){if(!exact(v,keys))fail('Câmpuri incorecte: '+label);return v}
function str(v,label,max=180,allowEmpty=false){if(typeof v!=='string'||v.length>max||v!==v.trim()||(!allowEmpty&&!v.length)||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(v))fail('Text nevalid: '+label);return v}
function ref(v,label){if(typeof v!=='string'||!/^DEMO-[A-Za-z0-9._:-]{1,100}$/.test(v))fail('Referința fictivă trebuie să înceapă cu DEMO-: '+label);return v}
function int(v,label,lo=0,hi=MAX_BANI){if(!Number.isSafeInteger(v)||v<lo||v>hi)fail('Număr întreg nevalid: '+label);return v}
function bani(v,label,lo=0){return int(v,label,lo,MAX_BANI)}
function add(...vals){let sum=0;for(const v of vals){sum+=v;if(!Number.isSafeInteger(sum))fail('Total depășește limita exactă.')}return sum}
function day(v){if(typeof v!=='string'||!/^20\d{2}-\d\d-\d\d$/.test(v))fail('Data trebuie să fie AAAA-LL-ZZ (2000–2099).');let d=new Date(v+'T00:00:00Z');if(!Number.isFinite(d.getTime())||d.toISOString().slice(0,10)!==v)fail('Dată calendaristică nevalidă.');return v}
const month=v=>v.slice(0,7);
function lastDay(m){const [y,n]=m.split('-').map(Number);return new Date(Date.UTC(y,n,0)).toISOString().slice(0,10)}
function isMonth(a,b){return a===month(a)+'-01'&&b===lastDay(month(a))}
function months(a,b){let result=[];let cursor=month(a);while(cursor<=month(b)){result.push(cursor);let [y,m]=cursor.split('-').map(Number);cursor=new Date(Date.UTC(y,m,1)).toISOString().slice(0,7)}return result}
function periodFor(value,kind){shape(value,['start','end'],'perioadă');const start=day(value.start),end=day(value.end);if(start>end||start<'2016-01-01'||start.slice(0,4)!==end.slice(0,4))fail('Alege aceeași perioadă calendaristică, începând cu 2016.');
 if(kind==='date'&&start!==end||kind==='month'&&!isMonth(start,end)||kind==='year-or-month'&&!isMonth(start,end)&&!(start.endsWith('-01-01')&&end.endsWith('-12-31'))||kind==='year-to-month'&&!(start.endsWith('-01-01')&&end===lastDay(month(end))))fail('Perioada nu corespunde modelului.');return {start,end}}
const datesWithin=(v,p)=>{const d=day(v);if(d<p.start||d>p.end)fail('Operațiune în afara perioadei.');return d};
const accountCode=v=>{if(typeof v!=='string'||!/^\d{1,12}(?:\.\d{1,12}){0,3}$/.test(v))fail('Simbol cont nevalid.');return v};
const seq=v=>int(v,'nr. crt.',1,1_000_000);
function numberRows(rows,p,{chronology=false}={}){const sorted=rows.slice().sort((a,b)=>a.number-b.number);let prev=0,prevDate='';for(const r of sorted){if(seq(r.number)<=prev)fail('Număr de înregistrare duplicat.');prev=r.number;if(chronology){const d=datesWithin(r.date,p);if(d<prevDate)fail('Ordine cronologică nevalidă pentru numerele registrului.');prevDate=d}}return sorted}
function money(v){const sign=v<0?'-':'';const a=Math.abs(v);return sign+Math.floor(a/100)+','+String(a%100).padStart(2,'0')}
const num=(v)=>String(v);
const row=(r,cells)=>({id:r.id,sourceRef:r.sourceRef,cells});
const summary=(label,cells)=>({label,cells});
function addTotals(rows,idx){return idx.map(i=>rows.reduce((s,r)=>add(s,r[i]),0))}
const sameSide=(d,c,label)=>{if(d>0&&c>0)fail('Sold simultan debitor și creditor: '+label)};
const signedBalance=(d,c)=>[Math.max(d-c,0),Math.max(c-d,0)];
const col=(title,money=false,group='')=>({title,money,group});
const seqCol=col('Nr. crt.');
const colsFor={
 'pfa-receipts-payments':[seqCol,col('Data operațiunii'),col('Documentul (fel, număr)'),col('Explicații'),col('Numerar',true,'Încasări'),col('Bancă',true,'Încasări'),col('Numerar',true,'Plăți'),col('Bancă',true,'Plăți')],
 'pfa-inventory':[seqCol,col('Denumirea elementelor inventariate'),col('Valoarea de inventar',true)],
 'double-journal':[seqCol,col('Data înregistrării'),col('Documentul (fel, nr., data)'),col('Explicații'),col('Debitoare',false,'Simbol conturi'),col('Creditoare',false,'Simbol conturi'),col('Debitoare',true,'Sume'),col('Creditoare',true,'Sume')],
 'double-inventory':[seqCol,col('Recapitulația elementelor inventariate'),col('Valoarea contabilă',true),col('Valoarea de inventar',true),col('Valoare (3−4)',true,'Diferențe din evaluare'),col('Cauze diferențe',false,'Diferențe din evaluare')],
 'double-cash':[seqCol,col('Nr. act casă'),col('Nr. anexe'),col('Explicații'),col('Încasări',true),col('Plăți',true)],
 'double-trial-balance':[col('Simbol conturi'),col('Denumirea conturilor'),...['Solduri inițiale','Rulajele lunii curente','Total sume','Solduri finale'].flatMap(g=>[col('Debitoare',true,g),col('Creditoare',true,g)])],
};
const BASE_FIELDS=['id','entityId','sourceRef','reviewed'];
const fields={
 'pfa-receipts-payments':['number','date','documentType','documentNumber','description','channel','direction','amountBani'],
 'pfa-inventory':['number','description','valueBani'],
 'double-journal':['number','date','documentType','documentNumber','documentDate','description','debitCode','creditCode','amountBani'],
 'double-inventory':['number','account','description','bookBani','inventoryBani','reason'],
 'double-cash':['number','cashDocumentNumber','attachmentCount','description','direction','amountBani'],
 'double-trial-balance':['account','accountName','openingDebitBani','openingCreditBani','currentDebitBani','currentCreditBani'],
 'double-general-ledger':['month','debitCorrespondence','creditBani'],
};
const opts={
 'pfa-receipts-payments':[],
 'pfa-inventory':['inventoryEvent'],
 'double-journal':[],
 'double-inventory':['inventoryEvent'],
 'double-cash':['cashAccount','openingBani','openingSourceRef'],
 'double-trial-balance':[],
 'double-general-ledger':['account','accountName','openingDebitBani','openingCreditBani','openingSourceRef'],
};
const heading=(text,n,values)=>[text,...Array(n-1-values.length).fill(''),...values.map(money)];
function pfaPayments(records,p){
 const data=numberRows(records,p,{chronology:true}).map(r=>{
  if(!['cash','bank'].includes(r.channel)||!['receipt','payment'].includes(r.direction))fail('Selectează numerar/bancă și încasare/plată.');
  const values=[0,0,0,0];values[(r.direction==='receipt'?0:2)+(r.channel==='cash'?0:1)]=bani(r.amountBani,'sumă',1);
  return {r,values,cells:[num(r.number),r.date,str(r.documentType,'fel document',60)+' / '+str(r.documentNumber,'număr document',80),str(r.description,'explicații'),...values.map(money)]}
 });
 const summaries=months(p.start,p.end).map(m=>{const matches=data.filter(i=>month(i.r.date)===m);const v=addTotals(matches.map(i=>i.values),[0,1,2,3]);return {month:m,rowCount:matches.length,...summary('Total lună selectată '+m,heading('Total lună selectată '+m,8,v))}});
 const total=addTotals(data.map(i=>i.values),[0,1,2,3]);return {rows:data.map(i=>({...row(i.r,i.cells),group:month(i.r.date)})),summaries,totals:summary('Total selecție',heading('Total selecție',8,total)),notes:['Sumele din documente sunt brute, inclusiv TVA, când este cazul; nu se calculează venituri impozabile, cheltuieli deductibile sau TVA.','Totalurile se referă numai la operațiunile furnizate. Lunile goale nu atestă lipsa activității.']}
}
function inventory(records,p,o,single){
 if(!['start','year-end','cessation','other-reviewed'].includes(o.inventoryEvent))fail('Selectează motivul inventarului.');if(single&&o.inventoryEvent==='other-reviewed')fail('Modelul pentru partidă simplă permite început, sfârșit de exercițiu sau încetare.');
 const rows=numberRows(records,p).map(r=>{
  if(single)return row(r,[num(r.number),str(r.description,'element inventariat'),money(bani(r.valueBani,'valoare de inventar'))]);
  const book=bani(r.bookBani,'valoare contabilă'),inv=bani(r.inventoryBani,'valoare de inventar');const reason=str(r.reason,'cauza diferenței',180,book===inv);return row(r,[num(r.number),accountCode(r.account)+' / '+str(r.description,'element inventariat'),money(book),money(inv),money(book-inv),reason])
 });
 return {rows,summaries:[],totals:null,notes:[single?'Valorile se preiau din documente/liste: valoarea de intrare ori valoarea rămasă de încasat/plătit. Nu deducem datorii din active.':'Diferența este coloana 3 minus coloana 4, nu o ajustare contabilă automată. Nu însumăm active/datorii/capitaluri într-un sold net.','Motiv inventar (declarat): '+({start:'Începutul activității','year-end':'Sfârșit de exercițiu',cessation:'Încetarea activității','other-reviewed':'Altă inventariere revizuită'}[o.inventoryEvent])+'. Data efectivă și documentele originale trebuie confirmate.']}
}
function journal(records,p){
 let total=0;const rows=numberRows(records,p,{chronology:true}).map(r=>{
  const debit=accountCode(r.debitCode),credit=accountCode(r.creditCode);if(debit===credit)fail('Conturile opuse trebuie să fie distincte.');
  const d=day(r.documentDate);if(d>r.date)fail('Documentul nu poate avea data după înregistrare în acest model.');
  const value=bani(r.amountBani,'sumă articol',1);total=add(total,value);return row(r,[num(r.number),r.date,str(r.documentType,'fel',60)+' / '+str(r.documentNumber,'nr.',80)+' / '+d,str(r.description,'explicații'),debit,credit,money(value),money(value)])
 });
 return {rows,summaries:[],totals:summary('Total articole selectate',heading('Total articole selectate',8,[total,total])),notes:['Articole simple, o pereche debit/credit și sumă identică; articolele compuse și storno negative nu se distribuie automat. Nu reprezintă înregistrări definitive.']}
}
function cash(records,p,o){
 const opening=bani(o.openingBani,'sold ziua precedentă');accountCode(o.cashAccount);ref(o.openingSourceRef,'sold inițial');let balance=opening,inc=0,out=0;
 const rows=numberRows(records,p).map(r=>{
  const v=bani(r.amountBani,'sumă numerar',1);if(!['receipt','payment'].includes(r.direction))fail('Selectează încasare sau plată.');
  const receipt=r.direction==='receipt';balance=add(balance,receipt?v:-v);if(balance<0)fail('Sold de casă negativ în ordinea înregistrărilor; verifică sursele.');
  if(receipt)inc=add(inc,v);else out=add(out,v);return row(r,[num(r.number),str(r.cashDocumentNumber,'nr. act casă',80),num(int(r.attachmentCount,'nr. anexe',0,9999)),str(r.description,'explicații'),money(receipt?v:0),money(receipt?0:v)])
 });
 return {rows,summaries:[],opening:{...summary('Report/Sold ziua precedentă',heading('Report/Sold ziua precedentă',6,[opening,0])),sourceRef:o.openingSourceRef},totals:summary('TOTAL zi (cu sold precedent)',heading('TOTAL zi (cu sold precedent)',6,[add(opening,inc),out])),notes:['Cont casă: '+o.cashAccount+'. Sold precedent: '+money(opening)+' lei ('+o.openingSourceRef+').','Încasări din selecție: '+money(inc)+' lei; plăți din selecție: '+money(out)+' lei. Sold rezultat din date: '+money(balance)+' lei.','Doar numerar RON, o casierie și o zi; nu presupune limite legale de numerar sau sold verificat.']}
}
function trialBalance(records){
 const seen=new Set();const data=records.map(r=>{
  const code=accountCode(r.account);if(seen.has(code))fail('Cont duplicat în balanță.');seen.add(code);
  const od=bani(r.openingDebitBani,'sold inițial debit'),oc=bani(r.openingCreditBani,'sold inițial credit');sameSide(od,oc,code);
  const md=bani(r.currentDebitBani,'rulaj curent debit'),mc=bani(r.currentCreditBani,'rulaj curent credit');const td=add(od,md),tc=add(oc,mc),[fd,fc]=signedBalance(td,tc);
  return {r,code,cells:[code,str(r.accountName,'denumire cont'),...[od,oc,md,mc,td,tc,fd,fc].map(money)],values:[od,oc,md,mc,td,tc,fd,fc]}
 }).sort((a,b)=>a.code.localeCompare(b.code,'ro',{numeric:true}));
 for(const a of seen)for(const b of seen)if(b!==a&&b.startsWith(a+'.'))fail('Nu amesteca totaluri de cont sintetic și subcont în aceeași balanță.');
 const totals=addTotals(data.map(r=>r.values),[0,1,2,3,4,5,6,7]),equalities=[0,2,4,6].map(i=>totals[i]===totals[i+1]);
 return {rows:data.map(r=>row(r.r,r.cells)),summaries:[],totals:summary('Total selecție',heading('Total selecție',10,totals)),checks:{equalities},notes:['Cele patru perechi de egalități în selecție: '+equalities.map((v,i)=>(i+1)+': '+(v?'egal':'DIFERENȚĂ')).join(' • ')+'.','Soldurile inițiale sunt solduri de la începutul lunii; total sume = sold inițial + rulaj curent, pe fiecare parte. Nu combina conturi sintetice cu analitice.','Egalitățile matematice nu dovedesc completitudinea sau corectitudinea contabilă.']}
}
function ledger(records,p,o){
 const code=accountCode(o.account),name=str(o.accountName,'denumire cont'),od=bani(o.openingDebitBani,'sold inițial debit'),oc=bani(o.openingCreditBani,'sold inițial credit');sameSide(od,oc,code);ref(o.openingSourceRef,'sold inițial');
 const expected=months(p.start,p.end),byMonth=new Map(),correspondents=new Set();
 for(const r of records){if(typeof r.month!=='string'||!expected.includes(r.month)||byMonth.has(r.month))fail('Lună absentă, duplicat sau în afara perioadei în Cartea mare.');
  if(!Array.isArray(r.debitCorrespondence)||r.debitCorrespondence.length>10)fail('Maximum 10 conturi corespondente distincte.');
  const values=new Map();for(const v of r.debitCorrespondence){shape(v,['account','bani'],'cont corespondent');const a=accountCode(v.account);if(a===code||values.has(a))fail('Cont corespondent duplicat sau identic.');values.set(a,bani(v.bani,'rulaj corespondent',1));correspondents.add(a)}
  if(correspondents.size>10)fail('Model pilot: maximum 10 conturi corespondente.');byMonth.set(r.month,{r,values,credit:bani(r.creditBani,'rulaj creditor')})
 }
 if(byMonth.size!==expected.length)fail('Completează explicit fiecare lună de la începutul anului, inclusiv lunile fără mișcare.');
 const accounts=[...correspondents].sort((a,b)=>a.localeCompare(b,'ro',{numeric:true}));let d=od,c=oc;
 const columns=[col('Lunile'),...accounts.map(a=>col(a,true,'Conturi corespondente creditoare')),col('Total rulaj debitor',true),col('Total rulaj creditor',true),col('Debitor',true,'Sold'),col('Creditor',true,'Sold')];
 const opening={...summary('La 1 ianuarie',heading('La 1 ianuarie',columns.length,[od,oc])),sourceRef:o.openingSourceRef};
 const rows=expected.map(m=>{const obj=byMonth.get(m),debit=add(...obj.values.values());d=add(d,debit);c=add(c,obj.credit);const [fd,fc]=signedBalance(d,c);return row(obj.r,[m,...accounts.map(a=>money(obj.values.get(a)||0)),money(debit),money(obj.credit),money(fd),money(fc)])});
 return {rows,columns,opening,summaries:[],totals:null,notes:['Cont '+code+' / '+name+'. Solduri declarate de la 1 ianuarie ('+o.openingSourceRef+').','Model pe jurnale cu defalcarea rulajului debitor pe conturi corespondente creditoare; rulajul creditor este preluat ca total explicit din jurnalul contului.','Este o proiecție pentru un singur cont. Lipsa unei mișcări nu validează sursele; registrul nu certifică întregul plan de conturi.']}
}
const builders={'pfa-receipts-payments':pfaPayments,'pfa-inventory':(r,p,o)=>inventory(r,p,o,true),'double-journal':journal,'double-inventory':(r,p,o)=>inventory(r,p,o,false),'double-cash':cash,'double-trial-balance':trialBalance,'double-general-ledger':ledger};
export function buildStatutoryRecordReport(input){
 const v=shape(input,['kind','pilot','entity','period','coverage','rows','options'],'raport');if(v.pilot!==true)fail('Numai date fictive în pilot.');const cfg=STATUTORY_RECORD_CATALOG.find(x=>x.id===v.kind);if(!cfg)fail('Model de registru necunoscut.');
 const e=shape(v.entity,['id','name','regime','regimeConfirmed'],'entitate');ref(e.id,'identificator entitate');str(e.name,'nume entitate',120);if(e.regime!==cfg.regime||e.regimeConfirmed!==true)fail('Confirmă explicit regimul contabil aplicabil modelului.');
 const p=periodFor(v.period,cfg.periodKind);if(!['selected','complete-declared'].includes(v.coverage))fail('Declară acoperirea datelor.');
 if(!Array.isArray(v.rows)||v.rows.length>MAX_ROWS)fail('Maximum '+MAX_ROWS+' poziții per raport.');const ids=new Set();for(const r of v.rows){shape(r,[...BASE_FIELDS,...fields[v.kind]],'poziție');ref(r.id,'poziție');if(ids.has(r.id))fail('Identificator sursă duplicat.');ids.add(r.id);if(r.entityId!==e.id||r.reviewed!==true)fail('Poziția trebuie revizuită și să aparțină entității selectate.');ref(r.sourceRef,'document justificativ')}
 shape(v.options,opts[v.kind],'opțiuni model');const built=builders[v.kind](v.rows,p,v.options);
 return {...cfg,kind:cfg.id,entity:{id:e.id,name:e.name,regime:e.regime},period:p,coverage:v.coverage,...built,columns:(built.columns||colsFor[v.kind]).map(c=>({...c})),watermark:WATERMARK,notes:[...(built.notes||[]),'Sursa modelului: publicația citată, consultată la '+sourceDate+'. Forma consolidată și aplicabilitatea trebuie reverificate de contabil înainte de utilizare reală.','Registrul este o simulare locală, fără numerotarea legală a volumelor/paginilor, semnătură, arhivare legală, postare sau depunere ANAF. Acoperirea '+(v.coverage==='selected'?'este parțială, aleasă.':'este declarată integrală, fără dovadă independentă.')]}
}
const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderCells(cells,type='td'){return cells.map((c,i)=>'<'+type+(type==='th'?' scope="col"':'')+(i>0&&/^-?\d+,\d{2}$/.test(c)?' class="number"':'')+'>'+esc(c)+'</'+type+'>').join('')}
function allRows(report){let result=[];if(report.opening)result.push({type:'summary',...report.opening});
 if(report.summaries.length){for(const s of report.summaries){result.push(...report.rows.filter(r=>r.group===s.month).map(r=>({type:'row',...r})),{type:'summary',...s})}}
 else result.push(...report.rows.map(r=>({type:'row',...r})));
 if(report.totals)result.push({type:'summary',...report.totals});return result}
const fullLabel=c=>c.group?c.group+' — '+c.title:c.title;
function header(columns){let spans=[],i=0;while(i<columns.length){const c=columns[i];if(!c.group){spans.push({group:'',count:1,title:c.title});i++;continue}let j=i+1;while(j<columns.length&&columns[j].group===c.group)j++;spans.push({group:c.group,count:j-i});i=j}const grouped=spans.some(s=>s.group);if(!grouped)return '<tr>'+renderCells(columns.map(c=>c.title),'th')+'</tr>';
 return '<tr>'+spans.map(s=>s.group?('<th scope="colgroup" colspan="'+s.count+'">'+esc(s.group)+'</th>'):('<th scope="col" rowspan="2">'+esc(s.title)+'</th>')).join('')+'</tr><tr>'+renderCells(columns.filter(c=>c.group).map(c=>c.title),'th')+'</tr>'}
export function renderStatutoryRecordHtml(input){
 const r=buildStatutoryRecordReport(input),rows=allRows(r).map(x=>'<tr'+(x.type==='summary'?' class="summary"':'')+'>'+renderCells(x.cells)+'<td>'+esc(x.sourceRef||'')+'</td></tr>').join('');
 const notes=r.notes.map(n=>'<li>'+esc(n)+'</li>').join('');
 // Isolated file with no external resources. Keep watermark in repeated table header for print.
 return '<!doctype html><html lang="ro"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; base-uri \'none\'; form-action \'none\'"><title>'+esc(r.title)+' — Pilot</title><style>@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:13px system-ui,sans-serif;color:#222;margin:20px;background:#fff}h1{font-size:22px;margin:8px 0 12px}.warning{font-weight:800;background:#f7efd3;color:#3d320b;border:2px solid #756331;padding:8px}table{border-collapse:collapse;width:100%;font-size:11px;margin:12px 0}th,td{border:1px solid #666;padding:5px;vertical-align:top;word-break:break-word}th,.summary{background:#e8eee5;text-align:left}td.number{text-align:right;white-space:nowrap}thead{display:table-header-group}tr{break-inside:avoid}li{margin:5px 0}small{overflow-wrap:anywhere}footer{border-top:1px solid #777;margin:10px 0;padding:8px}@media print{body{margin:0}.warning{background:white}th,.summary{background:white}}</style></head><body><p class="warning">'+esc(r.watermark)+'</p><h1>'+esc(r.title)+'</h1><p>Model '+esc(r.code)+' · '+esc(r.entity.name)+' · '+esc(r.entity.id)+' · '+esc(r.period.start)+' – '+esc(r.period.end)+' · Lei (RON)</p><table><thead><tr><th colspan="'+(r.columns.length+1)+'">'+esc(r.watermark)+'</th></tr>'+header([...r.columns,col('Referință sursă (pilot)')])+'</thead><tbody>'+rows+'</tbody></table><p>'+r.rows.length+' poziții revizuite, declarate fictive.</p><footer>'+esc(r.signers)+' — fără semnături (pilot)</footer><ul>'+notes+'</ul><small>Sursa publicată: '+esc(r.sourceUrl)+'</small></body></html>'
}
// Do not interpret user-supplied strings as spreadsheet formulas. Numeric columns
// are generated internally in decimal comma format; no leading "+".
function csvCell(v,numeric=false){let s=String(v);if(!numeric&&/^\s*[=+@-]/.test(s))s="'"+s;return '"'+s.replace(/"/g,'""')+'"'}
export function renderStatutoryRecordCsv(input){
 const r=buildStatutoryRecordReport(input),meta=[r.watermark,r.code,r.entity.id,r.entity.name,r.period.start,r.period.end,r.coverage,r.sourceUrl,sourceDate];
 const headers=['Stare','Cod model','Entitate ID','Entitate','De la','Până la','Acoperire','Sursa modelului','Consultare sursă','Tip poziție',...r.columns.map(fullLabel),'ID poziție','Referință sursă'];
 const lines=[headers.map(v=>csvCell(v)).join(';')];for(const x of allRows(r)){lines.push([...meta.map(v=>csvCell(v)),csvCell(x.type),...x.cells.map((v,i)=>csvCell(v,r.columns[i]?.money===true&&/^-?\d+,\d{2}$/.test(v))),csvCell(x.id||''),csvCell(x.sourceRef||'')].join(';'))}
 if(lines.length===1||r.rows.length===0){lines.push([...meta.map(v=>csvCell(v)),csvCell('fără poziții declarate'),...r.columns.map(()=>csvCell('')),csvCell(''),csvCell('')].join(';'))}
 return '\uFEFF'+lines.join('\r\n')+'\r\n';
}

export function sampleStatutoryRecordInput(kind){
 const c=STATUTORY_RECORD_CATALOG.find(x=>x.id===kind);if(!c)fail('Model necunoscut.');
 const entity={id:c.regime==='single'?'DEMO-PFA':'DEMO-SRL',name:c.regime==='single'?'PFA Fictiv – exemplu':'SRL Fictiv – exemplu',regime:c.regime,regimeConfirmed:true};
 function record(i,data){return {id:'DEMO-ROW-'+i,entityId:entity.id,sourceRef:'DEMO-DOC-'+i,reviewed:true,...data}}
 const dayPeriod={start:'2026-11-30',end:'2026-11-30'},monthPeriod={start:'2026-11-01',end:'2026-11-30'};
 let period=c.periodKind==='date'?dayPeriod:monthPeriod,options={},rows=[];
 switch(kind){
 case 'pfa-receipts-payments': rows=[record(1,{number:1,date:'2026-11-02',documentType:'Chitanță',documentNumber:'DEMO-001',description:'Încasare numerar fictivă',channel:'cash',direction:'receipt',amountBani:12345}),record(2,{number:2,date:'2026-11-03',documentType:'Extras',documentNumber:'DEMO-002',description:'Plată bancară fictivă',channel:'bank',direction:'payment',amountBani:6789})];break;
 case 'pfa-inventory': options={inventoryEvent:'cessation'};rows=[record(1,{number:1,description:'Echipament fictiv',valueBani:240000}),record(2,{number:2,description:'Creanță fictivă rămasă de încasat',valueBani:50000})];break;
 case 'double-journal':rows=[record(1,{number:1,date:'2026-11-03',documentType:'Notă',documentNumber:'DEMO-01',documentDate:'2026-11-03',description:'Operațiune fictivă revizuită',debitCode:'5311',creditCode:'4111',amountBani:25000})];break;
 case 'double-inventory':options={inventoryEvent:'other-reviewed'};rows=[record(1,{number:1,account:'371',description:'Mărfuri fictive',bookBani:200000,inventoryBani:190000,reason:'Diferență exemplificativă'}),record(2,{number:2,account:'401',description:'Datorie fictivă',bookBani:50000,inventoryBani:50000,reason:''})];break;
 case 'double-cash':options={cashAccount:'5311',openingBani:10000,openingSourceRef:'DEMO-SOLD-01'};rows=[record(1,{number:1,cashDocumentNumber:'DEMO-01',attachmentCount:1,description:'Încasare fictivă',direction:'receipt',amountBani:25000}),record(2,{number:2,cashDocumentNumber:'DEMO-02',attachmentCount:1,description:'Plată fictivă',direction:'payment',amountBani:10000})];break;
 case 'double-trial-balance':rows=[record(1,{account:'5311',accountName:'Casa în lei',openingDebitBani:10000,openingCreditBani:0,currentDebitBani:25000,currentCreditBani:0}),record(2,{account:'4111',accountName:'Clienți',openingDebitBani:0,openingCreditBani:10000,currentDebitBani:0,currentCreditBani:25000})];break;
 case 'double-general-ledger':period={start:'2026-01-01',end:'2026-02-28'};options={account:'5311',accountName:'Casa în lei',openingDebitBani:10000,openingCreditBani:0,openingSourceRef:'DEMO-DESCHIDERE'};rows=[record(1,{month:'2026-01',debitCorrespondence:[{account:'4111',bani:25000}],creditBani:0}),record(2,{month:'2026-02',debitCorrespondence:[],creditBani:10000})];break;
 }
 return {kind,pilot:true,entity,period,coverage:'selected',rows,options};
}
