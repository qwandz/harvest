// Harvest AI v1: explainable adaptive field classifier, no external AI or customer data training.
import Papa from 'papaparse';
import {normalizeClientCui,inspectClientRows,CLIENT_IMPORT_LIMIT} from './client-import.js';
export const AI_IMPORT_LIMITS=Object.freeze({bytes:2_000_000,rows:500,columns:64,tables:20,cell:1024});
export const AI_FIELDS=Object.freeze(['name','cui','email']);
export const AI_FIELD_LABELS=Object.freeze({name:'Denumire firmă',cui:'CUI / CIF',email:'Email (opțional)'});
export const AI_LEARN_LIMIT=120;
// Synthetic placeholders for a local preview, not verified company identifiers.
export const SAGA_SAMPLE_CSV='\uFEFFDenumire;Cod fiscal\r\nFirmă Test A SRL;12345678\r\nFirmă Test B PFA;RO23456789\r\n';
export const normalizeAIHeader=v=>String(v??'').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').replace(/([a-z0-9])([A-Z])/g,'$1 $2').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().slice(0,160);
const aliases={
 name:['denumire','denumire firma','denumire societate','denumire client','nume firma','nume client','nume','firma','societate','client','partener','company','company name','business name','customer','customer name','client name','legal name','name','raison sociale','companyname','numefirma','denumirefirma'],
 cui:['cui','cif','cui cif','cod fiscal','cod unic','cod unic de inregistrare','cod fiscal firma','cod inregistrare fiscala','cod identificare fiscala','cif client','cui client','vat','vat number','vat id','vat code','tax id','tax number','tax code','fiscal code','fiscal id','registration fiscal code','taxid','vatnumber'],
 email:['email','e mail','email client','adresa email','adresa e mail','mail','email address','contact email','customer email','client email','emailaddress']
};
const forbidden=/\b(?:cnp|iban|password|parola|pin|token|secret|card|telefon|phone|mobil|account|cont bancar|invoice|factura)\b/;
const emailLike=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const nameLike=v=>/\b(?:s\.?r\.?l\.?|p\.?f\.?a\.?|s\.?a\.?|i\.?i\.?|i\.?f\.?|limited|ltd|gmbh)\b/i.test(v);
const cleanValue=v=>v==null?'':typeof v==='string'?v:typeof v==='number'&&Number.isFinite(v)?(Number.isSafeInteger(v)?String(v):''):typeof v==='boolean'?String(v):v instanceof Date?'':'';
export function normalizeTable(name,header,rawRows){
 if(!Array.isArray(header)||!header.length||header.length>AI_IMPORT_LIMITS.columns||!Array.isArray(rawRows)||rawRows.length>AI_IMPORT_LIMITS.rows)throw Error('Tabelul depășește 500 de rânduri sau 64 de coloane. Exportă un lot mai mic, fără trunchiere.');
 const headers=header.map((v,i)=>{const s=typeof v==='string'?v.trim():'';if(s.length>160||/[\u0000-\u001f\u007f]/.test(s))throw Error('Antet invalid sau prea lung.');return s||'Coloana '+(i+1)});
 if(new Set(headers.map(normalizeAIHeader)).size!==headers.length||headers.some(h=>!normalizeAIHeader(h)))throw Error('Anteturile trebuie să fie distincte. Denumește coloanele duplicate înainte de import.');
 const rows=[];for(const raw of rawRows){if(!Array.isArray(raw)||raw.length>headers.length)throw Error('Rând cu structură diferită de antet.');const values=headers.map((_,i)=>cleanValue(raw[i]));if(values.some(v=>v.length>AI_IMPORT_LIMITS.cell))throw Error('Există o celulă mai lungă de 1.024 caractere. Elimină coloanele inutile.');if(values.some(v=>v.trim()))rows.push(values)}
 if(!rows.length)throw Error('Tabelul nu conține rânduri de clienți.');
 return {name:String(name??'Tabel').slice(0,120),headers,rows};
}
export function readDelimitedClients(text,filename='CSV / TSV'){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>AI_IMPORT_LIMITS.bytes)throw Error('Fișierul depășește 2 MB.');
 const parsed=Papa.parse(text.replace(/^\uFEFF/,''),{skipEmptyLines:'greedy',dynamicTyping:false,delimitersToGuess:[';',',','\t','|']});
 if(parsed.errors.length||![';',',','\t','|'].includes(parsed.meta.delimiter)||parsed.data.length<2||parsed.data.some(r=>r.length!==parsed.data[0].length))throw Error('Fișier delimitat invalid. Prima linie trebuie să conțină antetul.');
 return [normalizeTable(filename,parsed.data[0],parsed.data.slice(1))];
}
export function readJSONClients(text){
 let parsed;try{parsed=JSON.parse(text)}catch{throw Error('Fișier JSON invalid.')}
 const candidates=Array.isArray(parsed)?[['Lista JSON',parsed]]:parsed&&typeof parsed==='object'?Object.entries(parsed).filter(([,v])=>Array.isArray(v)):[];
 if(!candidates.length||candidates.length>AI_IMPORT_LIMITS.tables)throw Error('JSON: folosește o listă de obiecte sau un obiect cu cel mult 20 de liste.');
 let count=0;const result=[];for(const [name,rows] of candidates){
  if(!rows.length)continue;
  if(rows.length>AI_IMPORT_LIMITS.rows||rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)))throw Error('JSON: listele trebuie să conțină maximum 500 obiecte plate.');
  const headers=[...new Set(rows.flatMap(r=>Object.keys(r)))];
  count+=rows.length;if(count>1000)throw Error('Fișierul conține prea multe rânduri în total; exportă un lot mai mic.');
  if(headers.length>AI_IMPORT_LIMITS.columns)throw Error('JSON: prea multe coloane.');
  result.push(normalizeTable(name,headers,rows.map(r=>headers.map(h=>Object.hasOwn(r,h)?r[h]:null))));
 }
 if(!result.length)throw Error('JSON fără rânduri de importat.');return result;
}
export async function headerFingerprint(header){
 const bytes=new TextEncoder().encode('harvest-ai-header-v1:'+normalizeAIHeader(header));
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
}
// Learned header fingerprints only; the classifier never retains examples or row values.
export async function suggestClientMapping(table,learned=[]){
 const headers=table.headers,hashes=await Promise.all(headers.map(headerFingerprint));
 const remembered=new Map(learned.filter(x=>AI_FIELDS.includes(x.field)&&/^[a-f0-9]{64}$/.test(x.fingerprint)).map(x=>[x.fingerprint,x.field]));
 const scores=AI_FIELDS.map(field=>headers.map((header,i)=>{
  const h=normalizeAIHeader(header);if(forbidden.test(h))return {index:i,score:0,why:'Ignorat: câmp sensibil sau fără legătură'};
  if(remembered.has(hashes[i]))return remembered.get(hashes[i])===field?{index:i,score:120,why:'Învățat din maparea confirmată de cabinet'}:{index:i,score:0,why:''};
  if(aliases[field].includes(h))return {index:i,score:100,why:'Antet recunoscut'};
  const values=table.rows.slice(0,40).map(r=>r[i]?.trim()).filter(Boolean);
  if(!values.length)return {index:i,score:0,why:''};
  const passes=values.filter(v=>field==='cui'?normalizeClientCui(v)!==null:field==='email'?emailLike(v):nameLike(v)).length;
  const ratio=passes/values.length;
  return {index:i,score:ratio>=.9&&values.length>=2?60:0,why:ratio>=.9&&values.length>=2?'Format asemănător — verifică manual':''};
 }));
 const mapping={name:null,cui:null,email:null},reasons={};const used=new Set();
 // Resolve explicit/learned mappings before inferring from values; ties remain unset.
 for(const [threshold] of [[100],[60]])for(let f=0;f<AI_FIELDS.length;f++){
  const field=AI_FIELDS[f];if(mapping[field]!==null)continue;
  const options=scores[f].filter(x=>x.score>=threshold&&!used.has(x.index)).sort((a,b)=>b.score-a.score);
  if(options.length&&(!options[1]||options[0].score>options[1].score)){mapping[field]=options[0].index;reasons[field]=options[0].why;used.add(options[0].index)}
 }
 return {mapping,reasons,hashes};
}
export function validateMapping(mapping,headers){
 const chosen=AI_FIELDS.map(f=>mapping[f]).filter(x=>x!==null&&x!==undefined);
 return Number.isInteger(mapping.name)&&Number.isInteger(mapping.cui)&&chosen.every(x=>Number.isInteger(x)&&x>=0&&x<headers.length)&&new Set(chosen).size===chosen.length;
}
export function mappedClientRows(table,mapping,existing=[],pilot=false){
 if(!validateMapping(mapping,table.headers))throw Error('Selectează coloane diferite pentru Denumire și CUI; Email este opțional.');
 // Re-use the strict, existing import validator in independent rows, then reject whole-file duplicates.
 const raw=table.rows.map(r=>({name:r[mapping.name]??'',cui:r[mapping.cui]??'',email:pilot?'':mapping.email===null||mapping.email===undefined?'':r[mapping.email]??''}));
 const result=[];for(let i=0;i<raw.length;i+=CLIENT_IMPORT_LIMIT)for(const r of inspectClientRows(raw.slice(i,i+CLIENT_IMPORT_LIMIT),existing,pilot))result.push({...r,index:i+r.index});
 const counts=new Map();for(const row of result){const c=normalizeClientCui(row.cui);if(c)counts.set(c,(counts.get(c)||0)+1)}
 for(const r of result)if(counts.get(normalizeClientCui(r.cui))>1&&!r.errors.includes('CUI duplicat în fișier.'))r.errors.push('CUI duplicat în fișier.');
 return result;
}
export function learningHints(hashes,mapping){return AI_FIELDS.flatMap(field=>Number.isInteger(mapping[field])&&hashes[mapping[field]]?[{fingerprint:hashes[mapping[field]],field}]:[])}
