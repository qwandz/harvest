import test from 'node:test';import assert from 'node:assert/strict';
import {migrationHTML,migrationManifest,migrationChecklist} from '../src/harvest-migration-ui.js';
import {previewMigration,suggestMigrationTable} from '../src/harvest-migration-model.js';
const cell=(value,type='text')=>({value,type}),table=(id,file,name,headers,rows)=>({id,file_index:0,file_name:file,name,format:'csv',headers,rows:rows.map((values,i)=>({record:i+2,cells:values.map(v=>typeof v==='string'?cell(v):v)}))});
const a=table('f0-t0','=cabinet.csv','Societati cabinet',['id','denumire','cui','parola'],[['F1','<Firmă>','12345678','SECRET PRIVATE']]),b=table('f0-t1','facturi.csv','Facturi',['id','client_ref','number','amount','currency'],[['I1','F1','INV-1','10,25','RON']]),c=table('f0-t2','unknown.csv','Unknown',['note'],[['UNMAPPED PRIVATE']]);
const configs={[a.id]:{role:'cabinet_client',confirmed:true,mapping:{id:0,name:1,cui:2},targets:{}},[b.id]:{role:'invoice',confirmed:true,mapping:{id:0,client_ref:1,number:2,amount:3,currency:4},targets:{client_ref:a.id}},[c.id]:{role:'unknown',confirmed:true,mapping:{},targets:{}}};
const tables=[a,b,c],st={tables,configs,suggestions:Object.fromEntries(tables.map(t=>[t.id,suggestMigrationTable(t)])),stats:{files:3,tables:3,rows:3,bytes:1},active:b.id,projection:previewMigration(tables,configs),selected:new Set(),page:0,clientPage:0,encoding:'utf-8'};
test('migration UI explains exact source sums, roles and relations while never showing raw unmapped cells',()=>{
 const html=migrationHTML(st,50);
 assert.match(html,/Sumă literală din coloana mapată/);assert.match(html,/10,25 RON/);assert.match(html,/Legături exacte: 1/);assert.match(html,/Fără destinație|carantină locală/i);assert.match(html,/&lt;Firmă&gt;/);assert.doesNotMatch(html,/<Firmă>|SECRET PRIVATE|UNMAPPED PRIVATE/);
 assert.match(html,/Importă numai firmele selectate/);assert.match(html,/Nu se reimportă automat/);
 const unconfirmed={...configs,[b.id]:{...configs[b.id],confirmed:false}};const html2=migrationHTML({...st,configs:unconfirmed,projection:previewMigration(tables,unconfirmed)},50);assert.doesNotMatch(html2,/INV-1/);assert.match(html2,/Mapare neconfirmată/);
});
test('local manifest/checklist preserves lineage and mapped precision without leaking unmapped values',()=>{
 const manifest=migrationManifest(st),json=JSON.stringify(manifest);assert.match(json,/10,25/);assert.match(json,/INV-1/);assert.doesNotMatch(json,/SECRET PRIVATE|UNMAPPED PRIVATE/);assert.equal(manifest.tables[1].projected_rows[0].record,2);assert.equal(manifest.tables[2].projected_rows.length,0);
 const checklist=migrationChecklist(st);assert.match(checklist,/'=cabinet.csv/);assert.match(checklist,/Legătură exactă/);assert.doesNotMatch(checklist,/SECRET PRIVATE|UNMAPPED PRIVATE|INV-1/);
});
