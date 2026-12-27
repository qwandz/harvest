import {AI_IMPORT_LIMITS,normalizeTable,readDelimitedClients,readJSONClients} from './harvest-ai.js';
import {readBoundedZipMembers} from './safe-invoice-zip.js';
const failXlsx=()=>{throw Error('Fișier XLSX complex, invalid sau peste limite; exportă foi cu valori simple în CSV sau XLSX.');};
const spreadsheetLimits={compressed:AI_IMPORT_LIMITS.bytes,entry:2_000_000,total:8_000_000,entries:80,ratio:300};
function spreadsheetName(bytes,flags){
 let name;try{name=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{failXlsx()}
 if(!name||name.length>220||(!(flags&0x800)&&bytes.some(b=>b>127))||name.includes('..')||!/^\[Content_Types\]\.xml$|^_rels\/\.rels$|^(?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:xml|rels)$/i.test(name)||/^(?:xl\/(?:externalLinks|embeddings|activeX|connections|queryTables)|customXml)\b/i.test(name))failXlsx();
 return name;
}
function columnNumber(letters){let n=0;for(const ch of letters.toUpperCase())n=n*26+ch.charCodeAt(0)-64;return n}
export async function preflightSpreadsheet(bytes){
 const members=await readBoundedZipMembers(bytes,{limits:spreadsheetLimits,namePolicy:spreadsheetName,centralBytes:64_000});
 if(!members.some(x=>x.name==='[Content_Types].xml')||!members.some(x=>x.name==='xl/workbook.xml'))failXlsx();
 const sheets=members.filter(x=>/^xl\/worksheets\/sheet\d+\.xml$/i.test(x.name));
 if(!sheets.length||sheets.length>AI_IMPORT_LIMITS.tables)failXlsx();
 for(const {name,text} of members){
  if(/<!\s*(?:DOCTYPE|ENTITY)\b/i.test(text)||/TargetMode\s*=\s*["']External["']/i.test(text))failXlsx();
  if(!/^xl\/worksheets\/sheet\d+\.xml$/i.test(name))continue;
  if(/<(?:\w+:)?f(?:[\s>\/])/i.test(text))throw Error('Fișierul conține formule. Salvează doar valorile înainte de import (formulele nu sunt executate).');
  let rows=0,cells=0;
  for(const m of text.matchAll(/<(?:\w+:)?row\b[^>]*>/gi)){rows++;if(rows>AI_IMPORT_LIMITS.rows+1)failXlsx();const r=/\br\s*=\s*["'](\d+)["']/.exec(m[0]);if(r&&Number(r[1])>AI_IMPORT_LIMITS.rows+1)failXlsx()}
  for(const m of text.matchAll(/<(?:\w+:)?c\b[^>]*>/gi)){cells++;if(cells>(AI_IMPORT_LIMITS.rows+1)*AI_IMPORT_LIMITS.columns)failXlsx();const r=/\br\s*=\s*["']([A-Z]+)(\d+)["']/i.exec(m[0]);if(r&&(columnNumber(r[1])>AI_IMPORT_LIMITS.columns||Number(r[2])>AI_IMPORT_LIMITS.rows+1))failXlsx()}
  for(const m of text.matchAll(/\bref\s*=\s*["']([A-Z]+)(\d+)(?::([A-Z]+)(\d+))?["']/gi))if(columnNumber(m[1])>AI_IMPORT_LIMITS.columns||Number(m[2])>AI_IMPORT_LIMITS.rows+1||m[3]&&(columnNumber(m[3])>AI_IMPORT_LIMITS.columns||Number(m[4])>AI_IMPORT_LIMITS.rows+1))failXlsx();
 }
}
export async function readXlsxClients(bytes,readXlsx){
 await preflightSpreadsheet(bytes);const sheets=await readXlsx(bytes);
 if(!Array.isArray(sheets)||!sheets.length||sheets.length>AI_IMPORT_LIMITS.tables)failXlsx();
 let count=0;const tables=[];
 for(const {sheet,data} of sheets){if(!Array.isArray(data)||data.length<2)continue;count+=data.length-1;if(count>1000)throw Error('Prea multe rânduri în total; importă foi separate.');tables.push(normalizeTable(sheet,data[0],data.slice(1)))}
 if(!tables.length)throw Error('Nu există foi cu date și antet.');return tables;
}
export async function readSQLiteClients(bytes,SQL){
 const magic=new TextDecoder().decode(bytes.slice(0,16));if(magic!=='SQLite format 3\0')throw Error('Fișierul nu este o bază SQLite validă.');
 let db;
 try{
  db=new SQL.Database(bytes);db.run('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF;');
  const list=db.exec('PRAGMA table_list')[0]?.values??[];
  const tables=list.filter(([schema,name,type,ncol])=>schema==='main'&&type==='table'&&!name.startsWith('sqlite_')&&ncol>0);
  if(!tables.length||tables.length>AI_IMPORT_LIMITS.tables)throw Error('Baza trebuie să conțină între 1 și 20 de tabele obișnuite.');
  let total=0;const result=[];
  for(const [,name,,ncol] of tables){
   if(ncol>AI_IMPORT_LIMITS.columns)throw Error('Un tabel are mai mult de 64 de coloane. Exportă doar lista de clienți.');
   const quoted='"'+String(name).replaceAll('"','""')+'"';
   const statement=db.prepare('SELECT * FROM '+quoted+' LIMIT '+(AI_IMPORT_LIMITS.rows+1));
   const rows=[],head=statement.getColumnNames();
   try{while(statement.step()){rows.push(statement.get());if(rows.length>AI_IMPORT_LIMITS.rows)throw Error('Un tabel depășește 500 rânduri. Exportă un lot mai mic.')}}finally{statement.free()}
   if(!rows.length)continue;total+=rows.length;if(total>1000)throw Error('Baza conține prea multe rânduri în total; exportă lista într-un fișier separat.');
   result.push(normalizeTable(name,head,rows));
  }
  if(!result.length)throw Error('Baza nu conține tabele cu date.');return result;
 }finally{db?.close()}
}
export async function parseImporterFile(bytes,filename,encoding,dependencies={}){
 if(!(bytes instanceof Uint8Array)||bytes.length<1||bytes.length>AI_IMPORT_LIMITS.bytes)throw Error('Fișierul trebuie să aibă maximum 2 MB.');
 const ext=filename.split('.').pop().toLowerCase();
 if(ext==='xlsx'){if(!dependencies.readXlsx)throw Error('Citirea foilor Excel nu este disponibilă.');return readXlsxClients(bytes,dependencies.readXlsx);}
 if(['db','sqlite','sqlite3'].includes(ext)){if(!dependencies.SQL)throw Error('Citirea SQLite nu este disponibilă.');return readSQLiteClients(bytes,dependencies.SQL);}
 if(ext==='xls')throw Error('Fișier XLS vechi: deschide-l local în Excel sau LibreOffice Calc și salvează o copie XLSX sau CSV UTF-8. Nu schimba doar extensia și nu folosi un convertor online.');
 if(!['csv','tsv','txt','json'].includes(ext))throw Error('Format necunoscut. Exportă lista de clienți în CSV, TSV, JSON, XLSX sau SQLite. Nu încărca parole, backupuri proprietare sau scripturi SQL.');
 let text;try{text=new TextDecoder(ext==='json'?'utf-8':encoding==='windows-1250'?'windows-1250':'utf-8',{fatal:true}).decode(bytes)}catch{throw Error('Codificare invalidă. Încearcă UTF-8 sau Windows-1250.')}
 return ext==='json'?readJSONClients(text):readDelimitedClients(text,filename);
}
