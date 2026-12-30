// Read-only personal account history derived from existing audit events.
// No audit.detail or raw target is returned. Every displayed record resolves
// in the exact cabinet through a documented, action-specific source join.
import {validDueDate} from './workflow.js';
export const ACTIVITY_PAGE=50;
const TZ='Europe/Bucharest',dateFmt=new Intl.DateTimeFormat('en-CA',{timeZone:TZ,year:'numeric',month:'2-digit',day:'2-digit'});
export function activityLocalDay(date=new Date()){
 const p=Object.fromEntries(dateFmt.formatToParts(date).map(x=>[x.type,x.value]));return p.year+'-'+p.month+'-'+p.day;
}
export function shiftActivityDay(day,n){if(!validDueDate(day)||!Number.isInteger(n))return '';const d=new Date(day+'T00:00:00Z');d.setUTCDate(d.getUTCDate()+n);return d.toISOString().slice(0,10)}
// Locate both local midnights, not a fixed 24h UTC interval; this covers
// Romania's spring/fall DST transition days without guessing the UTC offset.
function localMidnight(day){
 const middle=Date.parse(day+'T00:00:00Z')/1000;let lo=middle-64800,hi=middle+64800;
 while(lo<hi){const m=Math.floor((lo+hi)/2);if(activityLocalDay(new Date(m*1000))<day)lo=m+1;else hi=m;}
 return new Date(lo*1000).toISOString().slice(0,19).replace('T',' ');
}
export function activityDayRange(day){if(!validDueDate(day))throw Error('Dată invalidă.');return {from:localMidnight(day),until:localMidnight(shiftActivityDay(day,1))};}
const id=v=>typeof v==='string'&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(v);
const timestamp=v=>typeof v==='string'&&/^20\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)&&Number.isFinite(Date.parse(v.replace(' ','T')+'Z'));
const labels=Object.freeze({
 'document.approved':['Document aprobat','document','check'],
 'document.edited':['Document actualizat','document','edit'],
 'document.reclassified':['Tip document schimbat','document','edit'],
 'document.received':['Document încărcat','document','upload'],
 'document.rejected':['Corectură solicitată','document','alert'],
 'document.archived':['Document arhivat','document','doc'],
 'document.restored':['Document restaurat','document','refresh'],
 'document.purged':['Document de test șters','document','alert'],
 'hub.message_sent':['Mesaj trimis','message','message'],
 'task.created':['Sarcină creată','task','calendar'],
 'task.documents_received':['Acte asociate solicitării','task','doc'],
 'task.updated':['Sarcină actualizată','task','calendar'],
 'task.completed':['Sarcină marcată finalizată','task','check'],
 'task.reopened':['Sarcină redeschisă','task','refresh'],
 'task.cancelled':['Sarcină marcată neaplicabilă','task','calendar'],
 'task.deadline_changed':['Termen modificat','task','calendar'],
 'declaration.created':['Fișă declarație creată','declaration','doc'],
 'declaration.updated':['Stare declarație consemnată','declaration','doc'],
 'export.created':['Export generat','export','download'],
 'bank.imported':['Extras bancar importat','bank','bank'],
 'bank.linked':['Tranzacție asociată','bank','bank'],
 'bank.unlinked':['Asociere bancară eliminată','bank','bank'],
 'report.published':['Raport publicat','report','doc'],
 'report.revoked':['Acces raport retras','report','doc'],
 'obligation.created':['Obligație comunicată','obligation','calendar'],
 'obligation.state':['Stare obligație actualizată','obligation','calendar'],
 'client.created':['Firmă adăugată','client','users'],
 'client_profile.saved':['Profil firmă salvat','client','users'],
 'invite.generated':['Invitație generată','client','users'],
 'task.template':['Listă lunară pregătită','monthly','calendar']
});
export const ACTIVITY_DESCRIPTORS=labels;
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true}),aad=enc.encode('harvest-personal-activity-v1');
const b64=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const unb64=s=>{if(typeof s!=='string'||s.length>1800||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('invalid');const b=atob(s.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-s.length%4)%4));return Uint8Array.from(b,x=>x.charCodeAt(0))};
async function cursorKey(token){return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode('activity-v1:'+token)),{name:'AES-GCM'},false,['encrypt','decrypt'])}
async function seal(key,page){const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,enc.encode(JSON.stringify(page)))),buf=new Uint8Array(12+cipher.length);buf.set(iv);buf.set(cipher,12);return b64(buf)}
async function open(key,value){const b=unb64(value);if(b.length<29)throw Error('invalid');return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:b.subarray(0,12),additionalData:aad},key,b.subarray(12))))}
const typedId=col=>`length(${col})=36 AND substr(${col},9,1)='-' AND substr(${col},14,1)='-' AND substr(${col},19,1)='-' AND substr(${col},24,1)='-' AND ${col} NOT GLOB '*[^a-fA-F0-9-]*'`;
const cte=`WITH document_sources AS (
 SELECT id,workspace_id,client_id,name,kind AS document_kind,'active' AS source_state FROM documents
 UNION ALL SELECT id,workspace_id,client_id,name,kind,lifecycle_state FROM archived_documents
 UNION ALL SELECT id,workspace_id,client_id,'Document eliminat definitiv',NULL,'purged' FROM document_purge_tombstones
), day_events AS (
 SELECT a.rowid AS seq,a.id AS event_id,a.workspace_id,a.created_at,a.action,a.target,
 CASE WHEN a.action='task.updated' THEN CASE a.detail WHEN 'done' THEN 'task.completed' WHEN 'open' THEN 'task.reopened' WHEN 'cancelled' THEN 'task.cancelled' WHEN 'termen' THEN 'task.deadline_changed' ELSE 'task.updated' END ELSE a.action END AS event_code,
 CASE WHEN a.action='task.template' AND length(a.detail)=7 AND a.detail GLOB '20[0-9][0-9]-[01][0-9]' AND substr(a.detail,6,2) BETWEEN '01' AND '12' THEN a.detail END AS template_month
 FROM audit a WHERE a.workspace_id=? AND a.user_id=? AND a.rowid<=? AND a.created_at>=? AND a.created_at<?
 AND length(a.created_at)=19 AND substr(a.created_at,1,2)='20' AND datetime(a.created_at,'+0 seconds')=a.created_at
 AND EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.hash=? AND s.expires>? AND u.id=a.user_id AND u.workspace_id=a.workspace_id AND u.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=u.id))
), mapped AS (
 SELECT a.seq,a.event_id,a.workspace_id,a.created_at,a.event_code,
 COALESCE(d.client_id,m.client_id,t.client_id,decl.client_id,ex.client_id,b.client_id,r.client_id,o.client_id,direct.id) AS client_id,
 COALESCE(d.id,m.id,t.id,decl.id,ex.id,b.id,r.id,o.id,direct.id) AS source_id,
 CASE WHEN d.id IS NOT NULL THEN substr(d.name,1,160) WHEN t.id IS NOT NULL THEN substr(t.title,1,160)
 WHEN decl.id IS NOT NULL THEN substr(decl.title,1,160) WHEN b.id IS NOT NULL THEN substr(b.name,1,160)
 WHEN r.id IS NOT NULL THEN substr(r.title,1,160) WHEN o.id IS NOT NULL THEN substr(o.title,1,160) ELSE '' END AS source_name,
 COALESCE(t.period,decl.work_month,r.period,o.period,a.template_month) AS period,d.source_state,d.document_kind
 FROM day_events a
 LEFT JOIN document_sources d ON a.action IN ('document.approved','document.edited','document.reclassified','document.received','document.rejected','document.archived','document.restored','document.purged') AND d.id=a.target AND d.workspace_id=a.workspace_id
 LEFT JOIN client_messages m ON a.action='hub.message_sent' AND m.id=a.target AND m.workspace_id=a.workspace_id AND m.author_id=? AND m.author_role='accountant'
 LEFT JOIN workflow_tasks t ON a.action IN ('task.created','task.updated','task.documents_received') AND t.id=a.target AND t.workspace_id=a.workspace_id
 LEFT JOIN declaration_work decl ON a.action IN ('declaration.created','declaration.updated') AND decl.id=a.target AND decl.workspace_id=a.workspace_id
 LEFT JOIN exports ex ON a.action='export.created' AND ex.id=a.target AND ex.workspace_id=a.workspace_id
 LEFT JOIN bank_statements b ON a.action IN ('bank.imported','bank.linked','bank.unlinked') AND b.id=a.target AND b.workspace_id=a.workspace_id
 LEFT JOIN hub_reports r ON a.action IN ('report.published','report.revoked') AND r.id=a.target AND r.workspace_id=a.workspace_id
 LEFT JOIN hub_obligations o ON a.action IN ('obligation.created','obligation.state') AND o.id=a.target AND o.workspace_id=a.workspace_id
 LEFT JOIN clients direct ON a.action IN ('client.created','client_profile.saved','invite.generated','task.template') AND direct.id=a.target AND direct.workspace_id=a.workspace_id
), visible AS (
 SELECT m.seq,m.event_id,m.created_at,m.event_code,m.client_id,m.source_id,m.source_name,m.period,m.source_state,m.document_kind,substr(c.name,1,200) AS client_name
 FROM mapped m JOIN clients c ON c.id=m.client_id AND c.workspace_id=m.workspace_id
 WHERE ${typedId('m.client_id')} AND ${typedId('m.source_id')} AND ${typedId('m.event_id')}
 AND (m.event_code<>'task.template' OR m.period IS NOT NULL)
), summary AS (
 SELECT (SELECT COUNT(*) FROM day_events) AS recorded,COUNT(*) AS total,COUNT(DISTINCT client_id) AS firms,
 COALESCE(SUM(event_code='document.approved'),0) AS approved,COALESCE(SUM(event_code='hub.message_sent'),0) AS messages,
 COALESCE(SUM(event_code='task.completed'),0) AS tasks_done FROM visible
)`;
async function recentFirms(req,env,u,h){
 const token=h.tokenFrom(req);if(!token)throw h.err(401,'Sesiune invalidă.');
 const session=await h.sha(token),until=new Date(Date.now()+1000).toISOString().slice(0,19).replace('T',' ');
 // Actual recorded cabinet work only; onboarding/imports and invites do not
 // displace companies the accountant has operated on. One row per firm.
 const rows=await h.all(env,cte+` SELECT client_id,client_name,event_code,created_at FROM (
 SELECT client_id,client_name,event_code,created_at,seq,ROW_NUMBER() OVER(PARTITION BY client_id ORDER BY created_at DESC,seq DESC) AS position
 FROM visible WHERE event_code NOT IN ('client.created','invite.generated','task.template')
 ) WHERE position=1 ORDER BY created_at DESC,seq DESC LIMIT 5`,u.workspace_id,u.id,Number.MAX_SAFE_INTEGER,'2000-01-01 00:00:00',until,session,h.now(),u.id);
 const firms=rows.map(r=>({id:r.client_id,name:r.client_name,last_action:labels[r.event_code]?.[0],last_at:r.created_at}));
 if(firms.some(r=>!id(r.id)||typeof r.name!=='string'||!r.last_action||!timestamp(r.last_at)))throw h.err(409,'Nu am putut verifica firmele recente.');
 return h.json({firms});
}
export async function handleAccountantActivity(req,env,u,h){
 const url=new URL(req.url);if(!['/api/accountant/activity','/api/accountant/recent-firms'].includes(url.pathname))return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 if(url.pathname==='/api/accountant/recent-firms'){h.ok(!url.search,'Filtre nepermise.');return recentFirms(req,env,u,h);}
 const q=url.searchParams,today=activityLocalDay(),day=q.get('day')??today;
 h.ok([...q.keys()].every(k=>['day','cursor'].includes(k)&&q.getAll(k).length===1)&&validDueDate(day)&&day<=today,'Alege o zi calendaristică validă (ora României).');
 const token=h.tokenFrom(req);if(!token)throw h.err(401,'Sesiune invalidă.');
 const session=await h.sha(token),key=await cursorKey(token),range=activityDayRange(day);
 let page;
 if(q.has('cursor')){
  try{page=await open(key,q.get('cursor'));if(page.workspace!==u.workspace_id||page.actor!==u.id||page.day!==day||!Number.isSafeInteger(page.snapshot)||page.snapshot<0||!Number.isSafeInteger(page.exp)||page.exp<=h.now()||page.exp>h.now()+900||!timestamp(page.before)||page.before<range.from||page.before>=range.until||!Number.isSafeInteger(page.row)||page.row<1||page.row>page.snapshot)throw Error('invalid')}
  catch{throw h.err(400,'Pagina istoricului a expirat sau nu corespunde zilei. Actualizează lista.')}
 }else{
  const tail=await h.first(env,'SELECT COALESCE(MAX(rowid),0) AS snapshot FROM audit WHERE workspace_id=? AND user_id=?',u.workspace_id,u.id);
  page={workspace:u.workspace_id,actor:u.id,day,snapshot:Number(tail.snapshot),exp:h.now()+900,before:null,row:null};
 }
 const rows=await h.all(env,cte+` SELECT p.*,s.recorded,s.total,s.firms,s.approved,s.messages,s.tasks_done FROM summary s LEFT JOIN
 (SELECT * FROM visible ${page.before===null?'':'WHERE (created_at<? OR (created_at=? AND seq<?))'} ORDER BY created_at DESC,seq DESC LIMIT ${ACTIVITY_PAGE+1}) p ON 1=1
 ORDER BY p.created_at DESC,p.seq DESC`,u.workspace_id,u.id,page.snapshot,range.from,range.until,session,h.now(),u.id,...(page.before===null?[]:[page.before,page.before,page.row]));
 const stat=rows[0],selected=rows.filter(r=>r.event_id!==null).slice(0,ACTIVITY_PAGE),events=[];
 for(const r of selected){
  const d=labels[r.event_code];if(!d||!id(r.event_id)||!id(r.client_id)||!id(r.source_id)||!timestamp(r.created_at))throw h.err(409,'O referință din istoric nu a putut fi verificată.');
  const period=typeof r.period==='string'&&/^20\d{2}-(0[1-9]|1[0-2])$/.test(r.period)?r.period:null;
  events.push({id:r.event_id,created_at:r.created_at,action:r.event_code,label:d[0],kind:d[1],icon:d[2],client_id:r.client_id,client_name:r.client_name,source:{id:r.source_id,name:r.source_name,period,...(r.document_kind?{document_kind:r.document_kind}:{}),...(r.source_state&&r.source_state!=='active'?{state:r.source_state}:{})}});
 }
 const last=selected.at(-1),next=rows.filter(r=>r.event_id!==null).length>ACTIVITY_PAGE?await seal(key,{...page,before:last.created_at,row:last.seq}):null;
 return h.json({day,today,timezone:TZ,events,next,summary:{total:stat?.total??0,firms:stat?.firms??0,approved:stat?.approved??0,messages:stat?.messages??0,tasks_done:stat?.tasks_done??0,not_shown:Math.max(0,(stat?.recorded??0)-(stat?.total??0))}});
}
