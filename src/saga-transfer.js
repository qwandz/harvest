// D1 runs each batch transactionally. A lost claim must not release another sender's lock.
export async function claimTransfer({db,stmt,workspace,user,id,encrypted}){
 const results=await db.batch([
  stmt(`UPDATE saga_connections SET state='sending',updated_at=CURRENT_TIMESTAMP
   WHERE workspace_id=? AND state='ready' AND encrypted=?
   AND EXISTS(SELECT 1 FROM exports WHERE workspace_id=? AND id=? AND saga_state='not_sent')
   AND NOT EXISTS(SELECT 1 FROM export_evidence_reviews WHERE export_id=?)
   AND NOT EXISTS(SELECT 1 FROM saga_import_attempts WHERE export_id=? OR (workspace_id=? AND retry_at>unixepoch()))`,
   workspace,encrypted,workspace,id,id,id,workspace),
  stmt("UPDATE exports SET saga_state='sending' WHERE workspace_id=? AND id=? AND changes()=1",workspace,id),
  stmt("INSERT INTO saga_import_attempts(export_id,workspace_id,actor) SELECT ?,?,? WHERE changes()=1",id,workspace,user)
 ]);
 return results[2].meta.changes===1;
}

export async function finishTransfer({db,stmt,workspace,user,id,encrypted},next,result,event){
 const results=await db.batch([
  stmt(`UPDATE saga_connections SET state=?,encrypted=?,updated_at=CURRENT_TIMESTAMP
   WHERE workspace_id=? AND state='sending' AND encrypted=?
   AND EXISTS(SELECT 1 FROM exports WHERE workspace_id=? AND id=? AND saga_state='sending')`,
   result.reauthorize?'reauthorize':'ready',next,workspace,encrypted,workspace,id),
  stmt("UPDATE exports SET saga_state=?,saga_sent_at=CURRENT_TIMESTAMP WHERE workspace_id=? AND id=? AND changes()=1",result.state,workspace,id),
  stmt("UPDATE saga_import_attempts SET http_status=?,retry_at=? WHERE workspace_id=? AND export_id=? AND changes()=1",
   result.httpStatus,result.retryAfter?Math.floor(Date.now()/1000)+result.retryAfter:null,workspace,id),
  stmt("INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE changes()=1",
   event,workspace,user,'saga.'+result.state,id,String(result.httpStatus))
 ]);
 return results[3].meta.changes===1;
}

export async function interruptTransfer({db,stmt,workspace,user},started,event){
 const [lock]=await db.batch([
  stmt(`UPDATE saga_connections SET state='reauthorize',updated_at=CURRENT_TIMESTAMP
   WHERE workspace_id=? AND state='sending' AND updated_at=? AND updated_at<=datetime('now','-10 minutes')`,workspace,started),
  stmt("INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'saga.unknown',COALESCE((SELECT id FROM exports WHERE workspace_id=? AND saga_state='sending' LIMIT 1),?),'transfer interrupted' WHERE changes()=1",
   event,workspace,user,workspace,workspace),
  stmt("UPDATE exports SET saga_state='unknown' WHERE workspace_id=? AND saga_state='sending' AND changes()=1",workspace)
 ]);
 return lock.meta.changes===1;
}
