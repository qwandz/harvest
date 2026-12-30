// Never persist credentials in a report. Compare the encrypted connection in D1
// at the point where each observation, document or report would be committed.
export function accessGuard(workspace,client,pin){
 return [`EXISTS(SELECT 1 FROM anaf_connections ac JOIN clients firm ON firm.workspace_id=ac.workspace_id
  WHERE ac.workspace_id=? AND ac.app_revision=? AND ac.encrypted=? AND firm.id=? AND firm.cui=?)`,
  workspace,pin.revision,pin.encrypted,client.id,client.cui];
}

export function accessChanged(){
 return Object.assign(Error('Conexiunea ANAF sau firma s-a modificat. Repetă verificarea.'),{status:409,accessChanged:true});
}

export async function saveAccessCheck({db,stmt,workspace,user,event,client,pin},state,httpStatus,message){
 const [guard,...args]=accessGuard(workspace,client,pin);
 const [saved]=await db.batch([
  stmt(`INSERT INTO integration_checks(workspace_id,client_id,provider,state,http_status,message)
   SELECT ?,?,'anaf',?,?,? WHERE ${guard}
   ON CONFLICT(workspace_id,client_id,provider) DO UPDATE SET state=excluded.state,http_status=excluded.http_status,message=excluded.message,checked_at=CURRENT_TIMESTAMP`,
   workspace,client.id,state,httpStatus??null,message,...args),
  stmt("INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'anaf.checked',?,? WHERE changes()=1",
   event,workspace,user,client.id,state)
 ]);
 if(!saved.meta.changes)throw accessChanged();
 return {state,httpStatus:httpStatus??null,message};
}
