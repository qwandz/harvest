import {AUDIT_CATEGORIES,AUDIT_CATALOG,auditDescriptor} from './audit-catalog.js';
import {validDueDate} from './workflow.js';
export const AUDIT_PAGE=50,AUDIT_DAYS=92;
const enc=new TextEncoder(),dec=new TextDecoder('utf-8',{fatal:true}),codes=Object.keys(AUDIT_CATALOG);
const encode=b=>btoa(String.fromCharCode(...b)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
function decode(s){if(typeof s!=='string'||s.length>1800||!/^[A-Za-z0-9_-]+$/.test(s))throw Error('invalid');const b=atob(s.replaceAll('-','+').replaceAll('_','/')+'='.repeat((4-s.length%4)%4));return Uint8Array.from(b,x=>x.charCodeAt(0))}
const aad=enc.encode('harvest-audit-cursor-v1');
async function keyFor(token){
 return crypto.subtle.importKey('raw',await crypto.subtle.digest('SHA-256',enc.encode('audit-view-v1:'+token)),{name:'AES-GCM'},false,['encrypt','decrypt']);
}
async function seal(key,data){const iv=crypto.getRandomValues(new Uint8Array(12)),cipher=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:aad},key,enc.encode(JSON.stringify(data)))),out=new Uint8Array(iv.length+cipher.length);out.set(iv);out.set(cipher,iv.length);return encode(out)}
async function open(key,value){const bytes=decode(value);if(bytes.length<29)throw Error('invalid');return JSON.parse(dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),additionalData:aad},key,bytes.subarray(12))))}
const day=(d,offset)=>{const x=new Date(d+'T00:00:00Z');x.setUTCDate(x.getUTCDate()+offset);return x.toISOString().slice(0,10)};
export function auditDefaultRange(date=new Date()){const to=date.toISOString().slice(0,10);return {from:day(to,-29),to,category:'all',action:'all'}}
const timestamp=s=>typeof s==='string'&&/^20\d{2}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)&&validDueDate(s.slice(0,10))&&Number.isFinite(Date.parse(s.replace(' ','T')+'Z'));
export async function handleAuditView(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/audit')return null;
 h.accountant(u);if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams,defaults=auditDefaultRange(),from=q.get('from')??defaults.from,to=q.get('to')??defaults.to,category=q.get('category')??'all',action=q.get('action')??'all';
 h.ok([...q.keys()].every(k=>['from','to','category','action','cursor'].includes(k)&&q.getAll(k).length===1)&&validDueDate(from)&&validDueDate(to)&&from<=to&&(Date.parse(to)-Date.parse(from))/86400000<AUDIT_DAYS&&(category==='all'||Object.hasOwn(AUDIT_CATEGORIES,category))&&(action==='all'||action==='other'||Object.hasOwn(AUDIT_CATALOG,action)),'Alege un interval UTC de maximum 92 zile și filtre valide.');
 h.ok(action==='all'||category==='all'||auditDescriptor(action).category===category,'Acțiunea nu aparține categoriei selectate.');
 const filters={from,to,category,action},token=h.tokenFrom(req);if(!token)throw h.err(401,'Sesiune invalidă.');const key=await keyFor(token);
 let page;
 if(q.has('cursor')){
  try{page=await open(key,q.get('cursor'));if(!page||page.workspace!==u.workspace_id||page.actor!==u.id||JSON.stringify(page.filters)!==JSON.stringify(filters)||!Number.isSafeInteger(page.snapshot)||page.snapshot<0||!Number.isSafeInteger(page.exp)||page.exp<=h.now()||page.exp>h.now()+900||!(page.before===null&&page.row===null||timestamp(page.before)&&Number.isSafeInteger(page.row)&&page.row>0&&page.row<=page.snapshot))throw Error('invalid');}
  catch{throw h.err(400,'Pagina jurnalului a expirat sau nu corespunde filtrelor. Actualizează lista.')}
 }else{
  const tail=await h.first(env,'SELECT COALESCE(MAX(rowid),0) AS snapshot FROM audit WHERE workspace_id=?',u.workspace_id);
  page={workspace:u.workspace_id,actor:u.id,filters,snapshot:Number(tail.snapshot),exp:h.now()+900,before:null,row:null};
 }
 // D1 bounds GLOB pattern complexity more strictly than desktop SQLite.
 // The exact datetime round-trip plus length/prefix validates canonical UTC.
 const args=[JSON.stringify(codes),u.id,u.workspace_id,page.snapshot,from+' 00:00:00',to+' 23:59:59'],conditions=["a.workspace_id=?","a.rowid<=?","a.created_at BETWEEN ? AND ?","length(a.created_at)=19 AND substr(a.created_at,1,2)='20'","datetime(a.created_at,'+0 seconds')=a.created_at"];
 if(action==='other'||action==='all'&&category==='other'){conditions.push('a.action NOT IN (SELECT value FROM json_each(?))');args.push(JSON.stringify(codes));}
 else if(action!=='all'){conditions.push('a.action=?');args.push(action);}
 else if(category!=='all'){conditions.push('a.action IN (SELECT value FROM json_each(?))');args.push(JSON.stringify(codes.filter(a=>AUDIT_CATALOG[a].category===category)));}
 if(page.before!==null){conditions.push('(a.created_at<? OR (a.created_at=? AND a.rowid<?))');args.push(page.before,page.before,page.row);}
 // No audit detail/target, names, usernames, emails, session hashes or IPs
 // are selected. Cross-workspace or broken actor references yield unknown.
 const rows=await h.all(env,`SELECT a.rowid AS cursor_row,a.created_at,CASE WHEN a.action IN (SELECT value FROM json_each(?)) THEN a.action ELSE 'other' END AS action,
 CASE WHEN u.id IS NULL THEN 'unknown' WHEN u.id=? THEN 'self' WHEN tm.user_id IS NOT NULL THEN 'collaborator' WHEN u.role IN ('accountant','client') THEN u.role ELSE 'unknown' END AS actor,
 CASE WHEN length(u.id)<=128 THEN u.id END AS pseudonym_source
 FROM audit a LEFT JOIN users u ON u.id=a.user_id AND u.workspace_id=a.workspace_id LEFT JOIN team_members tm ON tm.user_id=u.id AND tm.workspace_id=u.workspace_id
 WHERE ${conditions.join(' AND ')} ORDER BY a.created_at DESC,a.rowid DESC LIMIT ${AUDIT_PAGE+1}`,...args);
 const selected=rows.slice(0,AUDIT_PAGE),events=[],refs=new Map();
 for(const r of selected){let actor_ref=null;if(r.actor!=='self'&&r.actor!=='unknown'&&r.pseudonym_source){if(!refs.has(r.pseudonym_source))refs.set(r.pseudonym_source,(await h.sha('audit-actor-v1:'+u.workspace_id+':'+r.pseudonym_source)).slice(0,12));actor_ref=refs.get(r.pseudonym_source)}
  events.push({created_at:r.created_at,...auditDescriptor(r.action),actor:r.actor,actor_ref});
 }
 const last=selected.at(-1),next=rows.length>AUDIT_PAGE?await seal(key,{...page,before:last.created_at,row:last.cursor_row}):null;
 return h.json({events,filters,timezone:'UTC',page_size:AUDIT_PAGE,cursor:await seal(key,page),next});
}
