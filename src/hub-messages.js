// Client/accountant conversation routes. The worker authenticates the caller,
// checks request origin and reserves pilot write quotas before dispatch.
const PAGE=50;
const routes=new Set(['/api/hub/messages','/api/hub/messages/read','/api/hub/unread','/api/hub/conversations']);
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
 if(p==='/api/hub/conversations'&&m==='GET'){
  // The cabinet inbox is never exposed to portal or consultation-only staff.
  h.accountant(u);
  const allowed=new Set(['q','filter','sort','after']);
  for(const key of url.searchParams.keys())h.ok(allowed.has(key)&&url.searchParams.getAll(key).length===1,'Filtre de conversații invalide.');
  const q=(url.searchParams.get('q')??'').trim(),filter=url.searchParams.get('filter')??'all',sort=url.searchParams.get('sort')??'recent',after=url.searchParams.get('after');
  h.ok(q.length<=100&&['all','unread'].includes(filter)&&['recent','name'].includes(sort),'Filtre de conversații invalide.');
  if(after!==null)await h.checkClient(env,u,conversationId(after,h));
  // Normalize Romanian diacritics for SQLite's ASCII-only lower(), and treat
  // search as a literal substring rather than interpolation or LIKE wildcard.
  const fold=x=>x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  const normalized=fold(q);
  const foldSql=x=>`lower(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(replace(${x},'Ă','a'),'ă','a'),'Â','a'),'â','a'),'Î','i'),'î','i'),'Ș','s'),'ș','s'),'Ş','s'),'ş','s'),'Ț','t'),'ț','t'),'Ţ','t'),'ţ','t'))`;
  if(after!==null){
   const anchor=await h.first(env,`SELECT c.id FROM clients c WHERE c.workspace_id=? AND c.id=?
    AND (?='' OR instr(${foldSql('c.name')},?)>0 OR instr(c.cui,?)>0)
    ${filter==='unread'?`AND EXISTS(SELECT 1 FROM client_messages m WHERE m.workspace_id=c.workspace_id AND m.client_id=c.id AND m.author_role='client'
      AND m.seq>COALESCE((SELECT r.last_seen_seq FROM client_message_reads r WHERE r.workspace_id=c.workspace_id AND r.client_id=c.id AND r.user_id=?),0))`:''}`,
    u.workspace_id,after,normalized,normalized,normalized,...(filter==='unread'?[u.id]:[]));
   if(!anchor)throw h.err(409,'Lista conversațiilor s-a schimbat. Actualizează și reia căutarea.');
  }
  const rows=await h.all(env,`WITH scoped AS (
   SELECT c.id AS client_id,c.name,c.cui,COALESCE(m.seq,0) AS activity_seq,m.id AS last_id,m.author_role AS last_author_role,
    substr(m.body,1,120) AS preview,m.created_at AS last_at,
    (SELECT COUNT(*) FROM client_messages x WHERE x.workspace_id=c.workspace_id AND x.client_id=c.id AND x.author_role='client'
     AND x.seq>COALESCE((SELECT r.last_seen_seq FROM client_message_reads r WHERE r.workspace_id=c.workspace_id AND r.client_id=c.id AND r.user_id=?),0)) AS unread
   FROM clients c LEFT JOIN client_messages m ON m.seq=(SELECT MAX(y.seq) FROM client_messages y WHERE y.workspace_id=c.workspace_id AND y.client_id=c.id)
    AND m.workspace_id=c.workspace_id AND m.client_id=c.id
   WHERE c.workspace_id=? AND (?='' OR instr(${foldSql('c.name')},?)>0 OR instr(c.cui,?)>0)
  ) SELECT client_id,name,cui,last_id,last_author_role,preview,last_at,unread FROM scoped s
   WHERE (${filter==='all'?'1':'s.unread>0'})${after===null?'':sort==='recent'?' AND (s.activity_seq<(SELECT activity_seq FROM scoped WHERE client_id=?) OR (s.activity_seq=(SELECT activity_seq FROM scoped WHERE client_id=?) AND s.client_id>?))':' AND (s.name COLLATE NOCASE>(SELECT name FROM scoped WHERE client_id=?) COLLATE NOCASE OR (s.name COLLATE NOCASE=(SELECT name FROM scoped WHERE client_id=?) COLLATE NOCASE AND s.client_id>?))'}
   ORDER BY ${sort==='recent'?'activity_seq DESC,client_id':'name COLLATE NOCASE,client_id'} LIMIT 31`,u.id,u.workspace_id,normalized,normalized,normalized,...(after===null?[]:[after,after,after]));
  const summary=await h.first(env,`SELECT COUNT(*) AS unread_firms FROM clients c WHERE c.workspace_id=? AND EXISTS (
   SELECT 1 FROM client_messages m WHERE m.workspace_id=c.workspace_id AND m.client_id=c.id AND m.author_role='client'
   AND m.seq>COALESCE((SELECT r.last_seen_seq FROM client_message_reads r WHERE r.workspace_id=c.workspace_id AND r.client_id=c.id AND r.user_id=?),0))`,u.workspace_id,u.id);
  const conversations=rows.slice(0,30);return h.json({conversations,next:rows.length>30?conversations.at(-1).client_id:null,unread_firms:summary?.unread_firms??0});
 }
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
  const before=url.searchParams.get('before'),through=url.searchParams.get('through');
  h.ok(!(before!==null&&through!==null)&&url.searchParams.getAll('through').length<=1,'Alege o singură referință de mesaj.');
  if(through!==null)h.accountant(u);
  if(before!==null||through!==null){
   const row=await h.first(env,'SELECT seq FROM client_messages WHERE id=? AND workspace_id=? AND client_id=?',messageId(through??before,h),u.workspace_id,client.id);
   if(!row)throw h.err(404,'Mesaj inexistent.');
   cursor=row.seq;
  }
  const rows=await h.all(env,`SELECT cm.id,cm.author_role,COALESCE(a.name,'Utilizator') AS author_name,cm.body,d.id AS document_id,d.name AS document_name,cm.created_at,
   CASE WHEN cm.author_role=? THEN EXISTS(SELECT 1 FROM client_message_reads reads
    JOIN users recipient ON recipient.id=reads.user_id AND recipient.workspace_id=reads.workspace_id AND recipient.role=?
    WHERE reads.workspace_id=cm.workspace_id AND reads.client_id=cm.client_id AND reads.last_seen_seq>=cm.seq
    AND (recipient.role='accountant' OR recipient.client_id=cm.client_id)
    AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=recipient.id AND tm.workspace_id=recipient.workspace_id)) ELSE NULL END AS recipient_confirmed
   FROM client_messages cm
   LEFT JOIN users a ON a.id=cm.author_id AND a.workspace_id=cm.workspace_id AND a.role=cm.author_role AND (cm.author_role='accountant' OR a.client_id=cm.client_id)
   LEFT JOIN documents d ON d.id=cm.document_id AND d.workspace_id=cm.workspace_id AND d.client_id=cm.client_id
   WHERE cm.workspace_id=? AND cm.client_id=?${cursor===null?'':through!==null?' AND cm.seq<=?':' AND cm.seq<?'}
   ORDER BY cm.seq DESC LIMIT ${PAGE+1}`,u.role,opposite,u.workspace_id,client.id,...(cursor===null?[]:[cursor]));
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
