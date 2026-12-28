import test from 'node:test';
import assert from 'node:assert/strict';
import {harvestAIPage} from '../src/harvest-ai-ui.js';
import {migrationHTML} from '../src/harvest-migration-ui.js';
import {historicalLedgerHTML,historicalLedgerProjectionHTML} from '../src/historical-ledger-ui.js';
import {historicalStagingHTML} from '../src/historical-staging-ui.js';
import {saftSourcePageHTML} from '../src/saft-source-ui.js';

const clients=[{id:'synthetic',name:'Firmă <test>',cui:'12345678'}];
test('local upload is the first action; optional encoding stays accessible without obscuring the file controls',()=>{
 const ai=harvestAIPage(true),migration=migrationHTML({tables:[],loading:false,encoding:'utf-8',status:''},0,true);
 for(const html of [ai,migration]){
  assert.match(html,/migration-workflow-hero/);
  assert.match(html,/aria-current="step"/);
  assert.match(html,/<details class="ai-source-guide workflow-disclosure"><summary>Opțiuni de citire<\/summary>/);
  assert.match(html,/Windows-1250/);
  assert.match(html,/type="file"/);
  assert.match(html,/Pilot:/);
 }
 assert.match(ai,/id="harvest-ai-file"/);
 assert.match(migration,/id="hm-files"/);
 assert.doesNotMatch(migration,/3\. Previzualizare/);
});
test('ledger schema disclosure leaves all required data and confirmation controls available',()=>{
 const html=historicalLedgerHTML(clients,'synthetic');
 assert.match(html,/Schema exactă și limitele fișierelor/);
 assert.match(html,/data-hl-intake-toggle aria-expanded="false" aria-controls="hl-intake-body"/);
 assert.match(html,/id="hl-intake-body" hidden/);
 assert.match(html,/data-hl-form="intake"/);
 for(const id of ['client_id','namespace','source_id','cui','from','to','owner_file','owner_table','owner_record','owner_sha','opening','transactions','closing'])assert.match(html,new RegExp('id="hl-'+id+'"'));
 assert.match(html,/name="independent" required/);
 assert.match(html,/Calculează previzualizarea/);
 assert.match(html,/data-hl-form="filter"/);
 assert.doesNotMatch(html,/<test>/);
 const valid=historicalLedgerProjectionHTML({status:'matched',transactions_count:0,lines_count:0,accounts:[],issues:[]});
 assert.match(valid,/hl-metrics/);assert.match(valid,/Diferențe de sold/);
 const invalid=historicalLedgerProjectionHTML({status:'invalid',withheld:true,issues:[]});
 assert.doesNotMatch(invalid,/hl-metrics/);
});
test('SAF-T reference help is inline; filter remains visible and staging leads with record selection',()=>{
 const saft=saftSourcePageHTML(clients,'synthetic');
 assert.match(saft,/Documentație ANAF și limitele inspecției/);
 assert.match(saft,/<\/details><form data-ss-form="filter">/);
 assert.match(saft,/name="month" type="month" required/);
 const staging=historicalStagingHTML(clients,{filters:{client:'synthetic',kind:'',state:''},data:null});
 assert.match(staging,/Alege firma și referințele/);
 assert.match(staging,/id="historical-filter"/);
 assert.doesNotMatch(staging,/<test>/);
});
