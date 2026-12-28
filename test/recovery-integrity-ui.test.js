import test from 'node:test';
import assert from 'node:assert/strict';
import {recoveryIntegrityHTML,recoveryIntegrityResultsHTML} from '../src/recovery-integrity-ui.js';

const clients=[{id:'synthetic-company',name:'<script>Firma</script>',cui:'12345'}];
const fixture={client:clients[0].id,scope:'selected_client_metadata',snapshot:'per_request',summary_scope:'page',storage_check:'not_run',backup_check:'not_run',completeness:'not_established',page_limit:100,cap:100,matched:203,matched_by_family:{document:140,export:50,report:13},returned:3,has_more:true,next_cursor:'opaque-private-cursor',items:[
 {family:'document',id:'doc-123',record_state:'rejected',reference_state:'canonical',expected_hash_state:'available',expected_size_state:'unavailable',expected_size_bytes:null,storage_check:'not_run',integrity_check:'not_run',object_key:'<SECRET-RAW-OBJECT-KEY>',sha256:'secret-sha'},
 {family:'export',id:'export-456',record_state:'recorded',reference_state:'missing',expected_hash_state:'unavailable',expected_size_state:'unavailable',expected_size_bytes:null,storage_check:'not_run',integrity_check:'not_run'},
 {family:'report',id:'<unsafe-report-id>',record_state:'revoked',reference_state:'invalid',expected_hash_state:'invalid',expected_size_state:'available',expected_size_bytes:125,storage_check:'not_run',integrity_check:'not_run'}
],summary:{total:3,families:{document:1,export:1,report:1},canonical_references:1,invalid_or_missing_references:2,available_hashes:1,unavailable_hashes:1,invalid_or_missing_hashes:1,available_sizes:1,unavailable_sizes:2,invalid_or_missing_sizes:0}};
test('explicit selected firm and private read-only no backup claims',()=>{
 const html=recoveryIntegrityHTML(clients,clients[0].id);
 assert.match(html,/value="synthetic-company" selected/);
 assert.match(html,/Inventar de recuperare și integritate/);
 assert.match(html,/NU dovedesc existența ori integritatea/);
 assert.match(html,/Completitudinea și posibilitatea de recuperare nu sunt stabilite/);
 assert.match(html,/documente respinse, rapoarte revocate/);
 assert.doesNotMatch(html,/<script>|href=|type="file"/);
 assert.doesNotMatch(recoveryIntegrityHTML(clients,'unknown-client'),/value="unknown-client"/);
});
test('all families, reflected states and uncertain metadata without raw storage keys',()=>{
 const html=recoveryIntegrityResultsHTML(fixture,{clientLabel:clients[0].name,page:1,canPrev:true});
 assert.match(html,/Total referințe în selecție<\/h3><p><b>203/);
 assert.match(html,/Documente în pagina curentă<\/h3><p><b>1/);
 assert.match(html,/Respins/);assert.match(html,/Revocat/);assert.match(html,/Înregistrat/);
 assert.match(html,/Referință conformă sintactic/);
 assert.match(html,/Referință lipsă/);assert.match(html,/Referință nevalidă/);
 assert.match(html,/Nu este disponibilă în această evidență/);
 assert.match(html,/125 octeți așteptați/);
 assert.match(html,/Fiecare cerere reflectă propria fotografie/);
 assert.match(html,/rezultat parțial/);assert.match(html,/Fila 2/);
 assert.match(html,/Completitudine \/ recuperare<\/h3><p class="pill amber">Nestabilită/);
 assert.match(html,/Verificarea stocării<\/h3><p class="pill amber">Nerulată/);
 assert.doesNotMatch(html,/SECRET-RAW-OBJECT-KEY|secret-sha|opaque-private-cursor|<unsafe-report-id>|<script>/);
 assert.match(html,/&lt;unsafe-report-id&gt;/);
 assert.match(html,/data-ri-act="prev" >/);
 assert.match(html,/data-ri-act="next" >/);
});
test('zero rows and final page do not claim completeness',()=>{
 const html=recoveryIntegrityResultsHTML({...fixture,returned:0,has_more:false,next_cursor:null,items:[],matched:0},{page:0});
 assert.match(html,/Nicio|Nu există referințe/);
 assert.match(html,/Nu dovedește lipsa fișierelor ori existența unei copii de rezervă/);
 assert.match(html,/data-ri-act="prev" disabled/);
 assert.match(html,/data-ri-act="next" disabled/);
 assert.match(html,/Nestabilită/);
});
