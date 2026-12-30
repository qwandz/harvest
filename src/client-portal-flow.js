// Presentation only. Monthly values are from the scoped checklist response,
// never inferred from a truncated list or an unsuccessful request.
export function clientPortalMetrics(packet){
 const integer=x=>Number.isSafeInteger(x)&&x>=0?x:null;
 const total=integer(packet?.total),received=integer(packet?.received),verified=integer(packet?.verified),correction=integer(packet?.correction),unavailable=integer(packet?.unavailable);
 return {total,received,verified,attention:correction===null||unavailable===null?null:correction+unavailable};
}
export function clientRequestAttention(counts){
 const keys=['waiting','correction','unavailable'];
 return keys.every(k=>Number.isSafeInteger(counts?.[k])&&counts[k]>=0)?keys.reduce((s,k)=>s+counts[k],0):null;
}
// Changing the type for the batch fills the unassigned/default rows. A
// document whose type was manually changed retains its individual type.
export function updateClientBatchKind(rows,previous,next){
 for(const row of rows)if(!row.kind||row.kind===previous&&!row.kindExplicit)row.kind=next;
}
