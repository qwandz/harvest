export function assignmentBatch(rows,ids,person){
 if(!person||!ids.length||ids.length>10||new Set(ids).size!==ids.length)throw Error('Selectează o persoană și între una și zece sarcini distincte.');
 return ids.map(id=>{
  const row=rows.find(x=>x.id===id);
  if(!row||row.assignee_user_id||row.candidates_over_limit||!['open','submitted'].includes(row.status)||!row.candidates.some(c=>c.id===person))
   throw Error('Verifică sarcina, responsabilul și accesul la firmă.');
  return {mode:'tasks',target_id:id,client_id:row.client_id,revision:row.revision,assignee_user_id:person,confirm:true};
 });
}
export async function applyAssignments(items,save,live){
 const failed=[],completed=[];
 for(const item of items){
  if(!live())return null;
  try{
   const result=await save(item);
   if(!result?.revision)throw Error('Salvare neconfirmată. Verifică lista.');
   completed.push(item.target_id);
  }catch(e){failed.push({item,message:e.message||'Verifică accesul și reîncarcă lista.'})}
 }
 return {failed,completed};
}
