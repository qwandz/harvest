// Pure model for the three R2 object families stored by Harvest.
// No R2 access, credentials, backup execution, deletion or restore. A canonical
// reference only establishes a metadata shape, not existence or integrity.
export const RECOVERY_INTEGRITY_LIMITS=Object.freeze({rows:100,fileBytes:10_000_000,segmentChars:128});
export const RECOVERY_INTEGRITY_VERSION=1;
const families=new Set(['document','export','report']);
const segment=v=>typeof v==='string'&&v.length>=1&&v.length<=RECOVERY_INTEGRITY_LIMITS.segmentChars&&!/[^A-Za-z0-9_-]/.test(v);
const sha=v=>typeof v==='string'&&v.length===64&&/^[a-f0-9]{64}$/.test(v);
const size=(v,min=1)=>Number.isSafeInteger(v)&&v>=min&&v<=RECOVERY_INTEGRITY_LIMITS.fileBytes;
const errors={
 scope:'Selectați un singur cabinet și o singură firmă autorizată.',
 row:'Referință de stocare nesuportată.',
 limit:'Inventarul depășește limita locală; nu s-a produs un rezultat parțial.',
 duplicate:'Inventarul conține referințe duplicate sau ambigue.',
 observation:'Observația de integritate este invalidă sau peste limita locală.'
};
export class RecoveryIntegrityError extends Error{
 constructor(code){super(errors[code]);this.name='RecoveryIntegrityError';this.code=code}
}
const fail=code=>{throw new RecoveryIntegrityError(code)};
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
function validateScope(scope){
 if(!object(scope)||!segment(scope.workspaceId)||!segment(scope.clientId))fail('scope');
}
function assertRowScope(row,scope){
 validateScope(scope);
 if(!object(row)||!families.has(row.family)||!segment(row.id)||!segment(row.workspace_id)||!segment(row.client_id))fail('row');
 if(row.workspace_id!==scope.workspaceId||row.client_id!==scope.clientId)fail('scope');
}
// Internal canonical key only. This function does not authorize the caller:
// always independently scope SQL and check row ownership before using keys.
export function canonicalRecoveryObjectKey(family,row){
 if(!families.has(family)||!object(row)||!segment(row.workspace_id)||!segment(row.client_id)||!segment(row.id))return null;
 const {workspace_id:w,client_id:c,id}=row;
 if(family==='document')return w+'/'+c+'/'+id;
 if(family==='export')return w+'/exports/'+id;
 return w+'/'+c+'/reports/'+id;
}
export function inspectRecoveryReference(row,scope){
 assertRowScope(row,scope);
 const expected=canonicalRecoveryObjectKey(row.family,row);
 const reference_state=row.object_key===expected?'canonical':row.object_key==null||row.object_key===''?'missing':'invalid';
 // Authoritative document metadata has a SHA, but no persisted byte size.
 // Report metadata has both. Legacy export metadata has neither; never promote
 // a caller-supplied digest (including ETag) to a historical expected hash.
 const expected_hash_state=row.family==='export'?'unavailable':row.sha256==null||row.sha256===''?'missing':sha(row.sha256)?'available':'invalid';
 const expected_size_state=row.family!=='report'?'unavailable':row.size_bytes==null?'missing':size(row.size_bytes,6)?'available':'invalid';
 return {
  family:row.family,id:row.id,reference_state,expected_hash_state,expected_size_state,
  expected_size_bytes:expected_size_state==='available'?row.size_bytes:null,
  storage_check:'not_run',integrity_check:'not_run'
 };
}
// Only a bounded, all-or-nothing preview of one explicitly selected firm's
// caller-provided D1 records. Does not assert that all rows were supplied.
export function buildRecoveryManifestPreview(rows,scope){
 validateScope(scope);
 if(!Array.isArray(rows))fail('row');
 if(rows.length>RECOVERY_INTEGRITY_LIMITS.rows)fail('limit');
 const seen=new Set(),items=[];
 for(const row of rows){
  const item=inspectRecoveryReference(row,scope),key=canonicalRecoveryObjectKey(row.family,row);
  if(seen.has(key))fail('duplicate');seen.add(key);items.push(item);
 }
 const summary={
  total:items.length,
  families:Object.fromEntries([...families].map(f=>[f,items.filter(x=>x.family===f).length])),
  canonical_references:items.filter(x=>x.reference_state==='canonical').length,
  invalid_or_missing_references:items.filter(x=>x.reference_state!=='canonical').length,
  available_hashes:items.filter(x=>x.expected_hash_state==='available').length,
  unavailable_hashes:items.filter(x=>x.expected_hash_state==='unavailable').length,
  invalid_or_missing_hashes:items.filter(x=>['invalid','missing'].includes(x.expected_hash_state)).length,
  available_sizes:items.filter(x=>x.expected_size_state==='available').length,
  unavailable_sizes:items.filter(x=>x.expected_size_state==='unavailable').length,
  invalid_or_missing_sizes:items.filter(x=>['invalid','missing'].includes(x.expected_size_state)).length
 };
 return {model_version:RECOVERY_INTEGRITY_VERSION,scope:'selected_client_metadata',cap:RECOVERY_INTEGRITY_LIMITS.rows,
  storage_check:'not_run',backup_check:'not_run',completeness:'not_established',items,summary};
}
// The caller must actually read/hash bytes to produce this observation; this
// helper performs no I/O. undefined = not checked, null = explicitly not found.
// A size match alone never passes integrity. An export hash may be computed at
// backup time for a fresh manifest, but no original historical digest exists.
export function verifyRecoveryObservation(row,observation,scope){
 const item=inspectRecoveryReference(row,scope);
 const base={...item,observed_size_bytes:null,hash_check:'not_run',size_check:'not_run'};
 if(item.reference_state!=='canonical')return {...base,storage_check:'reference_blocked',integrity_check:'reference_blocked'};
 if(observation===undefined)return base;
 if(observation===null)return {...base,storage_check:'missing',integrity_check:'not_available'};
 if(!object(observation)||!size(observation.size_bytes)||!sha(observation.sha256)||Object.keys(observation).some(k=>k!=='size_bytes'&&k!=='sha256'))fail('observation');
 const hash_check=item.expected_hash_state==='available'?(row.sha256===observation.sha256?'match':'mismatch'):'not_available';
 const size_check=item.expected_size_state==='available'?(row.size_bytes===observation.size_bytes?'match':'mismatch'):'not_available';
 const integrity_check=hash_check==='mismatch'||size_check==='mismatch'?'mismatch':
  hash_check==='match'&&(row.family!=='report'||size_check==='match')?'recorded_metadata_match':'not_available';
 return {...base,storage_check:'observed',integrity_check,observed_size_bytes:observation.size_bytes,hash_check,size_check};
}
