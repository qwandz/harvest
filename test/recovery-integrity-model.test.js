import test from 'node:test';
import assert from 'node:assert/strict';
import {RECOVERY_INTEGRITY_LIMITS,RecoveryIntegrityError,canonicalRecoveryObjectKey,inspectRecoveryReference,buildRecoveryManifestPreview,verifyRecoveryObservation} from '../src/recovery-integrity-model.js';

// All records and hashes are synthetic, no bucket access or credentials.
const scope={workspaceId:'synthetic-cabinet',clientId:'synthetic-company'};
const hash='a'.repeat(64),another='b'.repeat(64);
const base={workspace_id:scope.workspaceId,client_id:scope.clientId};
const row=(family,id='item',extras={})=>{
 const r={family,id,...base};
 return {...r,object_key:canonicalRecoveryObjectKey(family,r),...extras};
};
const code=k=>e=>e instanceof RecoveryIntegrityError&&e.code===k;

test('all three exact canonical R2 object families are distinct and path segments fail closed',()=>{
 assert.equal(canonicalRecoveryObjectKey('document',{...base,id:'d'}),'synthetic-cabinet/synthetic-company/d');
 assert.equal(canonicalRecoveryObjectKey('export',{...base,id:'e'}),'synthetic-cabinet/exports/e');
 assert.equal(canonicalRecoveryObjectKey('report',{...base,id:'r'}),'synthetic-cabinet/synthetic-company/reports/r');
 for(const id of ['../other','x/y','x\\y','x%2fy','x\n','x\r','x\u0000','x\u202e','',null,'x'.repeat(129)])assert.equal(canonicalRecoveryObjectKey('document',{...base,id}),null);
 assert.equal(canonicalRecoveryObjectKey('unknown',{...base,id:'x'}),null);
 assert.equal(canonicalRecoveryObjectKey('document',{...base,workspace_id:'another/tenant',id:'x'}),null);
 assert.equal(canonicalRecoveryObjectKey('report',{...base,client_id:'../tenant',id:'x'}),null);
});

test('preview preserves explicit unavailable metadata states and returns no raw keys, digests or sensitive fields',()=>{
 const document=row('document','d',{sha256:hash,size_bytes:999,name:'PRIVATE-DOCUMENT',email:'secret@example.invalid',raw_text:'SECRET_TEXT'});
 const exp=row('export','e',{sha256:another,size_bytes:100,document_ids:'PRIVATE-REFERENCE'});
 const published=row('report','published',{sha256:hash,size_bytes:200,state:'published',title:'PRIVATE-REPORT'});
 const revoked=row('report','revoked',{sha256:another,size_bytes:300,state:'revoked'});
 const r=buildRecoveryManifestPreview([document,exp,published,revoked],scope);
 assert.equal(r.model_version,1);assert.equal(r.scope,'selected_client_metadata');assert.equal(r.storage_check,'not_run');assert.equal(r.backup_check,'not_run');assert.equal(r.completeness,'not_established');
 assert.deepEqual(r.summary,{total:4,families:{document:1,export:1,report:2},canonical_references:4,invalid_or_missing_references:0,available_hashes:3,unavailable_hashes:1,invalid_or_missing_hashes:0,available_sizes:2,unavailable_sizes:2,invalid_or_missing_sizes:0});
 assert.deepEqual(r.items[0],{family:'document',id:'d',reference_state:'canonical',expected_hash_state:'available',expected_size_state:'unavailable',expected_size_bytes:null,storage_check:'not_run',integrity_check:'not_run'});
 assert.equal(r.items[1].expected_hash_state,'unavailable');assert.equal(r.items[1].expected_size_state,'unavailable');assert.equal(r.items[1].expected_size_bytes,null);
 assert.equal(r.items[2].expected_size_bytes,200);assert.equal(r.items[3].expected_size_bytes,300);
 const output=JSON.stringify(r);
 for(const hidden of [document.object_key,exp.object_key,published.object_key,revoked.object_key,hash,another,'PRIVATE-DOCUMENT','secret@example.invalid','SECRET_TEXT','PRIVATE-REFERENCE','PRIVATE-REPORT','object_key','sha256','workspace_id','client_id'])assert.ok(!output.includes(hidden));
 assert.equal(buildRecoveryManifestPreview([],scope).summary.total,0);assert.equal(buildRecoveryManifestPreview([],scope).completeness,'not_established');
});

test('bad metadata is visible without leaking arbitrary key or hash values',()=>{
 const records=[row('document','one',{object_key:'other-cabinet/other-company/file',sha256:'private-invalid-hash'}),
  row('report','two',{object_key:null,sha256:null,size_bytes:null}),
  row('report','three',{sha256:hash+'\n',size_bytes:0}),
  row('report','four',{sha256:hash,size_bytes:RECOVERY_INTEGRITY_LIMITS.fileBytes+1}),
  row('export','five',{object_key:''})];
 const r=buildRecoveryManifestPreview(records,scope);
 assert.deepEqual(r.items.map(x=>x.reference_state),['invalid','missing','canonical','canonical','missing']);
 assert.deepEqual(r.items.map(x=>x.expected_hash_state),['invalid','missing','invalid','available','unavailable']);
 assert.deepEqual(r.items.map(x=>x.expected_size_state),['unavailable','missing','invalid','invalid','unavailable']);
 assert.equal(r.summary.invalid_or_missing_references,3);
 assert.equal(r.summary.invalid_or_missing_hashes,3);
 assert.equal(r.summary.invalid_or_missing_sizes,3);
 assert.ok(!JSON.stringify(r).includes('other-cabinet'));assert.ok(!JSON.stringify(r).includes('private-invalid-hash'));
 assert.equal(inspectRecoveryReference(row('document','d',{sha256:hash.toUpperCase()}),scope).expected_hash_state,'invalid');
});

test('selected firm scope, duplicates, malformed IDs and cap fail without partial manifest',()=>{
 assert.throws(()=>buildRecoveryManifestPreview([],{}),code('scope'));
 assert.throws(()=>buildRecoveryManifestPreview(null,scope),code('row'));
 assert.throws(()=>buildRecoveryManifestPreview([row('document','a'),row('document','b',{workspace_id:'foreign'})],scope),code('scope'));
 assert.throws(()=>buildRecoveryManifestPreview([row('document','a'),row('report','b',{client_id:'foreign'})],scope),code('scope'));
 assert.throws(()=>buildRecoveryManifestPreview([row('document','a'),row('document','a')],scope),code('duplicate'));
 assert.throws(()=>buildRecoveryManifestPreview([{...row('document','a'),id:'a\n'}],scope),code('row'));
 assert.throws(()=>buildRecoveryManifestPreview([row('unknown','a')],scope),code('row'));
 const conflict={workspaceId:scope.workspaceId,clientId:'exports'};
 const r={workspace_id:conflict.workspaceId,client_id:'exports',id:'same'};
 assert.throws(()=>buildRecoveryManifestPreview([{...r,family:'document'},{...r,family:'export'}],conflict),code('duplicate'));
 const max=Array.from({length:RECOVERY_INTEGRITY_LIMITS.rows},(_,i)=>row('document','x'+i,{sha256:hash}));
 assert.equal(buildRecoveryManifestPreview(max,scope).summary.total,max.length);
 assert.throws(()=>buildRecoveryManifestPreview([...max,row('document','over')],scope),code('limit'));
});

test('synthetic observation separates presence, hash/size comparisons and unavailable historical export metadata',()=>{
 const doc=row('document','d',{sha256:hash}),rep=row('report','r',{sha256:hash,size_bytes:200});
 const obs={sha256:hash,size_bytes:200};
 assert.equal(verifyRecoveryObservation(doc,undefined,scope).storage_check,'not_run');
 assert.equal(verifyRecoveryObservation(doc,null,scope).storage_check,'missing');
 const matched=verifyRecoveryObservation(doc,obs,scope);
 assert.equal(matched.integrity_check,'recorded_metadata_match');assert.equal(matched.hash_check,'match');assert.equal(matched.size_check,'not_available');
 assert.equal(verifyRecoveryObservation(doc,{sha256:another,size_bytes:200},scope).integrity_check,'mismatch');
 const reportMatch=verifyRecoveryObservation(rep,obs,scope);
 assert.equal(reportMatch.integrity_check,'recorded_metadata_match');assert.equal(reportMatch.size_check,'match');
 assert.equal(verifyRecoveryObservation(rep,{sha256:hash,size_bytes:199},scope).integrity_check,'mismatch');
 assert.equal(verifyRecoveryObservation({...rep,size_bytes:null},obs,scope).integrity_check,'not_available');
 const exp=verifyRecoveryObservation(row('export','e',{sha256:hash,size_bytes:200}),obs,scope);
 assert.equal(exp.storage_check,'observed');assert.equal(exp.integrity_check,'not_available');assert.equal(exp.hash_check,'not_available');assert.equal(exp.size_check,'not_available');
 const blocked=verifyRecoveryObservation({...doc,object_key:'other/secret/key'},obs,scope);
 assert.equal(blocked.storage_check,'reference_blocked');assert.equal(blocked.observed_size_bytes,null);
 assert.ok(!JSON.stringify(blocked).includes('other/secret/key'));
 assert.ok(!JSON.stringify(matched).includes(hash));
 assert.throws(()=>verifyRecoveryObservation(doc,{...obs,size_bytes:0},scope),code('observation'));
 assert.throws(()=>verifyRecoveryObservation(doc,{...obs,sha256:hash+'\n'},scope),code('observation'));
 assert.throws(()=>verifyRecoveryObservation(doc,{...obs,etag:'other'},scope),code('observation'));
 assert.throws(()=>verifyRecoveryObservation(doc,{...obs,size_bytes:RECOVERY_INTEGRITY_LIMITS.fileBytes+1},scope),code('observation'));
});
