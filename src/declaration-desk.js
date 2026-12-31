import {currentValidators,outdated} from './validator-versions.js';
import {readBoundedJSON} from './request-limits.js';
import {validPeriod,accountingDay} from './workflow.js';
import {controlDocumentPeriod} from './control-centre.js';
import {documentData} from './document-integrity.js';
import {cui} from './documents.js';
import {vectorForMonth,unknown} from './tax-vector.js';
import {decemberCandidate} from './declaration-dates.js';
const PAGE='https://static.anaf.ro/static/10/Anaf/Declaratii_R/';
const pad=n=>String(n).padStart(2,'0');
const next=month=>{const [y,m]=month.split('-').map(Number);return m===12?[y+1,1]:[y,m+1]};
const nominal=(month,day)=>{const [y,m]=next(month),last=new Date(Date.UTC(y,m,0)).getUTCDate();return y+'-'+pad(m)+'-'+pad(Math.min(day,last))};
export const monthsOf=(month,cadence)=>{const [y,m]=month.split('-').map(Number);return cadence==='Trimestrial'?[m-2,m-1,m].map(x=>y+'-'+pad(x)):[month]};
export const QUESTIONS=['vat','frequency','regime','staff','eu','saft'];
/** What a firm normally files for one month, from facts the accountant confirmed. Unknown facts are asked, never assumed. */
export function declarationsFor(facts,month){
 const f=k=>facts[k]?.value??unknown,m=Number(month.slice(5)),quarter=m%3===0,q=month.slice(0,4)+'-T'+Math.ceil(m/3),out=[],ask=[];
 const need=(k,why)=>{if(f(k)===unknown||facts[k]?.changed){ask.push({key:k,why});return true}return false};
 const add=(form,title,period,due,mode,note)=>{const early=due.endsWith('-12-25')&&decemberCandidate(due);out.push({form,title,period,due:early||due,due_note:early?'Termen din 25 decembrie, mutat pe ultima zi lucrătoare de până la 21 decembrie. Verifică zilele libere.':'',mode,note,url:PAGE+form.slice(1)+'.html'})};
 const vat=need('vat','Înregistrată în scopuri de TVA?')?null:f('vat')==='Înregistrare normală';
 if(vat){
  const cadence=need('frequency','Cât de des depune TVA?')?null:f('frequency');
  if(cadence&&!['Lunar','Trimestrial'].includes(cadence))ask.push({key:'frequency',why:'Perioada '+cadence+' se pregătește manual'});
  if(cadence==='Lunar'||cadence==='Trimestrial'&&quarter){
   const period=cadence==='Lunar'?month:q;
   add('D300','Decont de TVA',period,nominal(month,25),'auto','Se completează din facturile aprobate în Harvest.');
   add('D394','Livrări și achiziții în România',period,nominal(month,30),'file','Se generează în programul de contabilitate.');
  }
 }
 if(!need('eu','A avut operațiuni cu firme din UE?')&&f('eu')==='Da')add('D390','Operațiuni intracomunitare',month,nominal(month,25),'file','Doar pentru lunile în care au existat operațiuni.');
 if(!need('staff','Are salariați?')&&f('staff')==='Da')add('D112','Salarii și contribuții',month,nominal(month,25),'file','Se generează în programul de salarii. La unii angajatori perioada este trimestrială.');
 if(!need('regime','Cum se impozitează venitul?')&&quarter&&['Profit','Microîntreprindere'].includes(f('regime'))){
  if(f('regime')==='Microîntreprindere'||m!==12)add('D100',f('regime')==='Profit'?'Impozit pe profit, trimestrial':'Impozit pe veniturile microîntreprinderii',q,nominal(month,25),'file','Baza de calcul vine din balanță.');
 }
 if(!need('saft','Depune SAF-T?')&&f('saft')==='Aplicabil'){
  const cadence=vat===false?'Trimestrial':f('frequency');
  if(cadence==='Lunar'||cadence==='Trimestrial'&&quarter)add('D406','SAF-T',cadence==='Lunar'?month:q,nominal(month,31),'file','Se exportă din programul de contabilitate, după închiderea lunii.');
 }
 return {declarations:out.sort((a,b)=>a.due.localeCompare(b.due)),ask};
}
const cents=n=>Math.round(n*100),lei=c=>Math.sign(c)*Math.round(Math.abs(c)/100);
/** D300 rows from approved RON invoices. Whatever needs judgement is listed, never placed in a row. */
export function d300Draft(docs,client){
 const rows={R9:[0,0],R10:[0,0],R22:[0,0],R23:[0,0]},left=[];let deducted=0,used=0;const own=cui(client.cui);
 for(const doc of docs){
  const d=documentData(doc.data),out=reason=>left.push({id:doc.id,name:d?.number||doc.name,partner:String((cui(d?.seller?.cui)===own?d?.buyer:d?.seller)?.name||'').slice(0,120),reason});
  if(!['approved','exported'].includes(doc.status)){out('Neaprobată');continue}
  if(!d?.lines?.length||d.lines.some(l=>![l.net,l.vat,l.vatRate].every(Number.isFinite))){out('Linii incomplete');continue}
  const sale=cui(d.seller?.cui)===own;if(!sale&&cui(d.buyer?.cui)!==own){out('Altă firmă');continue}
  if(d.currency!=='RON'){out('În valută');continue}
  if(d.reverse!=='no'){out('Taxare inversă: rândurile 12 și 27');continue}
  if(d.cashVAT!=='no'){out('TVA la încasare: contează data plății');continue}
  if(!/^20\d\d-\d\d/.test(d.date||'')||d.date.slice(0,7)>doc.last){out('Dată în afara perioadei');continue}
  const odd=d.lines.find(l=>![21,11].includes(l.vatRate));if(odd){out('Cota '+odd.vatRate+'%: alt rând');continue}
  if(!sale&&d.lines.some(l=>l.deduction&&l.deduction!=='N50')){out('Fără drept de deducere');continue}
  for(const l of d.lines){const r=rows[(sale?{21:'R9',11:'R10'}:{21:'R22',11:'R23'})[l.vatRate]];r[0]+=cents(l.net);r[1]+=cents(l.vat);if(!sale)deducted+=l.deduction==='N50'?cents(l.vat)/2:cents(l.vat)}
  used++;
 }
 const fields={};for(const [k,[b,v]] of Object.entries(rows)){fields[k+'_1']=String(lei(b));fields[k+'_2']=String(lei(v))}
 fields.R28_2=String(Math.min(lei(deducted),Number(fields.R22_2)+Number(fields.R23_2)));
 return {fields,used,left};
}
const ID={address:1000,bank:50,iban:50,caen:4,surname:75,given:75,role:50,prorata:6};
const checkOf=(json,current)=>{if(!json)return null;const k=JSON.parse(json);return k.outcome==='ok'&&outdated(k.version,current)?{...k,outcome:'old'}:k};
export async function handleDeclarationDesk(req,env,u,h){
 const url=new URL(req.url),p=url.pathname;if(!['/api/declaration-desk','/api/declaration-desk/identity','/api/declaration-desk/check'].includes(p))return null;h.accountant(u);const w=u.workspace_id;
 if(p.endsWith('/identity')){
  if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
  const b=await readBoundedJSON(req,h.err,8192),c=await h.checkClient(env,u,String(b.client??''));
  h.ok(b.confirm===true&&c.cui===b.cui&&b.details&&Object.keys(b.details).length===Object.keys(ID).length&&Object.entries(ID).every(([k,n])=>typeof b.details[k]==='string'&&b.details[k].trim()&&b.details[k].length<=n&&!/[\u0000-\u001f\u007f]/.test(b.details[k])),'Completează toate datele de antet.');
  h.ok(/^\d{4}$/.test(b.details.caen)&&/^\d{1,3}(\.\d{1,2})?$/.test(b.details.prorata)&&Number(b.details.prorata)<=100&&!/[,#]/.test(b.details.bank+b.details.iban),'Verifică CAEN, pro-rata, banca și contul.');
  const details=JSON.stringify(Object.fromEntries(Object.keys(ID).map(k=>[k,b.details[k].trim()])));
  await env.DB.batch([h.sql(env,'INSERT INTO declaration_identity(client_id,workspace_id,cui,details,actor) VALUES(?,?,?,?,?) ON CONFLICT(client_id) DO UPDATE SET details=excluded.details,cui=excluded.cui,actor=excluded.actor,updated_at=CURRENT_TIMESTAMP',c.id,w,c.cui,details,u.id),h.audit(env,u,'declaration_identity.saved',c.id)]);
  return h.json({ok:true});
 }
 if(p.endsWith('/check')){
  if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
  const b=await readBoundedJSON(req,h.err,8192),c=await h.checkClient(env,u,String(b.client??'')),text=(x,n)=>typeof x==='string'&&x.length<=n&&!/[\u0000-\u0009\u000b-\u001f\u007f]/.test(x);
  h.ok(b.confirm===true&&['ok','errors'].includes(b.outcome)&&text(b.version,40)&&b.version.trim()&&text(b.findings,2000)&&(b.outcome==='ok'||b.findings.trim()),'Alege rezultatul, scrie versiunea programului și, dacă sunt erori, textul lor.');
  const r=await h.first(env,"SELECT r.id,r.declaration_doc,d.sha256 FROM declaration_work r JOIN documents d ON d.id=r.declaration_doc WHERE r.id=? AND r.workspace_id=? AND r.client_id=? AND r.revision=? AND r.state='prepared'",String(b.record??''),w,c.id,String(b.revision??''));
  if(!r)throw h.err(409,'Declarația s-a modificat. Reîncarcă ecranul.');
  try{await env.DB.batch([h.sql(env,"INSERT INTO declaration_checks(id,record_id,doc_id,sha256,tool,version,outcome,findings,actor) VALUES(?,?,?,?,'DUKIntegrator',?,?,?,?)",h.uuid(),r.id,r.declaration_doc,r.sha256,b.version.trim(),b.outcome,b.outcome==='ok'?'':b.findings.trim(),u.id),h.audit(env,u,'declaration.checked',r.id)])}
  catch(e){if(/declaration_check_guard/.test(e.message))throw h.err(409,'Fișierul s-a schimbat. Reîncarcă ecranul.');throw e}
  return h.json({ok:true},201);
 }
 if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const month=url.searchParams.get('month');h.ok(validPeriod(month),'Alege luna.');const c=await h.checkClient(env,u,url.searchParams.get('client')||'');
 const [validators,events,identity,records]=await Promise.all([
  currentValidators(env,h),
  h.all(env,'SELECT attribute,seq,starts,ends,value,evidence FROM tax_vector_events WHERE workspace_id=? AND client_id=? AND cui=? ORDER BY starts DESC,seq DESC',w,c.id,c.cui),
  h.first(env,'SELECT details FROM declaration_identity WHERE workspace_id=? AND client_id=? AND cui=?',w,c.id,c.cui),
  h.all(env,`SELECT id,form_code,report_period,variant,work_month,due_date,state,declaration_doc,index_ref,revision,(SELECT json_object('outcome',k.outcome,'version',k.version,'findings',k.findings,'at',k.created_at) FROM declaration_checks k WHERE k.record_id=declaration_work.id AND k.doc_id=declaration_work.declaration_doc ORDER BY k.rowid DESC LIMIT 1) AS check_json FROM declaration_work WHERE workspace_id=? AND client_id=? AND work_month=? ORDER BY due_date,form_code LIMIT 51`,w,c.id,month)]);
 const {facts}=vectorForMonth(events,month),{declarations,ask}=declarationsFor(facts,month);let d300=null;const d=declarations.find(x=>x.form==='D300');
 if(d){
  const months=monthsOf(month,d.period.includes('T')?'Trimestrial':'Lunar'),docs=await h.all(env,`SELECT d.id,d.name,d.kind,d.status,d.data FROM documents d WHERE d.workspace_id=? AND d.client_id=? AND d.kind IN ('invoice','z','receipt') AND d.status<>'rejected' AND (${controlDocumentPeriod('d')}) IN (SELECT value FROM json_each(?)) ORDER BY d.id LIMIT 2001`,w,c.id,JSON.stringify(months));
  if(docs.length>2000)d300={error:'Peste 2.000 de documente în perioadă. Folosește decontul din programul de contabilitate.'};
  else{const r=d300Draft(docs.filter(x=>x.kind==='invoice').map(x=>({...x,last:month})),c),count=k=>docs.filter(x=>x.kind===k).length;d300={fields:r.fields,used:r.used,left:r.left.slice(0,100),left_total:r.left.length,z:count('z'),receipts:count('receipt')}}
 }
 return h.json({validators,client:{id:c.id,name:c.name,cui:c.cui},month,today:accountingDay(),facts:Object.fromEntries(QUESTIONS.map(k=>[k,{value:facts[k].value,seq:facts[k].seq}])),ask,declarations,identity:identity?JSON.parse(identity.details):null,records:records.map(({check_json,...r})=>({...r,check:checkOf(check_json,validators[r.form_code])})),d300});
}
