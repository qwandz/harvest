export async function closeInventory(env,h,[workspace,client],period,version){
 const seal=await h.first(env,`SELECT s.id,s.version,i.originals,i.approved_by FROM work_month_seals s
  LEFT JOIN close_inventories i ON s.id=i.seal_id
  WHERE s.workspace_id=? AND s.client_id=? AND s.period=? AND s.version<=? AND s.state='sealed'
  ORDER BY s.version DESC LIMIT 1`,workspace,client,period,version);
 if(!seal||seal.originals==null)return null;
 const changes=await h.all(env,`WITH active AS (
   SELECT id,sha256,status,kind,updated_at FROM documents WHERE workspace_id=? AND client_id=? AND intake_period=?
  ), frozen AS (SELECT * FROM close_originals WHERE seal_id=?),
  drift AS (
   SELECT d.id,CASE WHEN f.original_id IS NULL THEN 'added' ELSE 'changed' END reason
   FROM active d LEFT JOIN frozen f ON f.original_id=d.id
   WHERE f.original_id IS NULL OR f.fingerprint IS NOT d.sha256 OR f.modified IS NOT d.updated_at
      OR f.status IS NOT d.status OR f.kind IS NOT d.kind
   UNION ALL SELECT f.original_id,'missing' FROM frozen f LEFT JOIN active d ON d.id=f.original_id WHERE d.id IS NULL
  ) SELECT id,reason,count(*) OVER() total FROM drift ORDER BY reason,id LIMIT 25`,workspace,client,period,seal.id);
 const exports=await h.all(env,`SELECT saga_state,count(*) amount FROM exports e WHERE workspace_id=? AND client_id=?
  AND EXISTS(SELECT 1 FROM json_each(CASE WHEN json_valid(e.document_ids) THEN e.document_ids ELSE '[]' END) item
   JOIN close_originals f ON f.seal_id=? AND f.original_id=item.value)
  GROUP BY saga_state ORDER BY saga_state`,workspace,client,seal.id);
 return {...seal,changes,total:changes[0]?.total??0,exports};
}
