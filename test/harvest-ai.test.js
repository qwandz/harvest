import test from 'node:test';import assert from 'node:assert/strict';
import {zipSync,strToU8} from 'fflate';
import readXlsx from 'read-excel-file/universal-single-thread';
import initSqlJs from 'sql.js';
import {readDelimitedClients,readJSONClients,normalizeTable,suggestClientMapping,mappedClientRows,learningHints,headerFingerprint,validateMapping,SAGA_SAMPLE_CSV} from '../src/harvest-ai.js';
import {parseImporterFile,preflightSpreadsheet,readSQLiteClients} from '../src/harvest-ai-files.js';
const enc=s=>new TextEncoder().encode(s);
test('Harvest AI suggests Romanian/English headers, learns approved aliases, never guesses ambiguous sensitive fields',async()=>{
 const t=readDelimitedClients('CompanyName;Tax ID;E-mail;CNP;Notes\nDemo SRL;RO12345678;demo@example.invalid;1234567890123;internal\nDemo PFA;23456789;second@example.invalid;1234567890124;internal')[0];
 const s=await suggestClientMapping(t);assert.deepEqual(s.mapping,{name:0,cui:1,email:2});assert.equal(mappedClientRows(t,s.mapping,[],true)[0].email,'');assert.equal(mappedClientRows(t,s.mapping)[0].cui,'12345678');
 const strange=readDelimitedClients('EntitateX;NumarZ\nA SRL;12345678\nB PFA;23456789')[0];
 const h=await Promise.all(strange.headers.map(headerFingerprint));
 const learned=learningHints(h,{name:0,cui:1,email:null});assert.equal(learned.length,2);
 const repeated=readDelimitedClients('NumarZ;EntitateX\n34567890;C Demo')[0];const adapted=await suggestClientMapping(repeated,learned);
 assert.deepEqual(adapted.mapping,{name:1,cui:0,email:null});assert.match(adapted.reasons.name,/Învățat/);
 const ambiguous=readDelimitedClients('Col A;Col B;CNP\n12345678;23456789;34567890\n56789012;67890123;78901234')[0];
 assert.equal((await suggestClientMapping(ambiguous)).mapping.cui,null);
 assert.equal(validateMapping({name:0,cui:0,email:null},t.headers),false);
 const corrected=readDelimitedClients('Name;CUI\n12345678;Demo SRL')[0];const correctedHints=[{fingerprint:await headerFingerprint('Name'),field:'cui'},{fingerprint:await headerFingerprint('CUI'),field:'name'}];assert.deepEqual((await suggestClientMapping(corrected,correctedHints)).mapping,{name:1,cui:0,email:null});
});
test('generic text/JSON parsing and whole-file deduplication refuse truncation and incompatible inputs',async()=>{
 const t=await parseImporterFile(enc('Nume client\tCUI\nDemo\t12345'),'demo.tsv','utf-8');
 assert.equal(t[0].rows.length,1);
 const j=readJSONClients(JSON.stringify({clients:[{Denumire:'A',CIF:12345678,email:'a@example.invalid'}],suppliers:[{Denumire:'B',CIF:23456789}]}));assert.equal(j.length,2);assert.equal(j[0].rows[0][1],'12345678');
 const data=Array.from({length:51},(_,i)=>['Demo '+i,String(10000+i)]);data[50][1]=data[0][1];
 const list=normalizeTable('Demo',['Name','CUI'],data),mapped=mappedClientRows(list,{name:0,cui:1,email:null});
 assert(mapped[0].errors.some(x=>x.includes('duplicat')));assert(mapped[50].errors.some(x=>x.includes('duplicat')));
 assert.throws(()=>readDelimitedClients('A;A\nB;C'),/distincte/);assert.throws(()=>normalizeTable('Rows',['A'],Array.from({length:501},()=>['B'])),/500/);
 await assert.rejects(()=>parseImporterFile(enc('select * from clients'),'backup.sql','utf-8'),/Format necunoscut/);
});
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/package/2006/relationships',officeRel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
function xlsx(sheet,extra={}){
 const members={'[Content_Types].xml':'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+officeRel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':'<workbook xmlns="'+ns+'" xmlns:r="'+officeRel+'"><sheets><sheet name="Clienti" sheetId="1" r:id="rId1"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+officeRel+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
 'xl/worksheets/sheet1.xml':sheet,...extra};return zipSync(Object.fromEntries(Object.entries(members).map(([k,v])=>[k,strToU8(v)])));
}
const cell=(id,v)=>'<c r="'+id+'" t="inlineStr"><is><t>'+v+'</t></is></c>';
const validSheet='<worksheet xmlns="'+ns+'"><dimension ref="A1:C3"/><sheetData><row r="1">'+cell('A1','Denumire')+cell('B1','CUI')+cell('C1','Email')+'</row><row r="2">'+cell('A2','Demo SRL')+'<c r="B2"><v>12345678</v></c>'+cell('C2','demo@example.invalid')+'</row><row r="3">'+cell('A3','Demo PFA')+cell('B3','RO23456789')+'</row></sheetData></worksheet>';
test('real XLSX parser reads verified local XML and rejects formulas, external links, sparse oversized sheets and non-XML',async()=>{
 const t=await parseImporterFile(xlsx(validSheet),'demo.xlsx','utf-8',{readXlsx});
 assert.equal(t[0].name,'Clienti');assert.deepEqual(t[0].headers,['Denumire','CUI','Email']);assert.equal(t[0].rows[0][1],'12345678');assert.equal(t[0].rows[1][1],'RO23456789');
 await assert.rejects(()=>preflightSpreadsheet(xlsx(validSheet.replace('<v>12345678</v>','<f>1+2</f><v>3</v>'))),/formule/);
 await assert.rejects(()=>preflightSpreadsheet(xlsx(validSheet.replace('r="B2"','r = "XFD1048576"'))));
 await assert.rejects(()=>preflightSpreadsheet(xlsx(validSheet,{'xl/vbaProject.bin':'not allowed'})));
 await assert.rejects(()=>preflightSpreadsheet(xlsx(validSheet,{'xl/externalLinks/externalLink1.xml':'<externalLink/>'})));
});
test('read-only SQLite source is recognized, ordinary tables extracted, views not imported and original bytes unchanged',async()=>{
 const SQL=await initSqlJs();const db=new SQL.Database();db.run('CREATE TABLE clients (Company TEXT, TaxId INTEGER, Mail TEXT); INSERT INTO clients VALUES (\'Synthetic SRL\',12345678,\'example@example.invalid\'); CREATE VIEW forbidden_view AS SELECT * FROM clients;');
 const bytes=db.export(),before=bytes.slice();db.close();const tables=await readSQLiteClients(bytes,SQL);
 assert.equal(tables.length,1);assert.equal(tables[0].name,'clients');assert.deepEqual(tables[0].rows[0],['Synthetic SRL','12345678','example@example.invalid']);assert.deepEqual(bytes,before);
 await assert.rejects(()=>readSQLiteClients(enc('invalid'),SQL),/SQLite/);
});

test('fictional portfolio sample is valid and local XLS guidance is explicit',async()=>{
 const [t]=await parseImporterFile(enc(SAGA_SAMPLE_CSV),'harvest-exemplu-fictiv.csv','utf-8');
 const s=await suggestClientMapping(t);assert.deepEqual(s.mapping,{name:0,cui:1,email:null});
 const rows=mappedClientRows(t,s.mapping,[],true);assert.equal(rows.length,2);assert(rows.every(r=>!r.errors.length));assert.equal(rows[0].name,'Firmă Test A SRL');assert.equal(rows[1].cui,'23456789');
 assert(mappedClientRows(t,s.mapping,rows,true).every(r=>r.errors.some(e=>e.includes('existent'))));
 await assert.rejects(()=>parseImporterFile(enc('old workbook'),'portfolio.xls','utf-8'),/Excel sau LibreOffice.*CSV UTF-8/);
});
