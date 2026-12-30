// Owner-only private home activity. Read source records directly; never create
// a second copy of messages, file contents, or customer details.
export const CLIENT_ACTIVITY_LIMIT=20;
const paths=new Set(['/api/hub/client-activity','/api/hub/client-activity/document-seen']);
const idPattern=/^[a-f0-9-]{36}$/i;
// Source rows and authors must match the same cabinet, and uploads must have
// originated from a portal account rather than an accountant or ANAF import.
const documentSource=`documents d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id
 JOIN users a ON a.id=d.uploader AND a.workspace_id=d.workspace_id AND a.role='client'
 AND (a.client_id=d.client_id OR a.client_id IS NULL)`;
export async function handleClientActivity(req,env,u,h){
 const url=new URL(req.url),p=url.pathname;if(!paths.has(p))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 h.ok(!url.search,'Filtre nepermise.');
 if(p==='/api/hub/client-activity'&&req.method==='GET'){
  // Disjoint unread/recent branches let the existing sequence/created-at
  // indexes skip old, already acknowledged records during each home refresh.
  const result=await h.all(env,`WITH incoming AS (
   SELECT 'message' AS kind,m.id,m.client_id,c.name AS client_name,COALESCE(a.name,'Client') AS author_name,
    substr(m.body,1,160) AS preview,m.created_at,1 AS unread,m.seq AS sequence,NULL AS document_kind
   FROM clients c LEFT JOIN client_message_reads r ON r.workspace_id=c.workspace_id AND r.client_id=c.id AND r.user_id=?
   JOIN client_messages m INDEXED BY client_messages_unread ON m.workspace_id=c.workspace_id AND m.client_id=c.id AND m.author_role='client' AND m.seq>COALESCE(r.last_seen_seq,0)
   LEFT JOIN users a ON a.id=m.author_id AND a.workspace_id=m.workspace_id AND a.role='client' AND (a.client_id=m.client_id OR a.client_id IS NULL)
   WHERE c.workspace_id=?
   UNION ALL
   SELECT 'message',m.id,m.client_id,c.name,COALESCE(a.name,'Client'),substr(m.body,1,160),m.created_at,0,m.seq,NULL
   FROM client_messages m INDEXED BY client_activity_messages JOIN clients c ON c.id=m.client_id AND c.workspace_id=m.workspace_id
   LEFT JOIN users a ON a.id=m.author_id AND a.workspace_id=m.workspace_id AND a.role='client' AND (a.client_id=m.client_id OR a.client_id IS NULL)
   JOIN client_message_reads r ON r.workspace_id=m.workspace_id AND r.client_id=m.client_id AND r.user_id=? AND r.last_seen_seq>=m.seq
   WHERE m.workspace_id=? AND m.author_role='client' AND m.created_at>=datetime('now','-7 days')
   UNION ALL
   SELECT 'document',d.id,d.client_id,c.name,a.name,substr(d.name,1,160),d.created_at,1,0,d.kind
   FROM ${documentSource}
   LEFT JOIN client_activity_document_reads seen ON seen.workspace_id=d.workspace_id AND seen.document_id=d.id AND seen.user_id=?
   WHERE d.workspace_id=? AND d.source='upload' AND d.status='review' AND seen.document_id IS NULL
   UNION ALL
   SELECT 'document',d.id,d.client_id,c.name,a.name,substr(d.name,1,160),d.created_at,0,0,d.kind
   FROM ${documentSource}
   LEFT JOIN client_activity_document_reads seen ON seen.workspace_id=d.workspace_id AND seen.document_id=d.id AND seen.user_id=?
   WHERE d.workspace_id=? AND d.source='upload' AND d.created_at>=datetime('now','-7 days') AND (d.status<>'review' OR seen.document_id IS NOT NULL)
  ) SELECT kind,id,client_id,client_name,author_name,preview,created_at,unread,document_kind,
    ROW_NUMBER() OVER(PARTITION BY client_id ORDER BY unread DESC,created_at DESC,sequence DESC,kind,id DESC) AS company_rank,
    COUNT(*) OVER(PARTITION BY client_id) AS company_total,
    SUM(CASE WHEN kind='message' AND unread=1 THEN 1 ELSE 0 END) OVER(PARTITION BY client_id) AS company_unread_messages,
    SUM(CASE WHEN kind='document' AND unread=1 THEN 1 ELSE 0 END) OVER(PARTITION BY client_id) AS company_unread_documents,
    COUNT(*) OVER() AS total,SUM(CASE WHEN kind='message' AND unread=1 THEN 1 ELSE 0 END) OVER() AS unread_messages,
    SUM(CASE WHEN kind='document' AND unread=1 THEN 1 ELSE 0 END) OVER() AS unread_documents
   FROM incoming ORDER BY unread DESC,(company_rank=1) DESC,created_at DESC,sequence DESC,kind,id DESC LIMIT ${CLIENT_ACTIVITY_LIMIT}`,
   u.id,u.workspace_id,u.id,u.workspace_id,u.id,u.workspace_id,u.id,u.workspace_id);
  const totals=result[0]||{},items=result.map(({total,unread_messages,unread_documents,company_rank,...row})=>row);
  return h.json({items,total:totals.total??0,unread_messages:totals.unread_messages??0,unread_documents:totals.unread_documents??0});
 }
 if(p==='/api/hub/client-activity/document-seen'&&req.method==='POST'){
  // Small bounded request; an arbitrary ID cannot acknowledge another firm's
  // data or update a document's state. Duplicate acknowledgement is harmless.
  const reader=req.body?.getReader();let data='',n=0;const dec=new TextDecoder();
  if(!reader)throw h.err(400,'Cerere invalidă.');
  try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.byteLength;if(n>1024){await reader.cancel();throw h.err(413,'Cerere prea mare.')}data+=dec.decode(value,{stream:true})}data+=dec.decode()}finally{reader.releaseLock()}
  let b;try{b=JSON.parse(data)}catch{throw h.err(400,'Cerere invalidă.')}
  h.ok(b&&Object.keys(b).length===1&&typeof b.document_id==='string'&&idPattern.test(b.document_id),'Document invalid.');
  const d=await h.first(env,`SELECT d.id FROM ${documentSource} WHERE d.workspace_id=? AND d.id=? AND d.source='upload'`,u.workspace_id,b.document_id);
  if(!d)throw h.err(404,'Document indisponibil.');
  await h.run(env,`INSERT INTO client_activity_document_reads(workspace_id,user_id,document_id)
   SELECT d.workspace_id,?,d.id FROM ${documentSource} WHERE d.workspace_id=? AND d.id=? AND d.source='upload'
   ON CONFLICT(workspace_id,user_id,document_id) DO NOTHING`,u.id,u.workspace_id,d.id);
  return h.json({ok:true});
 }
 return h.json({error:'Metodă nepermisă.'},405);
}
