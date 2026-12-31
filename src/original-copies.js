// A second private copy of every stored file. Work is bounded, so each run finishes and the next one continues.
export const COPY_BATCH=15,CHECK_BATCH=10,RECHECK=7*86400,ORPHAN_KEEP=30*86400;
const KEYS="SELECT object_key,workspace_id FROM documents UNION ALL SELECT object_key,workspace_id FROM archived_documents UNION ALL SELECT object_key,workspace_id FROM exports UNION ALL SELECT object_key,workspace_id FROM hub_reports";
async function copyOne(env,key){
 const o=await env.FILES.get(key);if(!o)return null;
 // The storage refuses the copy if its bytes differ from the checksum of the original.
 await env.COPIES.put(key,o.body,{httpMetadata:o.httpMetadata,...(o.checksums?.md5?{md5:o.checksums.md5}:{})});
 const c=await env.COPIES.head(key);if(c?.size!==o.size)throw Error('copy not confirmed');return o.size;
}
/** Right after an upload. Whatever fails here is picked up by the scheduled run. */
export async function copyUpload(env,h,id){
 if(!env.COPIES)return false;
 try{
  const d=await h.first(env,'SELECT object_key,workspace_id FROM documents WHERE id=?',id);if(!d)return false;
  const size=await copyOne(env,d.object_key);if(size===null)return false;const now=h.now();
  // Deleted while it was being copied: the copy must not outlive the original.
  const row=await h.first(env,"INSERT INTO original_copies(object_key,workspace_id,state,size,copied_at,checked_at) SELECT ?1,?2,'copied',?3,?4,?4 WHERE EXISTS(SELECT 1 FROM documents WHERE object_key=?1 UNION ALL SELECT 1 FROM archived_documents WHERE object_key=?1) ON CONFLICT(object_key) DO UPDATE SET state='copied',size=excluded.size,copied_at=excluded.copied_at,checked_at=excluded.checked_at RETURNING object_key",d.object_key,d.workspace_id,size,now);
  if(!row)await env.COPIES.delete(d.object_key);return !!row;
 }catch{return false}
}
/** Papers received over the accepted 15 minutes ago, plus one more run, and still without a second copy. */
export const COPY_LIMIT=15*60,COPY_LATE=2*COPY_LIMIT;
export async function lateCopies(env,h,w){
 if(!env.COPIES)return 0;
 return (await h.first(env,"SELECT count(*) n FROM documents d WHERE d.workspace_id=? AND d.created_at<datetime(?,'unixepoch') AND NOT EXISTS(SELECT 1 FROM original_copies c WHERE c.object_key=d.object_key AND c.state='copied')",w,h.now()-COPY_LATE)).n;
}
export async function runOriginalCopies(env,h){
 if(!env.COPIES)return null;
 const now=h.now(),out={copied:0,missing:0,failed:0,checked:0,removed:0};
 // A file not found is tried again a day later and never blocks the others.
 const due=await h.all(env,`SELECT DISTINCT k.object_key,k.workspace_id FROM (${KEYS}) k LEFT JOIN original_copies c ON c.object_key=k.object_key WHERE k.object_key IS NOT NULL AND (c.object_key IS NULL OR c.state='missing' AND c.checked_at<?) LIMIT ?`,now-86400,COPY_BATCH);
 for(const d of due){
  try{const size=await copyOne(env,d.object_key);out[size===null?'missing':'copied']++;
   await h.run(env,"INSERT INTO original_copies(object_key,workspace_id,state,size,copied_at,checked_at) VALUES(?,?,?,?,?,?) ON CONFLICT(object_key) DO UPDATE SET state=excluded.state,size=excluded.size,copied_at=excluded.copied_at,checked_at=excluded.checked_at",d.object_key,d.workspace_id,size===null?'missing':'copied',size??0,now,now)}
  catch{out.failed++}
 }
 // Old copies are looked at again; one that vanished is made again by the next run.
 for(const c of await h.all(env,"SELECT object_key,size FROM original_copies WHERE state='copied' AND checked_at<? ORDER BY checked_at LIMIT ?",now-RECHECK,CHECK_BATCH)){
  const o=await env.COPIES.head(c.object_key);out.checked++;
  await (o?.size===c.size?h.run(env,'UPDATE original_copies SET checked_at=? WHERE object_key=?',now,c.object_key):h.run(env,'DELETE FROM original_copies WHERE object_key=?',c.object_key));
 }
 // A lost record must not take its copy with it at once: 30 days to notice and restore the database.
 await h.run(env,`UPDATE original_copies SET orphan_since=CASE WHEN object_key IN (SELECT object_key FROM (${KEYS}) WHERE object_key IS NOT NULL) THEN NULL ELSE ? END WHERE (orphan_since IS NULL)=(object_key NOT IN (SELECT object_key FROM (${KEYS}) WHERE object_key IS NOT NULL))`,now);
 for(const c of await h.all(env,'SELECT object_key FROM original_copies WHERE orphan_since<? LIMIT ?',now-ORPHAN_KEEP,CHECK_BATCH)){await dropCopy(env,h,c.object_key);out.removed++}
 return out;
}
/** A definitive deletion asked by a person also removes the copy, and confirms it. */
export async function dropCopy(env,h,key){
 if(!env.COPIES)return;await env.COPIES.delete(key);if(await env.COPIES.head(key))throw Error('copy still present');
 await h.run(env,'DELETE FROM original_copies WHERE object_key=?',key);
}
export async function copyStatus(env,h,w){
 if(!env.COPIES)return {enabled:false};
 const r=await h.first(env,"SELECT (SELECT count(*) FROM documents WHERE workspace_id=?1) total,(SELECT count(*) FROM documents d JOIN original_copies c ON c.object_key=d.object_key AND c.state='copied' WHERE d.workspace_id=?1) copied,(SELECT max(copied_at) FROM original_copies WHERE workspace_id=?1 AND state='copied') last",w);
 return {enabled:true,late:await lateCopies(env,h,w),...r};
}
