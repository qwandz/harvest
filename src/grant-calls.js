// Facts about a funding call, written by a person who read the guide. A listing never fills them in.
import {readBoundedJSON} from './request-limits.js';
import {accountingDay,validDueDate} from './workflow.js';
export const SHEET_DAYS=7;
export const ZONES=Object.freeze({'Europe/Bucharest':'ora României','Europe/Brussels':'ora Bruxelles',UTC:'UTC'});
const https=v=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&v.length<=600}catch{return false}};
const text=v=>typeof v==='string'?v.replace(/\s+/g,' ').trim():'';
/** A wall-clock time in the zone of the guide, as an instant; null when that hour does not exist or happens twice. */
export function zoned(local,zone){
 const m=/^(20\d{2})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local||'');if(!m||!Object.hasOwn(ZONES,zone)||!validDueDate(local.slice(0,10))||+m[4]>23||+m[5]>59)return null;
 const base=Date.UTC(+m[1],m[2]-1,+m[3],+m[4],+m[5]),show=new Intl.DateTimeFormat('sv-SE',{timeZone:zone,dateStyle:'short',timeStyle:'short'});
 const hits=[0,1,2,3].map(o=>new Date(base-o*3600000)).filter(d=>show.format(d)===local.replace('T',' '));return hits.length===1?hits[0].toISOString():null;
}
export const sheetFresh=(s,today=accountingDay())=>!!s&&(Date.parse(today)-Date.parse(s.checked_on))/86400000<=SHEET_DAYS;
export function deadlineText(s){
 const at=s?.deadline&&zoned(s.deadline,s.timezone);if(!at)return '';
 const say=z=>new Intl.DateTimeFormat('ro-RO',{timeZone:z,dateStyle:'long',timeStyle:'short'}).format(new Date(at));
 return say(s.timezone)+' ('+ZONES[s.timezone]+')'+(s.timezone==='Europe/Bucharest'?'':' = '+say('Europe/Bucharest')+' (ora României)');
}
export async function handleGrantCalls(req,env,u,h){
 if(new URL(req.url).pathname!=='/api/grant-calls')return null;h.accountant(u);
 if(req.method==='GET')return h.json({sheets:await h.all(env,'SELECT s.url,s.version,s.authority,s.guide_url,s.guide_version,s.corrigenda,s.region,s.caen,s.cofinancing,s.deadline,s.timezone,s.checked_on,a.name author FROM grant_call_sheets s JOIN users a ON a.id=s.author WHERE s.workspace_id=? AND s.version=(SELECT max(version) FROM grant_call_sheets x WHERE x.workspace_id=s.workspace_id AND x.url=s.url) ORDER BY s.created_at DESC LIMIT 200',u.workspace_id)});
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');await h.limit(req,env,'grant-calls-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,8192),v=Object.fromEntries(['title','authority','guide_version','corrigenda','region','caen','cofinancing'].map(k=>[k,text(b[k])])),deadline=b.deadline||null,zone=deadline?b.timezone:'';
 h.ok(b.confirm===true&&https(b.url)&&Number.isInteger(b.version)&&b.version>=0,'Reîncarcă pagina și confirmă că ai citit ghidul.');
 h.ok(https(b.guide_url)&&v.title.length>=3&&v.title.length<=500&&v.authority.length>=2&&v.authority.length<=200&&v.guide_version&&v.guide_version.length<=200,'Completează autoritatea, linkul și versiunea ghidului.');
 h.ok(['corrigenda','region','caen','cofinancing'].every(k=>v[k].length<=300),'Un câmp este prea lung.');
 h.ok(validDueDate(b.checked_on)&&b.checked_on<=accountingDay(),'Data verificării nu este validă.');h.ok(!deadline||zoned(deadline,zone),'Termenul are nevoie de dată, oră și fusul orar din ghid.');
 try{await env.DB.batch([h.sql(env,'INSERT INTO grant_call_sheets(id,workspace_id,url,version,title,authority,guide_url,guide_version,corrigenda,region,caen,cofinancing,deadline,timezone,checked_on,author) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',h.uuid(),u.workspace_id,b.url,b.version+1,v.title,v.authority,b.guide_url,v.guide_version,v.corrigenda,v.region,v.caen,v.cofinancing,deadline,zone,b.checked_on,u.id),h.audit(env,u,'grant.call_sheet',b.url.slice(0,120))])}
 catch(e){if(/grant_sheet_version|UNIQUE/.test(String(e.message)))throw h.err(409,'Fișa a fost modificată între timp. Reîncarcă pagina.');throw e}
 return h.json({version:b.version+1},201);
}
