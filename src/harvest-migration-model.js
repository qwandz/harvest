// Deterministic, local and explicitly confirmed source-schema preview only.
// The model never posts documents/payments, infers fiscal status, or turns a
// third-party supplier/customer table into a cabinet-client import.
import {normalizeAIHeader} from './harvest-ai.js';
import {inspectClientRows,normalizeClientCui,CLIENT_IMPORT_LIMIT} from './client-import.js';

export const MIGRATION_ROLES=Object.freeze(['cabinet_client','counterparty','expense','invoice','payment','unknown']);
export const MIGRATION_ROLE_LABELS=Object.freeze({cabinet_client:'Firmă administrată de cabinet',counterparty:'Partener terț',expense:'Cheltuieli · sursă',invoice:'Facturi · sursă',payment:'Plăți / încasări · sursă',unknown:'Necunoscut / nu importa'});
export const MIGRATION_FIELDS=Object.freeze({
 cabinet_client:Object.freeze(['id','name','cui','email']),
 counterparty:Object.freeze(['id','name','cui']),
 expense:Object.freeze(['id','client_ref','counterparty_ref','reference','date','amount','currency','source_status']),
 invoice:Object.freeze(['id','client_ref','counterparty_ref','number','date','amount','currency','source_status']),
 payment:Object.freeze(['id','client_ref','counterparty_ref','invoice_ref','reference','date','amount','currency','source_status']),
 unknown:Object.freeze([])
});
export const MIGRATION_FIELD_LABELS=Object.freeze({id:'ID sursă (text exact)',name:'Denumire',cui:'CUI / CIF (text)',email:'Email opțional',client_ref:'Referință firmă administrată',counterparty_ref:'Referință partener terț',invoice_ref:'Referință factură',reference:'Referință sursă',number:'Număr factură sursă',date:'Dată sursă',amount:'Valoare sursă (literală)',currency:'Monedă sursă',source_status:'Stare sursă (neinterpretată)'});
export const MIGRATION_RELATION_LABELS=Object.freeze({resolved:'Legătură exactă identificată',missing_reference:'Referință lipsă',target_unselected:'Tabel țintă neales',target_invalid:'Țintă neconfirmată sau fără ID text mapat',not_found:'Referință negăsită',ambiguous:'ID duplicat în tabelul țintă',unsupported_reference:'Referință fără text exact utilizabil',scope_unverified:'Firma nu este confirmată de ambele referințe sursă',scope_mismatch:'Referințele de firmă indică ținte diferite',unmapped:'Coloană referință nemapată'});
export const MIGRATION_PRECISION_LABELS=Object.freeze({text_exact:'Text original',text_decimal_exact:'Text zecimal exact (fără interpretare fiscală)',text_uninterpreted:'Text cu precizie / format neconfirmat',number_uncertain:'Număr reprezentat de cititor · precizia originală neconfirmată',date_typed:'Dată reprezentată de cititor',boolean_typed:'Valoare logică reprezentată de cititor',blank:'Celulă lipsă'});
const relations=Object.freeze({client_ref:'cabinet_client',counterparty_ref:'counterparty',invoice_ref:'invoice'});
const sensitive=/\b(?:cnp|c n p|npwp|ssn|iban|i b a n|password|passwd|parola|parole|passphrase|pin|token|secret|credential|credentials|credențiale|credentiale|card|cvv|cvc|telefon|telephone|phone|mobil|mobile|cont bancar|bank account|api key|apikey|cheie api|access key|private key|auth key|hash parola|passwordhash)\b/;
const financial=new Set(['expense','invoice','payment']);
const cellTypes=new Set(['text','number','date','boolean','blank']);
const currencies=new Set(['RON','EUR','USD','GBP','CHF','CAD','AUD','NZD','PLN','CZK','SEK','NOK','DKK','HUF','BGN']);
const obj=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const cleanHeader=h=>normalizeAIHeader(h);
const tableLabel=x=>cleanHeader(x).replace(/\b(?:csv|tsv|xlsx|json|txt)\s*$/,'').trim();
const sensitiveHeader=h=>sensitive.test(cleanHeader(h));
const rolePatterns={
 cabinet_client:/\b(?:firme cabinet|clienti cabinet|portofoliu cabinet|societati cabinet|entitati cabinet|cabinet clients|accounting firm clients|cabinet client portfolio|client portfolio|accounting portfolio)\b/,
 counterparty:/\b(?:parteneri|parteneri comerciali|furnizori|terti|suppliers|vendors|counterparties|trading partners|customers and suppliers)\b/,
 expense:/\b(?:cheltuieli|expenses|expense entries|expense claims|cost entries)\b/,
 invoice:/\b(?:facturi|facturi emise|facturi primite|invoices|sales invoices|purchase invoices)\b/,
 payment:/\b(?:plati|incasari|payments|payment entries|payment ledger|bank payments|cash payments)\b/
};
const hints={
 name:['denumire','denumire firma','denumire client','denumire societate','nume','nume firma','nume client','firma','societate','company name','business name','client name','customer name','name','cabinet client name','cabinet company name','legal name','counterparty name','supplier name','vendor name','partener name','denumire partener','denumire furnizor'],
 cui:['cui','cif','cui cif','cod fiscal','cod unic de inregistrare','cod identificare fiscala','cui client','cif client','cui firma','cod fiscal firma','cabinet client cui','cabinet client tax id','vat id','vat number','tax id','tax number','fiscal code','registration fiscal code'],
 email:['email','e mail','email client','adresa email','adresa e mail','email address','contact email','client email'],
 id:['id','cod intern','identificator','identificator sursa','source id','record id','internal id','row id'],
 client_ref:['cabinet client id','cabinet client ref','owner company id','owner company ref','firma id','id firma','cod firma','societate id','id societate','company id','company ref','client ref','managed firm id','managed client id'],
 counterparty_ref:['counterparty id','counterparty ref','partener id','id partener','supplier id','vendor id','furnizor id','id furnizor','buyer id','seller id','party id'],
 invoice_ref:['invoice id','invoice ref','invoice reference','invoice number','id factura','factura id','referinta factura','numar factura','nr factura'],
 reference:['reference','source reference','referinta','referinta sursa','numar document','nr document','document number','payment reference','referinta plata','expense reference'],
 number:['invoice number','numar factura','nr factura','factura numar','numar','number','document number'],
 date:['date','data','invoice date','data factura','data facturii','expense date','data cheltuiala','payment date','data platii','data plata','data document','document date'],
 amount:['amount','suma','valoare','total','total amount','valoare totala','total brut','gross amount','amount paid','suma plata','suma incasata','expense amount','invoice amount','payment amount'],
 currency:['currency','currency code','moneda','valuta','cod moneda','cod valuta','iso currency'],
 source_status:['status','state','stare','stare sursa','source status','invoice status','payment status','expense status']
};
const roleIds={cabinet_client:['cabinet client id','cabinet company id','firma id','id firma','managed client id'],counterparty:['counterparty id','supplier id','vendor id','partener id','id partener','furnizor id','id furnizor','customer id','client id'],expense:['expense id','cheltuiala id','id cheltuiala'],invoice:['invoice id','factura id','id factura'],payment:['payment id','plata id','id plata','incasare id','id incasare']};

function headerRoles(headers){
 const h=new Set(headers.map(cleanHeader));
 const any=(...names)=>names.some(n=>h.has(n));
 const roles=[];
 if(any('cabinet client name','cabinet company name')&&any('cabinet client cui','cabinet client tax id'))roles.push('cabinet_client');
 if(any('counterparty name','supplier name','vendor name','denumire furnizor','denumire partener')&&any('counterparty id','supplier id','vendor id','furnizor id','id furnizor','partener id','id partener'))roles.push('counterparty');
 if(any('expense id','cheltuiala id','id cheltuiala')&&any('expense amount','expense date','data cheltuiala'))roles.push('expense');
 // An invoice reference alone is common in payment data; only a separate
 // explicit invoice-number/date pair is distinctive evidence.
 if(any('invoice number','numar factura','nr factura')&&any('invoice date','data factura','data facturii'))roles.push('invoice');
 if(any('payment id','plata id','id plata','incasare id','id incasare')&&any('payment date','data platii','data plata','payment amount','suma plata','suma incasata'))roles.push('payment');
 return roles;
}
const emptyMapping=role=>Object.fromEntries((MIGRATION_FIELDS[role]||[]).map(k=>[k,null]));
export function suggestMigrationTable(table){
 const headers=Array.isArray(table?.headers)?table.headers:[],name=tableLabel(table?.name),roles=new Set();
 if(!headers.length||!Array.isArray(table?.rows)||!table.rows.length)return {role:null,reason:'Tabel fără rânduri sau antet observabil.',mapping:{},reasons:{}};
 const byName=Object.keys(rolePatterns).filter(r=>rolePatterns[r].test(name)),byHeader=headerRoles(headers);
 byName.forEach(r=>roles.add(r));byHeader.forEach(r=>roles.add(r));
 if(roles.size!==1)return {role:null,reason:roles.size?'Denumirea și/sau anteturile indică roluri multiple. Alege manual.':'Rolul nu este demonstrat de denumire și anteturi. O listă de clienți comerciali nu este automat portofoliul cabinetului.',mapping:{},reasons:{}};
 const role=[...roles][0],mapping=emptyMapping(role),reasons={},candidates={};
 for(const field of MIGRATION_FIELDS[role]){
  const accepted=new Set([...(hints[field]||[]),...(field==='id'?roleIds[role]||[]:[])]);
  candidates[field]=headers.flatMap((h,i)=>!sensitiveHeader(h)&&accepted.has(cleanHeader(h))?[i]:[]);
 }
 for(const field of MIGRATION_FIELDS[role]){
  const matches=candidates[field];
  if(matches.length===1&&Object.entries(candidates).every(([other,opts])=>other===field||!opts.includes(matches[0]))){mapping[field]=matches[0];reasons[field]='Antet explicit și unic.';}
  else if(matches.length)reasons[field]='Antet ambiguu sau partajat cu alt câmp. Alege manual.';
 }
 const reason=byName.includes(role)&&byHeader.includes(role)?'Denumirea tabelului și anteturile susțin acest rol. Confirmă manual.':byName.includes(role)?'Denumirea explicită a tabelului sugerează acest rol. Confirmă manual.':'Anteturile explicite sugerează acest rol. Confirmă manual.';
 return {role,reason,mapping,reasons};
}
export function validateMigrationMapping(table,config){
 const errors=[],role=config?.role;
 if(!obj(config)||!MIGRATION_ROLES.includes(role))return {valid:false,errors:['Alege explicit rolul tabelului.']};
 if(role==='unknown'){const mapped=obj(config.mapping)&&Object.values(config.mapping).some(v=>v!==null&&v!==undefined),targeted=obj(config.targets)&&Object.values(config.targets).some(Boolean);return {valid:!mapped&&!targeted,errors:mapped||targeted?['Rolul necunoscut nu acceptă mapări sau ținte.']:[]};}
 if(!Array.isArray(table?.headers)||!table.headers.length||!Array.isArray(table.rows)||!table.rows.length)return {valid:false,errors:['Tabelul nu are rânduri și antet utilizabil.']};
 const mapping=config.mapping,fields=MIGRATION_FIELDS[role];
 if(!obj(mapping)||Object.keys(mapping).some(k=>!fields.includes(k)))return {valid:false,errors:['Mapare nevalidă pentru rolul ales.']};
 const used=new Set();
 for(const field of fields){
  const i=mapping[field];
  if(i===null||i===undefined)continue;
  if(!Number.isInteger(i)||i<0||i>=table.headers.length){errors.push('Coloană nevalidă: '+MIGRATION_FIELD_LABELS[field]+'.');continue}
  if(used.has(i))errors.push('Coloanele mapate trebuie să fie distincte.');used.add(i);
  if(sensitiveHeader(table.headers[i]))errors.push('Coloană sensibilă neacceptată: '+MIGRATION_FIELD_LABELS[field]+'.');
 }
 if(!used.size)errors.push('Selectează cel puțin o coloană.');
 if(role==='cabinet_client'&&(!Number.isInteger(mapping.name)||!Number.isInteger(mapping.cui)))errors.push('Denumirea și CUI sunt obligatorii pentru firmele cabinetului.');
 if(config.targets!==undefined){
  if(!obj(config.targets)||Object.entries(config.targets).some(([k,v])=>!fields.includes(k)||!Object.hasOwn(relations,k)||v!==null&&v!==''&&(typeof v!=='string'||v.length>128)))errors.push('Ținte de relație nevalide pentru rolul ales.');
 }
 return {valid:!errors.length,errors:[...new Set(errors)]};
}
function assertTables(tables){
 if(!Array.isArray(tables)||tables.length<1||tables.length>20)throw Error('Lot de tabele invalid.');
 const ids=new Set();let total=0;
 for(const t of tables){
  if(!obj(t)||typeof t.id!=='string'||!t.id||t.id.length>128||ids.has(t.id)||!Array.isArray(t.headers)||t.headers.length>64||!Array.isArray(t.rows)||t.rows.length>500||t.rows.length&&!t.headers.length||t.headers.some(h=>typeof h!=='string'||h.length>160))throw Error('Structură tabel invalidă.');
  if(new Set(t.headers.map(cleanHeader)).size!==t.headers.length||t.headers.some(h=>!cleanHeader(h)))throw Error('Antet duplicat sau invalid.');
  ids.add(t.id);total+=t.rows.length;if(total>2000)throw Error('Lotul depășește limita de rânduri.');
  const records=new Set();
  for(const row of t.rows){
   if(!obj(row)||!Number.isInteger(row.record)||row.record<1||records.has(row.record)||!Array.isArray(row.cells)||row.cells.length!==t.headers.length||row.cells.some(c=>!obj(c)||!cellTypes.has(c.type)||typeof c.value!=='string'||c.value.length>1024||c.type==='blank'&&c.value!==''))throw Error('Structură celulă sau rând invalidă.');
   records.add(row.record);
  }
 }
}
const exactRef=cell=>cell?.type==='text'&&cell.value.trim()&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(cell.value)?cell.value:null;
const absent=cell=>!cell||cell.type==='blank'||cell.type==='text'&&!cell.value.trim();
// A signed literal source column sum is optional and only appears for
// completely exact plain-text decimals. Never parse a typed reader number,
// grouping, whitespace, exponent, or more than two fractional digits.
export function literalAmountMinor(cell){
 if(cell?.type!=='text'||typeof cell.value!=='string')return null;
 const m=cell.value.match(/^(-?)(\d{1,10})(?:[.,](\d{1,2}))?$/);if(!m)return null;
 const n=Number(m[2])*100+Number((m[3]||'').padEnd(2,'0'));return Number.isSafeInteger(n)?(m[1]&&n?-n:n):null;
}
function cellProjection(cell,field){
 let precision=cell.type==='text'?'text_exact':cell.type==='number'?'number_uncertain':cell.type==='date'?'date_typed':cell.type==='boolean'?'boolean_typed':'blank';
 if(field==='amount'&&cell.type==='text')precision=literalAmountMinor(cell)===null?'text_uninterpreted':'text_decimal_exact';
 return {value:cell.value,type:cell.type,precision};
}
const targetResult=(status,target=null,row=null)=>({status,target_table_id:target,target_row_index:row});
function amountResult(status,reason,totals=[]){
 return {amount_summary:{status,reason,totals:totals.map(t=>({currency:t.currency,amount_minor:t.minor}))},amount_totals:totals,amount_totals_reason:reason};
}
function sourceAmounts(t,config){
 if(!financial.has(config.role))return amountResult('not_applicable',null);
 if(!Number.isInteger(config.mapping.amount)||!Number.isInteger(config.mapping.currency))return amountResult('unmapped','Mapează explicit valoarea și moneda; nu se calculează sume parțiale.');
 const totals=new Map();
 for(const row of t.rows){
  const amount=literalAmountMinor(row.cells[config.mapping.amount]),currency=row.cells[config.mapping.currency];
  if(amount===null||currency?.type!=='text'||!currencies.has(currency.value))return amountResult('withheld','O valoare sau monedă lipsește, este ambiguă ori nu are precizie text confirmabilă. Suma coloanei este indisponibilă.');
  const next=(totals.get(currency.value)||0)+amount;
  if(!Number.isSafeInteger(next))return amountResult('withheld','Suma literală depășește precizia exactă disponibilă.');
  totals.set(currency.value,next);
 }
 return amountResult('available',null,[...totals].map(([currency,minor])=>({currency,minor})).sort((a,b)=>a.currency.localeCompare(b.currency)));
}
export function previewMigration(tables,configs={},existing=[],pilot=false){
 assertTables(tables);
 if(!obj(configs))throw Error('Configurația lotului este invalidă.');
 const entries=new Map(),clientRaw=[],result=[],links=Object.fromEntries(Object.keys(MIGRATION_RELATION_LABELS).map(k=>[k,0])),roles=Object.fromEntries(MIGRATION_ROLES.map(k=>[k,0]));
 for(const t of tables){
  const config=Object.hasOwn(configs,t.id)?configs[t.id]:{},validation=validateMigrationMapping(t,config),confirmed=config?.confirmed===true,valid=validation.valid,active=confirmed&&valid&&config.role!=='unknown',ids=new Map();
  if(active&&Number.isInteger(config.mapping.id))for(const row of t.rows){
   const key=exactRef(row.cells[config.mapping.id]);if(key===null)continue;
   const matches=ids.get(key)||[];matches.push(row.record);ids.set(key,matches);
  }
  entries.set(t.id,{t,config,confirmed,valid,active,ids,errors:validation.errors});
  roles[active?config.role:'unknown']++;
 }
 function relation(entry,row,field){
  const {config}=entry,target=config.targets?.[field]||null,i=config.mapping[field];
  if(!Number.isInteger(i))return targetResult('unmapped',target);
  const c=row.cells[i],key=exactRef(c);
  if(absent(c))return targetResult('missing_reference',target);
  if(key===null)return targetResult('unsupported_reference',target);
  if(!target)return targetResult('target_unselected');
  const e=entries.get(target);
  if(!e?.active||e.config.role!==relations[field]||!Number.isInteger(e.config.mapping.id))return targetResult('target_invalid',target);
  const matches=e.ids.get(key)||[];
  if(matches.length===0)return targetResult('not_found',target);
  if(matches.length>1)return targetResult('ambiguous',target);
  if(field==='invoice_ref'){
   const invoiceRow=e.t.rows.find(r=>r.record===matches[0]),fromOwner=relation(entry,row,'client_ref'),toOwner=relation(e,invoiceRow,'client_ref');
   if(fromOwner.status!=='resolved'||toOwner.status!=='resolved')return targetResult('scope_unverified',target);
   if(fromOwner.target_table_id!==toOwner.target_table_id||fromOwner.target_row_index!==toOwner.target_row_index)return targetResult('scope_mismatch',target);
  }
  return targetResult('resolved',target,matches[0]);
 }
 for(const entry of entries.values()){
  const {t,config,confirmed,valid,active,errors,ids}=entry,role=MIGRATION_ROLES.includes(config?.role)?config.role:'unknown',rows=[];
  if(active)for(const row of t.rows){
   const fields={},relationships={},issues=[];
   for(const field of MIGRATION_FIELDS[role]){
    const i=config.mapping[field];if(Number.isInteger(i))fields[field]=cellProjection(row.cells[i],field);
    if(Object.hasOwn(relations,field)){
     const rel=relation(entry,row,field);relationships[field]=rel;
     const required=field==='client_ref'||field==='invoice_ref',chosen=Number.isInteger(i)||!!config.targets?.[field];
     if(required||chosen){links[rel.status]++;if(rel.status!=='resolved')issues.push(MIGRATION_FIELD_LABELS[field]+': '+MIGRATION_RELATION_LABELS[rel.status]+'.');}
    }
   }
   if(fields.id){
    const key=exactRef(fields.id);
    if(absent(fields.id))issues.push('ID sursă lipsă.');
    else if(key===null)issues.push('ID sursă fără text exact utilizabil.');
    else if(ids.get(key)?.length>1)issues.push('ID sursă duplicat în tabel.');
   }
   if(role==='cabinet_client'){
    const typeErrors=[],name=fields.name?.type==='text'?fields.name.value:'',cui=fields.cui?.type==='text'?fields.cui.value:'';
    const email=pilot?'':fields.email?.type==='text'?fields.email.value:'';
    if(fields.name?.type!=='text')typeErrors.push('Denumirea trebuie să provină dintr-o celulă text.');
    if(fields.cui?.type!=='text')typeErrors.push('CUI trebuie să provină dintr-o celulă text exactă; nu se convertește un număr reprezentat de cititor.');
    if(!pilot&&fields.email&&!['text','blank'].includes(fields.email.type))typeErrors.push('Email trebuie să provină dintr-o celulă text.');
    clientRaw.push({table_id:t.id,index:row.record,record:row.record,input:{name,cui,email},typeErrors});
   }
   rows.push({index:row.record,record:row.record,fields,relationships,issues});
  }
  const amounts=active?sourceAmounts(t,config):amountResult('withheld','Rolul și coloanele trebuie confirmate pentru previzualizare.');
  result.push({id:t.id,file_index:t.file_index,file_name:t.file_name,name:t.name,format:t.format,row_count:t.rows.length,role,confirmed,valid,errors,rows,...amounts});
 }
 // Re-use the destination validator, then detect normalized duplicates across
 // every selected and confirmed cabinet-client table, not just one batch.
 const client_rows=[];
 for(let i=0;i<clientRaw.length;i+=CLIENT_IMPORT_LIMIT){
  const chunk=clientRaw.slice(i,i+CLIENT_IMPORT_LIMIT),checked=inspectClientRows(chunk.map(x=>x.input),existing,pilot);
  for(let j=0;j<checked.length;j++){
   const raw=chunk[j],v=checked[j];
   client_rows.push({table_id:raw.table_id,index:raw.index,record:raw.record,name:v.name,cui:v.cui,email:v.email,errors:[...new Set([...raw.typeErrors,...v.errors])]});
  }
 }
 const counts=new Map();
 for(const v of client_rows){const cui=normalizeClientCui(v.cui);if(cui)counts.set(cui,(counts.get(cui)||0)+1)}
 for(const v of client_rows)if(counts.get(normalizeClientCui(v.cui))>1&&!v.errors.includes('CUI duplicat în fișier.'))v.errors.push('CUI duplicat în fișier.');
 const eligible_clients=client_rows.filter(v=>!v.errors.length).map(({errors,...v})=>v);
 return {tables:result,client_rows,eligible_clients,summary:{recognized_tables:tables.length-roles.unknown,quarantined_tables:roles.unknown,roles,links,eligible_clients:eligible_clients.length}};
}
