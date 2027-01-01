import {accountingDay} from './workflow.js';
import {waitingLessons} from './assistant.js';
import {fundingNotices} from './funding-match.js';
import {lateCopies} from './original-copies.js';
import {lawNotices} from './law-watch.js';
import {alertSQL,trailSQL,alertWindow} from './daily-alerts.js';
const plural=(n,one,many)=>n===1?'1 '+one:n+(n%100>=20||n%100===0&&n?' de ':' ')+many;
/** Where the work waits: menu entry, then firm, then the firm's button. */
export function trailOf({due=[],clients=[],saga=[],failed=[],auto=null,forms=[],funds=[]}){
 const out=[],add=(route,act,x,n,urgent=false,month='')=>{if(n)out.push({route,act,client:x.client_id||x.id||'',name:x.name||'',n,urgent:!!urgent,month})};
 for(const x of due)x.kind==='filing'?add('declaration-queue','client-declarations',x,x.n,x.urgent,x.month):add('home','',x,x.n,x.urgent);
 for(const x of clients){add('hub','client-hub',x,x.messages);add('documents','client-docs',x,x.documents)}
 add('exports','',{},saga.length,true);add('connections','',{},failed.length+(auto?.state==='reauthorize'),auto?.state==='reauthorize');add('fiscal-news','',{},forms.length);for(const x of funds)add('grant-finder','client-funding',x,x.n,x.urgent);
 return out;
}
/** Everything of the cabinet that waits for a person. An item disappears when the work is done, not when it is read. */
export async function handleNotifications(req,env,u,h){
 if(new URL(req.url).pathname!=='/api/notifications')return null;h.accountant(u);if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const w=u.workspace_id,{today,through}=alertWindow(new Date(),3);
 const [due,clients,auto,saga,failed,forms,firms,late,lessons,funds]=await Promise.all([
  h.all(env,alertSQL,w,w,w,w,null,through,today,today),
  h.all(env,`SELECT c.id,c.name,
   (SELECT count(*) FROM client_messages m WHERE m.workspace_id=c.workspace_id AND m.client_id=c.id AND m.author_role='client' AND m.seq>coalesce((SELECT last_seen_seq FROM client_message_reads r WHERE r.workspace_id=c.workspace_id AND r.client_id=c.id AND r.user_id=?1),0)) messages,
   (SELECT count(*) FROM documents d JOIN users a ON a.id=d.uploader AND a.role='client' WHERE d.workspace_id=c.workspace_id AND d.client_id=c.id AND d.source='upload' AND d.status='review' AND NOT EXISTS(SELECT 1 FROM client_activity_document_reads r WHERE r.workspace_id=c.workspace_id AND r.user_id=?1 AND r.document_id=d.id)) documents
   FROM clients c WHERE c.workspace_id=?2 AND (messages>0 OR documents>0) ORDER BY c.name LIMIT 100`,u.id,w),
  h.first(env,"SELECT state FROM anaf_auto_sync WHERE workspace_id=? AND enabled=1",w),
  h.all(env,"SELECT e.id,e.saga_state,c.name FROM exports e JOIN clients c ON c.id=e.client_id AND c.workspace_id=e.workspace_id WHERE e.workspace_id=? AND e.saga_state IN ('rejected','unknown') ORDER BY e.created_at DESC LIMIT 20",w),
  h.all(env,"SELECT x.provider,count(*) n FROM integration_checks x JOIN clients c ON c.id=x.client_id AND c.workspace_id=x.workspace_id WHERE x.workspace_id=? AND x.state='failed' GROUP BY x.provider",w),
  h.all(env,'SELECT code,label,changed_at FROM anaf_form_watch WHERE changed_at IS NOT NULL ORDER BY code LIMIT 20'),
  h.all(env,trailSQL,w,w,w,w,null,through,today),
  lateCopies(env,h,w),
  waitingLessons(env,h,w),
  fundingNotices(env,h,w)
 ]);
 const items=[];
 if(auto?.state==='reauthorize')items.push({id:'anaf-auth',group:'work',urgent:true,title:'Autorizarea ANAF a expirat',text:'Importul automat este oprit.',route:'anaf'});
 for(const x of due)items.push({id:'due:'+x.kind+':'+x.name+':'+x.title+':'+x.due,group:'work',urgent:x.due<=today,title:x.name+' · '+x.title,text:x.due<today?'Termen depășit: '+x.due.split('-').reverse().join('.'):x.due===today?'Scadent azi':'Termen '+x.due.split('-').reverse().join('.'),route:'home',kind:x.kind,work:x.id,client:x.client_id,month:x.period});
 for(const x of saga)items.push({id:'saga:'+x.id+':'+x.saga_state,group:'work',urgent:true,title:x.name+' · lot SAGA',text:x.saga_state==='rejected'?'Respins de SAGA':'Rezultat necunoscut: verifică în SAGA înainte de retrimitere',route:'exports'});
 for(const x of failed)items.push({id:'check:'+x.provider,group:'work',urgent:false,title:'Conexiune '+x.provider.toUpperCase(),text:plural(x.n,'firmă fără acces confirmat','firme fără acces confirmat'),route:'connections'});
 for(const x of clients)items.push({id:'client:'+x.id+':'+x.messages+':'+x.documents,count:x.messages||x.documents,group:'clients',urgent:false,title:x.name,text:[x.messages&&plural(x.messages,'mesaj nou','mesaje noi'),x.documents&&plural(x.documents,'document nou','documente noi')].filter(Boolean).join(' · '),route:x.messages?'hub':'documents',client:x.id});
 for(const x of forms)items.push({id:'form:'+x.code+':'+x.changed_at,group:'news',urgent:false,title:'ANAF a schimbat formularul '+x.code,text:x.label,route:'fiscal-news'});
 if(late)items.push({id:'copies-late',group:'work',urgent:true,title:'Copia de siguranță întârzie',text:plural(late,'document așteaptă','documente așteaptă')+' a doua copie de peste 30 de minute',route:'recovery-integrity'});
 if(lessons)items.push({id:'lessons:'+lessons,count:lessons,group:'clients',urgent:false,title:'Harvest AI are nevoie de tine',text:plural(lessons,'întrebare de la clienți fără răspuns','întrebări de la clienți fără răspuns'),route:'assistant'});
 items.push(...funds.items);
 items.push(...lawNotices(accountingDay()));
 return h.json({today:accountingDay(),items,trail:trailOf({due:firms,clients,saga,failed,auto,forms,funds:funds.trail}),more:Math.max(0,(due[0]?.total??0)-due.length)});
}
