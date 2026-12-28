import test from 'node:test';
import assert from 'node:assert/strict';
import {saftSourcePageHTML,saftSourceContextHTML,saftSourceInspectionHTML,saftValidationEvidenceHTML,saftSourceIssueLabel} from '../src/saft-source-ui.js';

const client={id:'synthetic-client',name:'Firma <script>test</script>',cui:'12345678'};
const record={id:'synthetic-record',client_id:client.id,report_period:'2025-T1',variant:'periodic',work_month:'2025-04',state:'submitted',revision:'revision-one',declaration_doc:'xml-source',declaration_sha256:'a'.repeat(64),declaration_name:'original.xml',receipt_doc:'receipt-ref',receipt_sha256:'b'.repeat(64),receipt_name:'recipisa.pdf',index_ref:'external-index'};
const doc={id:'validator-artifact',name:'Raport <img>',mime:'application/pdf',sha256:'c'.repeat(64)};
const evidence={stale:true,reported_status:'no_errors_reported',validator_doc:doc.id,validator_name:doc.name,validator_sha256:doc.sha256,validator_version:'extern 1.0',observed_date:'2025-04-01',note:'<script>notă</script>',declaration_revision:'old-revision',declaration_doc:'old-xml',declaration_sha256:'d'.repeat(64),created_at:'2025-04-02'};
test('firm scope is explicit, work month blank; source links are official HTTPS and marked external',()=>{
 const html=saftSourcePageHTML([client],client.id);
 assert.match(html,/value="synthetic-client" selected/);
 assert.match(html,/name="month" type="month" required/);
 assert.ok(!html.includes('<script>'));
 assert.match(html,/https:\/\/static\.anaf\.ro\/static\/10\/Anaf\//);
 assert.match(html,/rel="noopener noreferrer"/);
 assert.match(html,/nu depune/i);
 const invalid=saftSourcePageHTML([client],'foreign');
 assert.doesNotMatch(invalid,/value="foreign"/);
});
test('exact linked source rendered with read-only receipt and index, no declaration/receipt writer',()=>{
 const html=saftSourceContextHTML(record,client);
 assert.match(html,/revision-one/);assert.match(html,/xml-source/);
 assert.match(html,/external-index/);assert.match(html,/receipt-ref/);
 assert.match(html,/doar citire/);
 assert.match(html,/Inspectează XML sursă/);
 assert.doesNotMatch(html,/name="receipt_doc"|name="index_ref"|name="declaration_doc"/);
 const unavailable=saftSourceContextHTML({...record,declaration_sha256:null},client);
 assert.doesNotMatch(unavailable,/data-ss-form="inspect"/);
 assert.match(unavailable,/indisponibil/);
});
test('metadata, mismatch and fixed diagnostics never assert official validation or display raw XML',()=>{
 const result={document:record.declaration_doc,revision:record.revision,sha256:record.declaration_sha256,namespace:'mfp:anaf:dgti:d406:declaratie:v1',byte_length:100,model_version:1,official_validation:'not_run',company_match:false,period_match:true,period_comparison_basis:'accounting_period_numbers',metadata:{audit_file_version:'2.0',audit_file_country:'RO',default_currency:'RON',segment_index:1,total_segments:2,period:{mode:'accounting_period_numbers',start_period:1,start_year:2025,end_period:3,end_year:2025},sections:{Header:1,MasterFiles:1,GeneralLedgerEntries:2,SourceDocuments:0}},issues:['company_mismatch','duplicate_section_GeneralLedgerEntries','missing_registration','<script>bad</script>'],raw:'<secret>not exposed</secret>'};
 const html=saftSourceInspectionHTML(result);
 assert.match(html,/Validare oficială: nerulată/);
 assert.match(html,/Identificator comparabil diferit/);
 assert.match(html,/Comparație literală a numerelor de perioadă/);
 assert.match(html,/Secțiune repetată: Înregistrări contabile/);
 assert.match(html,/Lipsește identificatorul firmei/);
 assert.match(html,/Diagnostic structural neclasificat/);
 assert.doesNotMatch(html,/secret|<script>/);
 assert.match(saftSourceInspectionHTML({...result,metadata:null,issues:['encoding']}),/Nu sunt disponibile metadate structurale/);
 assert.equal(saftSourceIssueLabel('encoding'),'Se acceptă numai XML UTF-8.');
});
test('manual evidence is distinct, immutable, paginated and explicitly stale',()=>{
 const html=saftValidationEvidenceHTML({record,documents:[doc],evidence:[evidence],page:1,next:2,matched:70});
 assert.match(html,/Neactuală pentru revizia \/ sursa curentă/);
 assert.match(html,/Fără erori, conform raportului declarat/);
 assert.match(html,/nu este validare executată de Harvest/);
 assert.match(html,/old-revision/);
 assert.match(html,/Raport &lt;img&gt;/);
 assert.match(html,/&lt;script&gt;notă&lt;\/script&gt;/);
 assert.match(html,/name="validator_doc"/);assert.match(html,/name="reported_status"/);assert.match(html,/Pagina 2/);
 assert.match(html,/Documente următoare/);
 assert.doesNotMatch(html,/<img>|<script>|name="receipt_doc"|name="index_ref"/);
 const unavailable=saftValidationEvidenceHTML({record:{...record,declaration_sha256:null},documents:[doc],evidence:[evidence],page:0,next:null,matched:0});
 assert.doesNotMatch(unavailable,/data-ss-form="manual"/);
 assert.match(unavailable,/Neactuală/);
});
