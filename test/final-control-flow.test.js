import test from 'node:test';
import assert from 'node:assert/strict';
import {harvestAIPage} from '../src/harvest-ai-ui.js';
import {migrationHTML} from '../src/harvest-migration-ui.js';
import {previewMigration,suggestMigrationTable} from '../src/harvest-migration-model.js';
import {recoveryIntegrityResultsHTML} from '../src/recovery-integrity-ui.js';

test('client import starts at local upload and preserves optional settings and guided mapping',()=>{
 const html=harvestAIPage();
 assert.match(html,/aria-current="step">1 · Încarcă/);
 assert.match(html,/id="harvest-ai-next-step"/);
 assert.ok(html.indexOf('id="harvest-ai-file"')<html.indexOf('Mapări memorate și confidențialitate'));
 assert.match(html,/<details class="control-optional"><summary>Mapări memorate/);
 assert.match(html,/id="ai-reset-hints" disabled/);
});
test('migration progresses from explicit mapping to selected destination and retains source editing',()=>{
 const t={id:'f0-t0',file_index:0,file_name:'fixture.csv',name:'Firmas',format:'csv',headers:['denumire','cui'],rows:[{record:2,cells:[{value:'Firmă fictivă',type:'text'},{value:'12345678',type:'text'}]}]};
 const config={role:'cabinet_client',mapping:{name:0,cui:1},targets:{},confirmed:true},configs={[t.id]:config},tables=[t];
 const base={tables,configs,suggestions:{[t.id]:suggestMigrationTable(t)},stats:{files:1,tables:1,rows:1},active:t.id,projection:previewMigration(tables,configs),selected:new Set(),page:0,clientPage:0,encoding:'utf-8'};
 const ready=migrationHTML(base,50);
 assert.match(ready,/aria-current="step">3 · Destinație explicită/);
 assert.ok(ready.indexOf('id="hm-import-form"')<ready.indexOf('id="hm-map-form"'));
 assert.match(ready,/<details class="control-optional" ><summary>Maparea și previzualizarea tabelului activ/);
 assert.match(migrationHTML({...base,editMapping:true},50),/<details class="control-optional" open><summary>Maparea și previzualizarea/);
 const pendingConfigs={[t.id]:{...config,confirmed:false}},pending=migrationHTML({...base,configs:pendingConfigs,projection:previewMigration(tables,pendingConfigs)},50);
 assert.match(pending,/aria-current="step">2 · Mapare și verificare/);assert.ok(pending.indexOf('id="hm-map-form"')<pending.indexOf('id="hm-import-form"'));
});
test('recovery focuses references to inspect, technical limits remain disclosed and no verification is fabricated',()=>{
 const html=recoveryIntegrityResultsHTML({matched:1,returned:1,items:[{family:'document',id:'<fixture-id>',record_state:'review',reference_state:'missing',expected_hash_state:'missing',expected_size_state:'missing'}],summary:{invalid_or_missing_references:1}}, {clientLabel:'Firmă fictivă'});
 assert.match(html,/Verifică referințele lipsă sau nevalide/);
 assert.match(html,/<details class="control-optional"><summary>Identificator/);
 assert.match(html,/&lt;fixture-id&gt;/);assert.doesNotMatch(html,/<fixture-id>/);
 assert.ok(html.indexOf('ri-scroll')<html.indexOf('Statistici ale paginii și limitele inventarului'));
 assert.match(html,/Completitudine \/ recuperare/);assert.match(html,/Nestabilită/);
});
