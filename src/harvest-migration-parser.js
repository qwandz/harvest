// Local-only, bounded accounting export intake. This parser never executes
// SQL, backup scripts, workbook formulas or external connections.
import Papa from 'papaparse';
import {normalizeAIHeader} from './harvest-ai.js';
import {preflightSpreadsheet} from './harvest-ai-files.js';

export const MIGRATION_LIMITS=Object.freeze({bytes:6_000_000,fileBytes:2_000_000,files:8,tables:20,rows:2000,rowsPerTable:500,columns:64,cell:1024});
const fail=message=>{throw new Error(message)};
const unsafeLabel=/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/;
const label=(value,max,kind)=>{if(typeof value!=='string'||!value.trim()||value.length>max||unsafeLabel.test(value))fail(kind+' invalid sau prea lung.');return value;};
const flatText=v=>typeof v==='string';
const empty=v=>v==null||typeof v==='string'&&!v.trim();
const rowBlank=row=>Array.isArray(row)&&row.every(empty);
const hasOwn=(o,k)=>Object.hasOwn(o,k);

// Keep string data as decoded; no trim, rounding, locale conversion, guessed
// decimal/date or loss of leading zeroes. Numeric/date cell types are explicit
// because their displayed representation may not retain the original precision.
export function migrationCell(v){
 if(v==null)return {value:'',type:'blank'};
 let value,type;
 if(flatText(v)){value=v;type='text'}
 else if(typeof v==='number'&&Number.isFinite(v)){value=String(v);type='number'}
 else if(typeof v==='boolean'){value=String(v);type='boolean'}
 else if(v instanceof Date&&Number.isFinite(v.getTime())){value=v.toISOString();type='date'}
 else fail('Celulă neacceptată: folosește valori simple (text, număr, dată, boolean sau gol).');
 if(value.length>MIGRATION_LIMITS.cell)fail('Există o celulă cu peste 1.024 caractere; elimină coloanele inutile.');
 // NUL/control chars other than common line/whitespace separators are not
 // safe tabular text. Newlines/tabs remain exact and are never executed.
 if(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))fail('Celulă cu caractere de control neacceptate.');
 return {value,type};
}
function headersFor(header){
 if(!Array.isArray(header)||header.length>MIGRATION_LIMITS.columns)fail('Un tabel depășește 64 de coloane.');
 const headers=header.map(v=>label(v,160,'Antet'));
 const normalized=headers.map(normalizeAIHeader);
 if(normalized.some(x=>!x)||new Set(normalized).size!==normalized.length)fail('Anteturile trebuie să fie distincte și identificabile. Corectează coloanele goale sau ambigue.');
 return headers;
}
function buildTable(name,format,header,rawRows,{strictWidth=false,firstRecord=2}={}){
 label(name,160,'Denumire tabel');
 if(!Array.isArray(header)||!Array.isArray(rawRows)||rawRows.length>MIGRATION_LIMITS.rowsPerTable)fail('Un tabel depășește 500 de înregistrări. Exportă un lot mai mic.');
 // A truly empty table is included in the inventory as unknown, with no
 // guessed schema. A nonempty table must always contain an explicit header.
 if(!header.length){
  if(rawRows.some(row=>!rowBlank(row)))fail('Un tabel cu date nu are antet. Adaugă un antet explicit.');
  return {name,format,headers:[],rows:[]};
 }
 const headers=headersFor(header),rows=[];
 rawRows.forEach((r,index)=>{
  if(!Array.isArray(r))fail('Înregistrare cu structură invalidă.');
  if(rowBlank(r))return;
  if(r.length>headers.length||strictWidth&&r.length!==headers.length)fail('O înregistrare are alt număr de coloane decât antetul.');
  rows.push({record:index+firstRecord,cells:headers.map((_,i)=>migrationCell(r[i]))});
 });
 return {name,format,headers,rows};
}
function decode(bytes,encoding){try{return new TextDecoder(encoding,{fatal:true}).decode(bytes).replace(/^\uFEFF/,'')}catch{fail('Codificare invalidă. Folosește UTF-8; pentru CSV/TSV poți selecta Windows-1250.')}}
function parseDelimited(bytes,name,format,encoding){
 const text=decode(bytes,encoding),delimiters=format==='tsv'?['\t']:[';',',','\t','|'],candidates=[],single=[];
 let sawMultiple=false;
 // Explicitly test column structure instead of relying on an average-width
 // delimiter guess: a short two-column CSV ending with a newline is valid,
 // and Romanian decimal commas inside semicolon exports are not separators.
 for(const delimiter of delimiters){
  const parsed=Papa.parse(text,{skipEmptyLines:false,dynamicTyping:false,delimiter}),all=parsed.data.slice();
  while(all.length>1&&rowBlank(all.at(-1)))all.pop();
  if(all.some(r=>!rowBlank(r)&&r.length>1))sawMultiple=true;
  if(parsed.errors.length||!all.length||rowBlank(all[0]))continue;
  const width=all[0].length;
  if(all.some((r,i)=>i>0&&!rowBlank(r)&&r.length!==width))continue;
  if(width>1)candidates.push(all);else single.push(all);
 }
 if(candidates.length>1)fail('Separator ambiguu: exportă din nou fișierul cu antet și separator unic.');
 const all=candidates[0]||(!sawMultiple&&single[0]);
 if(!all)fail('Fișier delimitat invalid; verifică separatorul, ghilimelele și antetul.');
 return [buildTable(name,format,all[0],all.slice(1),{strictWidth:true})];
}

// JSON.parse would silently keep the last duplicate object key. Check the
// lexical object keys independently, including escaped-key equivalence.
// JSON.parse validates syntax; this scanner walks strings/brackets only,
// never evaluates values and rejects nested structures beyond a fixed depth.
function rejectDuplicateKeys(text){
 const stack=[];
 for(let i=0;i<text.length;i++){
  const c=text[i],top=stack.at(-1);
  if(c==='"'){
   const start=i;for(i++;i<text.length;i++){if(text[i]==='\\'){i++;continue}if(text[i]==='"')break}
   if(top?.type==='object'&&top.key){
    const name=JSON.parse(text.slice(start,i+1));if(top.keys.has(name))fail('JSON conține chei duplicate. Exportă tabele cu antet distinct.');top.keys.add(name);top.key=false;
   }
  }else if(c==='{'||c==='['){stack.push(c==='{'?{type:'object',key:true,keys:new Set()}:{type:'array'});if(stack.length>8)fail('JSON conține structuri prea adânci. Exportă tabele plate.')}
  else if(c==='}'||c===']')stack.pop();
  else if(c===','&&top?.type==='object')top.key=true;
 }
}
function parseJSON(bytes){
 const text=decode(bytes,'utf-8');let value;try{value=JSON.parse(text)}catch{fail('JSON invalid. Exportă o listă de obiecte plate sau un obiect de tabele.')}
 rejectDuplicateKeys(text);
 let entries;
 if(Array.isArray(value))entries=[['Lista JSON',value]];
 else if(value&&typeof value==='object'){entries=Object.entries(value);if(entries.some(([,v])=>!Array.isArray(v)))fail('JSON: toate proprietățile de la nivelul principal trebuie să fie liste de înregistrări plate. Metadatele sau obiectele imbricate nu sunt importate.')}
 else fail('JSON: folosește o listă de obiecte sau un obiect de liste.');
 if(!entries.length||entries.length>MIGRATION_LIMITS.tables)fail('JSON trebuie să conțină între 1 și 20 de tabele.');
 return entries.map(([name,data])=>{
  if(data.length>MIGRATION_LIMITS.rowsPerTable||data.some(v=>!v||typeof v!=='object'||Array.isArray(v)))fail('JSON: un tabel trebuie să conțină cel mult 500 de obiecte plate.');
  if(data.some(v=>Object.values(v).some(x=>x!==null&&typeof x==='object')))fail('JSON conține celule imbricate. Exportă numai valori simple.');
  const keys=[...new Set(data.flatMap(v=>Object.keys(v)))];
  return buildTable(name,'json',keys,data.map(v=>keys.map(k=>hasOwn(v,k)?v[k]:null)),{firstRecord:1});
 });
}
async function parseWorkbook(bytes,readXlsx){
 if(typeof readXlsx!=='function')fail('Citirea foilor Excel nu este disponibilă.');
 try{await preflightSpreadsheet(bytes)}catch(e){if(String(e?.message).includes('formule'))fail('XLSX conține formule. Salvează doar valori înainte de import.');fail('XLSX invalid, complex sau peste limite. Exportă foi simple cu valori, fără formule ori legături externe.')}
 let sheets;try{sheets=await readXlsx(bytes,{trim:false})}catch{fail('XLSX nu poate fi citit. Exportă o copie simplă cu valori.')}
 if(!Array.isArray(sheets)||!sheets.length||sheets.length>MIGRATION_LIMITS.tables)fail('XLSX trebuie să conțină între 1 și 20 de foi.');
 return sheets.map(({sheet,data})=>{
  if(!Array.isArray(data)||data.some(r=>!Array.isArray(r)))fail('Foaie XLSX cu structură invalidă.');
  if(!data.length||data.every(rowBlank))return buildTable(sheet,'xlsx',[],[]);
  // The reader uses logical worksheet rows; leading blank rows are not guessed
  // into headers. Trailing empty header cells without column names are rejected.
  if(rowBlank(data[0]))fail('Prima linie din fiecare foaie cu date trebuie să fie antetul.');
  return buildTable(sheet,'xlsx',data[0],data.slice(1));
 });
}
const extOf=name=>name.split('.').at(-1).toLowerCase();
function fileBytes(value){
 if(value instanceof Uint8Array)return value;
 if(value instanceof ArrayBuffer)return new Uint8Array(value);
 fail('Fișierul nu are un conținut binar valid.');
}
export async function parseMigrationBatch(files,encoding='utf-8',dependencies={}){
 const lim=MIGRATION_LIMITS;
 if(!Array.isArray(files)||files.length<1||files.length>lim.files)fail('Selectează între 1 și 8 exporturi simultan.');
 if(!['utf-8','windows-1250'].includes(encoding))fail('Codificare neacceptată.');
 const input=files.map(f=>{
  if(!f||typeof f!=='object')fail('Fișier invalid.');
  const name=label(f.name,160,'Nume fișier');if(/[\\/]/.test(name))fail('Nume fișier invalid.');
  const format=extOf(name);if(!['csv','tsv','json','xlsx'].includes(format))fail('Format nesuportat pentru migrare. Exportă tabele CSV, TSV, JSON sau XLSX. Nu importa baze brute, backupuri proprietare, scripturi SQL sau XML.');
  const bytes=fileBytes(f.bytes);if(!bytes.length||bytes.length>lim.fileBytes)fail('Fiecare export trebuie să aibă între 1 octet și 2 MB.');
  return {name,format,bytes};
 });
 const bytes=input.reduce((n,f)=>n+f.bytes.length,0);if(bytes>lim.bytes)fail('Selecția depășește 6 MB. Împarte exporturile în loturi mai mici.');
 const tables=[];let rows=0;
 for(let i=0;i<input.length;i++){
  const f=input[i];const digest=await crypto.subtle.digest('SHA-256',f.bytes),file_sha256=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');let parsed;
  if(f.format==='xlsx')parsed=await parseWorkbook(f.bytes,dependencies.readXlsx);
  else if(f.format==='json')parsed=parseJSON(f.bytes);
  else parsed=parseDelimited(f.bytes,f.name,f.format,encoding);
  for(let j=0;j<parsed.length;j++){
   const t=parsed[j];rows+=t.rows.length;if(tables.length>=lim.tables||rows>lim.rows)fail('Selecția depășește 20 de tabele sau 2.000 de înregistrări. Nu s-a păstrat un rezultat parțial.');
   tables.push({...t,id:'f'+i+'-t'+j,file_index:i,file_name:f.name,file_sha256});
  }
 }
 return {tables,stats:{files:input.length,tables:tables.length,rows,bytes}};
}
