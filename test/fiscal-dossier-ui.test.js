import test from 'node:test';
import assert from 'node:assert/strict';
import {fiscalDossierHTML,parseFiscalDossierControl} from '../src/fiscal-dossier-ui.js';
const firm={id:'firm',name:'Synthetic <script> firm',cui:'87654321'},original={id:'original',name:'synthetic.xml',mime:'application/xml',status:'approved'},report={id:'report',name:'validator.pdf',mime:'application/pdf',status:'approved',eligible_validator:true};
const record={id:'record',revision:'revision',form_code:'D394',title:'Operațiuni',report_period:'2026-11',work_month:'2026-12',variant:'inițială',due_date:'2027-01-02',state:'prepared',declaration:original,receipt:null,inspection:null,validation:null};
const data={client:firm,month:'2026-12',today:'2026-12-28',records:[record],documents:[report,{...report,id:'owner-other',eligible_validator:false},{...report,id:original.id}],catalog:[{form:'D394',title:'Operațiuni',source_url:'javascript:alert(1)',version:'2025',period_note:'istoric',checked_on:'2026-12-28',profile_status:'historical'}],catalog_fresh:false,checks:[{id:'a',label:'Test',detail:'Synthetic',status:'attention',record_ids:[record.id]}]};
const inspection={id:'inspection',record:record.id,revision:record.revision,role:'declaration',original:{document_id:original.id,sha256:'a'.repeat(64),source_version:'b'.repeat(64),mime:'application/xml',size:100},result:{status:'recognized',form:'D394',profile:{namespace:'test',namespaceVersion:'4'},period:'2026-11',cui:firm.cui,issues:[{message:'<img src=x onerror=alert(1)>'}]}};
const context={clients:[firm],client:firm.id,month:data.month,stage:'source',data,record,recordId:record.id,recordOffset:0,role:'declaration',catalogForm:'D394',inspection,declarationInspection:inspection,checkKind:'invoice_counterparties',checkResult:null,resultPage:0,findingPage:0,message:''};
test('fiscal dossier UI is escaped and explicitly distinguishes historical catalogue and local inspection from official validation',()=>{
 for(const stage of ['overview','source','external','controls']){const html=fiscalDossierHTML({...context,stage});assert.ok(!html.includes('<script>'));assert.ok(!html.includes('javascript:alert'));assert.ok(!html.includes('<img src=x'));assert.match(html,/Fără validare oficială, calcul fiscal sau depunere/);assert.ok(!html.includes('<details'));}
 const source=fiscalDossierHTML(context);assert.match(source,/Profil istoric documentat/);assert.match(source,/nu mai este actuală/);assert.match(source,/XSD \/ Soft J \/ DUK neexecutat/);assert.match(source,/2026-11/);
});
test('external observation requires exact current inspection and owner-upload eligible report, rejected source only manual fail, D406 separate',()=>{
 let html=fiscalDossierHTML({...context,stage:'external'});assert.match(html,/name="evidence_document"/);assert.match(html,/value="report"/);assert.ok(!html.includes('value="owner-other"'));assert.ok(!html.includes('value="original"'));
 html=fiscalDossierHTML({...context,stage:'external',declarationInspection:{...inspection,result:{status:'rejected'}}});assert.ok(!html.includes('value="reported_pass"'));assert.match(html,/value="reported_fail"/);
 html=fiscalDossierHTML({...context,stage:'external',declarationInspection:{...inspection,revision:'old'}});assert.ok(!html.includes('name="evidence_document"'));
 html=fiscalDossierHTML({...context,stage:'external',record:{...record,form_code:'D406'}});assert.match(html,/Fluxul dedicat SAF-T/);assert.ok(!html.includes('name="evidence_document"'));
});
test('independent controls preserve exact cents; unknown remains null, duplicates and ambiguous or unsafe inputs rejected',()=>{
 assert.deepEqual(parseFiscalDossierControl('vânzare;RO:123456;RON;2;100,01;19.00;119,01'),[{direction:'sale',party_id:'RO:123456',currency:'RON',count:2,net_cents:10001,vat_cents:1900,gross_cents:11901}]);
 assert.equal(parseFiscalDossierControl(' '),null);assert.throws(()=>parseFiscalDossierControl('vanzare;RO:123456;RON;2;1,001;0;1,00'));assert.throws(()=>parseFiscalDossierControl('vanzare;RO:ABC;RON;2;1;0;1'));assert.throws(()=>parseFiscalDossierControl('__proto__;RO:123456;RON;2;1;0;1'));assert.throws(()=>parseFiscalDossierControl('vanzare;RO:12;RON;2;1;0;1\nvanzare;RO:12;RON;2;1;0;1'));
});
