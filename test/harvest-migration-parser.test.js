import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {zipSync,strToU8} from 'fflate';
import readXlsx from 'read-excel-file/universal-single-thread';
import {parseMigrationBatch,MIGRATION_LIMITS,migrationCell} from '../src/harvest-migration-parser.js';
const enc=s=>new TextEncoder().encode(s),f=(name,text)=>({name,bytes:enc(text)});
test('multi-file CSV/TSV/JSON preserves source record ordinals, opaque keys and exact textual amounts',async()=>{
 const files=[
 f('clienti.csv','client_id;Denumire;CUI\n001;Demo SRL;RO12345678\n\n" 002 ";Demo Nou;23456789\n'),
 f('cheltuieli.tsv','owner_ref\tamount\tcurrency\tdate\n001\t1.234,50\tRON\t2025-01-02\n'),
 f('facturi.json',JSON.stringify({facturi:[{id:'F001',client_id:'001',amount:'0003.40',status:'manual',date:'2025-01-03'},{id:2,client_id:' 002 ',amount:12.34,status:true,date:null}],incasari:[{invoice_id:'F001',amount:'3.40'}],empty:[]}))
 ];
 const r=await parseMigrationBatch(files);
 assert.deepEqual(r.stats,{files:3,tables:5,rows:6,bytes:files.reduce((n,v)=>n+v.bytes.length,0)});
 const [c,e,i,p,empty]=r.tables;
 assert.deepEqual(c.headers,['client_id','Denumire','CUI']);assert.deepEqual(c.rows.map(x=>x.record),[2,4]);assert.deepEqual(c.rows[0].cells[0],{value:'001',type:'text'});assert.deepEqual(c.rows[1].cells[0],{value:' 002 ',type:'text'});
 assert.equal(e.rows[0].cells[1].value,'1.234,50');assert.equal(e.id,'f1-t0');assert.equal(i.file_name,'facturi.json');assert.equal(i.file_sha256,createHash('sha256').update(files[2].bytes).digest('hex'));assert.equal(p.file_sha256,i.file_sha256);assert.equal(i.name,'facturi');assert.equal(i.id,'f2-t0');assert.equal(i.rows[0].record,1);assert.deepEqual(i.rows[0].cells[2],{value:'0003.40',type:'text'});assert.deepEqual(i.rows[1].cells[0],{value:'2',type:'number'});assert.deepEqual(i.rows[1].cells[2],{value:'12.34',type:'number'});assert.deepEqual(i.rows[1].cells[3],{value:'true',type:'boolean'});assert.deepEqual(i.rows[1].cells[4],{value:'',type:'blank'});
 assert.equal(p.rows[0].cells[0].value,'F001');assert.deepEqual(empty.headers,[]);assert.deepEqual(empty.rows,[]);
 // Same filename must not collapse source identity.
 const duplicate=await parseMigrationBatch([files[0],files[0]]);assert.notEqual(duplicate.tables[0].id,duplicate.tables[1].id);assert.equal(duplicate.tables[0].file_sha256,duplicate.tables[1].file_sha256);assert.equal(duplicate.tables[1].file_index,1);
});
test('invalid structures, duplicate headers/JSON keys and unsupported database formats fail the batch without a partial preview',async()=>{
 for(const x of [
  f('backup.sql','SELECT * FROM clients'),f('backup.sqlite','SQLite format 3'),f('backup.db','binary'),f('invoices.xml','<Factura/>'),
  f('duplicate.csv','CUI;CUI\n1;2'),f('bad.csv','A;B\n1;2;3'),f('duplicate.json','{"rows":[{"a":1,"a":2}]}'),f('escaped.json',String.raw`{"rows":[{"a":1,"\u0061":2}]}`),
  f('nested.json','{"rows":[{"id":1,"detail":{"private":1}}]}'),f('metadata.json','{"rows":[{"a":"x"}],"meta":{"version":1}}'),f('bad.json','{"rows":[{"a":1e999}]}'),f('../unsafe.csv','a;b\n1;2')
 ])await assert.rejects(()=>parseMigrationBatch([f('ok.csv','a;b\n1;2'),x]));
 await assert.rejects(()=>parseMigrationBatch([f('too.csv','a;b\n'+Array.from({length:501},()=> '1;2').join('\n'))]),/500/);
 await assert.rejects(()=>parseMigrationBatch([f('cell.csv','a;b\n'+('x'.repeat(1025))+';2')]),/1.024/);
 await assert.rejects(()=>parseMigrationBatch(Array.from({length:9},(_,i)=>f(i+'.csv','a;b\n1;2'))),/8/);
 const large=Array.from({length:5},(_,i)=>f(i+'.csv','a;b\n'+Array.from({length:401},()=> '1;2').join('\n')));
 await assert.rejects(()=>parseMigrationBatch(large),/2.000/);
 await assert.rejects(()=>parseMigrationBatch([f('a.json',JSON.stringify(Object.fromEntries(Array.from({length:11},(_,i)=>['a'+i,[]])))),f('b.json',JSON.stringify(Object.fromEntries(Array.from({length:10},(_,i)=>['b'+i,[]]))))]),/20/);
 await assert.rejects(()=>parseMigrationBatch([{name:'large.csv',bytes:new Uint8Array(MIGRATION_LIMITS.fileBytes+1)}]),/2 MB/);
 assert.deepEqual(migrationCell(new Date('2025-01-03T00:00:00Z')),{value:'2025-01-03T00:00:00.000Z',type:'date'});
});
const ns='http://schemas.openxmlformats.org/spreadsheetml/2006/main',rel='http://schemas.openxmlformats.org/package/2006/relationships',officeRel='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const cell=(id,v)=>'<c r="'+id+'" t="inlineStr"><is><t xml:space="preserve">'+v+'</t></is></c>';
const clients='<worksheet xmlns="'+ns+'"><dimension ref="A1:B3"/><sheetData><row r="1">'+cell('A1','Client ID')+cell('B1','Denumire')+'</row><row r="3">'+cell('A3',' 001 ')+cell('B3','Firma fictivă')+'</row></sheetData></worksheet>';
const invoices='<worksheet xmlns="'+ns+'"><dimension ref="A1:C2"/><sheetData><row r="1">'+cell('A1','ID')+cell('B1','Total')+cell('C1','Data')+'</row><row r="2">'+cell('A2','F001')+'<c r="B2"><v>123.45</v></c><c r="C2" t="d"><v>2025-01-03T00:00:00Z</v></c></row></sheetData></worksheet>';
function workbook(sheet1=clients,sheet2=invoices,extra={}){
 const members={
 '[Content_Types].xml':'<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/worksheets/sheet2.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
 '_rels/.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+officeRel+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
 'xl/workbook.xml':'<workbook xmlns="'+ns+'" xmlns:r="'+officeRel+'"><sheets><sheet name="Firme" sheetId="1" r:id="rId1"/><sheet name="Facturi" sheetId="2" r:id="rId2"/></sheets></workbook>',
 'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+rel+'"><Relationship Id="rId1" Type="'+officeRel+'/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="'+officeRel+'/worksheet" Target="worksheets/sheet2.xml"/></Relationships>',
 'xl/worksheets/sheet1.xml':sheet1,'xl/worksheets/sheet2.xml':sheet2,...extra};
 return zipSync(Object.fromEntries(Object.entries(members).map(([k,v])=>[k,strToU8(v)])));
}
test('real XLSX multi-sheet parser retains text whitespace, sparse row lineage, decimal and typed-date signals, rejects unsafe content',async()=>{
 const source=workbook(),before=source.slice();
 const {tables}=await parseMigrationBatch([{name:'export.xlsx',bytes:source}], 'utf-8',{readXlsx});
 assert.equal(tables.length,2);assert.equal(tables[0].name,'Firme');assert.equal(tables[0].rows[0].record,3);
 assert.deepEqual(tables[0].rows[0].cells[0],{value:' 001 ',type:'text'});
 assert.equal(tables[1].name,'Facturi');assert.deepEqual(tables[1].rows[0].cells[1],{value:'123.45',type:'number'});assert.deepEqual(tables[1].rows[0].cells[2],{value:'2025-01-03T00:00:00.000Z',type:'date'});
 assert.deepEqual(source,before);
 await assert.rejects(()=>parseMigrationBatch([{name:'formula.xlsx',bytes:workbook(clients,invoices.replace('<v>123.45</v>','<f>1+2</f><v>3</v>'))}],'utf-8',{readXlsx}),/formule/);
 await assert.rejects(()=>parseMigrationBatch([{name:'external.xlsx',bytes:workbook(clients,invoices,{'xl/externalLinks/externalLink1.xml':'<externalLink/>'})}],'utf-8',{readXlsx}));
 await assert.rejects(()=>parseMigrationBatch([{name:'sparse.xlsx',bytes:workbook(clients.replace('r="A3"','r="XFD1048576"'),invoices)}],'utf-8',{readXlsx}));
});

test('short two-column CSV with trailing newline parses, ambiguous delimiters do not',async()=>{
 const r=await parseMigrationBatch([f('necunoscut.csv','cod;descriere\nX01;Valoare\n'),f('sume.csv','cod;valoare\nX01;25,50\n')]);
 assert.equal(r.stats.rows,2);assert.equal(r.tables[0].rows[0].cells[1].value,'Valoare');assert.equal(r.tables[1].rows[0].cells[1].value,'25,50');
 await assert.rejects(()=>parseMigrationBatch([f('ambiguu.csv','a;b,c\n1;2,3')]),/ambiguu/);
});
