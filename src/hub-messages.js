// Client/accountant conversation routes. The worker authenticates the caller,
// checks request origin and reserves pilot write quotas before dispatch.
const PAGE=50;
const routes=new Set(['/api/hub/messages','/api/hub/messages/read','/api/hub/unread']);
const conversationId=(value,h)=>{h.ok(typeof value==='string'&&value.length>0&&value.length<=128,'Alegeți un client.');return value;};
const messageId=(value,h)=>{h.ok(typeof value==='string'&&/^[a-f0-9-]{36}$/i.test(value),'Identificator mesaj invalid.');return value;};
const bodyJSON=async(req,h)=>{
 // The global request cap also allows document uploads. Chat is deliberately
 // much smaller; bound the actual stream even if Content-Length is absent.
 if(Number(req.headers.get('content-length')||0)>20_000)throw h.err(413,'Mesaj prea mare.');
 const reader=req.body?.getReader();
 if(!reader)throw h.err(400,'Mesaj invalid.');
 const dec=new TextDecoder();let bytes=0,text='';
 try{for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>20_000){await reader.cancel();throw h.err(413,'Mesaj prea mare.');}text+=dec.decode(value,{stream:true});}text+=dec.decode();}
 catch(e){if(e.status)throw e;throw h.err(400,'Mesaj invalid.');}finally{reader.releaseLock();}
 let input;try{input=JSON.parse(text);}catch{throw h.err(400,'Mesaj invalid.');}
 h.ok(input&&typeof input==='object'&&!Array.isArray(input),'Mesaj invalid.');
 return input;
};

export async function handleHubMessages(req,env,u,h){
 const url=new URL(req.url),p=url.pathname,m=req.method;
 if(!routes.has(p))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');
 if(!['accountant','client'].includes(u.role))throw h.err(403,'Acces nepermis.');
 const opposite=u.role==='accountant'?'client':'accountant';
 if(p==='/api/hub/unread'&&m==='GET'){
  // Exact workspace and client scoping before counting. A client sees only
  // their firm's conversation, and counts contain no other-client metadata.
  const clients=await h.all(env,`SELECT c.id AS client_id,COUNT(cm.seq) AS unread
   FROM clients c
   LEFT JOIN client_message_reads r ON r.workspace_id=c.workspace_id AND r.client_id=c.id AND r.user_id=?
   LEFT JOIN client_messages cm ON cm.workspace_id=c.workspace_id AND cm.client_id=c.id AND cm.author_role=? AND cm.seq>COALESCE(r.last_seen_seq,0)
   WHERE c.workspace_id=?${u.role==='client'?' AND c.id=?':''}
   GROUP BY c.id ORDER BY c.id`,u.id,opposite,u.workspace_id,...(u.role==='client'?[u.client_id]:[]));
  return h.json({clients});
 }
 if(p==='/api/hub/messages'&&m==='GET'){
  const client=await h.checkClient(env,u,conversationId(url.searchParams.get('client'),h));
  let cursor=null;
  const before=url.searchParams.get('before');
  if(before!==null){
   const row=await h.first(env,'SELECT seq FROM client_messages WHERE id=? AND workspace_id=? AND client_id=?',messageId(before,h),u.workspace_id,client.id);
   if(!row)throw h.err(404,'Mesaj inexistent.');
   cursor=row.seq;
  }
  const rows=await h.all(env,`SELECT cm.id,cm.author_role,COALESCE(a.name,'Utilizator') AS author_name,cm.body,d.id AS document_id,d.name AS document_name,cm.created_at
   FROM client_messages cm
   LEFT JOIN users a ON a.id=cm.author_id AND a.workspace_id=cm.workspace_id AND a.role=cm.author_role AND (cm.author_role='accountant' OR a.client_id=cm.client_id)
   LEFT JOIN documents d ON d.id=cm.document_id AND d.workspace_id=cm.workspace_id AND d.client_id=cm.client_id
   WHERE cm.workspace_id=? AND cm.client_id=?${cursor===null?'':' AND cm.seq<?'}
   ORDER BY cm.seq DESC LIMIT ${PAGE+1}`,u.workspace_id,client.id,...(cursor===null?[]:[cursor]));
  const more=rows.length>PAGE,messages=rows.slice(0,PAGE).reverse();
  const count=await h.first(env,`SELECT COUNT(*) AS unread FROM client_messages cm
   WHERE cm.workspace_id=? AND cm.client_id=? AND cm.author_role=?
    AND cm.seq>COALESCE((SELECT last_seen_seq FROM client_message_reads WHERE workspace_id=? AND client_id=? AND user_id=?),0)`,
   u.workspace_id,client.id,opposite,u.workspace_id,client.id,u.id);
  return h.json({messages,older:more?messages[0].id:null,unread:count?.unread??0,last:messages.at(-1)?.id??null});
 }
 if(p==='/api/hub/messages'&&m==='POST'){
  await h.limit(req,env,'hub-message');
  const b=await bodyJSON(req,h),client=await h.checkClient(env,u,conversationId(b.client_id,h));
  h.ok(typeof b.text==='string'&&b.text.trim().length>0&&b.text.trim().length<=2000,'Scrieți un mesaj de maximum 2.000 de caractere.');
  const text=b.text.trim();
  let documentId=null;
  if(b.document_id!==undefined&&b.document_id!==null&&b.document_id!==''){
   h.ok(typeof b.document_id==='string'&&b.document_id.length<=128,'Identificator document invalid.');
   const d=await h.first(env,'SELECT id FROM documents WHERE id=? AND workspace_id=? AND client_id=?',b.document_id,u.workspace_id,client.id);
   if(!d)throw h.err(404,'Document inexistent.');
   documentId=d.id;
  }
  const id=h.uuid();
  await env.DB.batch([
   h.sql(env,'INSERT INTO client_messages(id,workspace_id,client_id,author_id,author_role,body,document_id) VALUES(?,?,?,?,?,?,?)',id,u.workspace_id,client.id,u.id,u.role,text,documentId),
   h.audit(env,u,'hub.message_sent',id,'')
  ]);
  return h.json({id},201);
 }
 if(p==='/api/hub/messages/read'&&m==='POST'){
  await h.limit(req,env,'hub-read');
  const b=await bodyJSON(req,h),client=await h.checkClient(env,u,conversationId(b.client_id,h));
  const row=await h.first(env,'SELECT seq FROM client_messages WHERE id=? AND workspace_id=? AND client_id=?',messageId(b.message_id,h),u.workspace_id,client.id);
  if(!row)throw h.err(404,'Mesaj inexistent.');
  // Never acknowledge a message that arrived after the selected message.
  // An older tab can only move the pointer forward or leave it unchanged.
  await h.run(env,`INSERT INTO client_message_reads(workspace_id,client_id,user_id,last_seen_seq)
   VALUES(?,?,?,?) ON CONFLICT(workspace_id,client_id,user_id) DO UPDATE SET
   last_seen_seq=excluded.last_seen_seq,updated_at=CURRENT_TIMESTAMP
   WHERE client_message_reads.last_seen_seq<excluded.last_seen_seq`,u.workspace_id,client.id,u.id,row.seq);
  return h.json({ok:true});
 }
 return h.json({error:'Metodă nepermisă.'},405);
}
