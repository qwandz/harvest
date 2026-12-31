// What an official item changes, written by a person who read it. A title alone never sets a date.
import {readBoundedJSON} from './request-limits.js';
import {validDueDate} from './workflow.js';
import {reviewLabel} from './briefing-review.js';
export const LAW_STATUS=Object.freeze({published:'Publicat oficial',draft:'Proiect',guidance:'Îndrumare',press:'Comunicat',opinion:'Opinie profesională'});
const https=(v,hosts)=>{try{const u=new URL(v);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&v.length<=600&&(!hosts||hosts.some(h=>u.hostname===h||u.hostname.endsWith('.'+h)))}catch{return false}};
const text=(v,max)=>typeof v==='string'?v.replace(/\s+/g,' ').trim().slice(0,max+1):'';
export const latestSheet=(h,env,workspace,url)=>h.first(env,'SELECT * FROM law_sheets WHERE workspace_id=? AND url=? ORDER BY version DESC LIMIT 1',workspace,url);
/** Only an act published in the official gazette may carry a deadline into client work. */
export const deadlineAllowed=(sheet,title)=>sheet?sheet.status==='published':!/^Proiect/.test(reviewLabel({title}));
export async function handleLawSheets(req,env,u,h){
 if(new URL(req.url).pathname!=='/api/law-sheets')return null;h.accountant(u);
 if(req.method==='GET'){
  const rows=await h.all(env,"SELECT s.url,s.version,s.title,s.status,s.act,s.gazette,s.official_url,s.consolidated_url,s.article,s.published,s.applies,s.period,s.taxpayers,s.action,s.reviewer,s.created_at,a.name author FROM law_sheets s JOIN users a ON a.id=s.author WHERE s.workspace_id=? AND s.version=(SELECT max(x.version) FROM law_sheets x WHERE x.workspace_id=s.workspace_id AND x.url=s.url) ORDER BY s.created_at DESC LIMIT 300",u.workspace_id);
  return h.json({sheets:rows});
 }
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,16384),v={title:text(b.title,500),act:text(b.act,200),gazette:text(b.gazette,100),article:text(b.article,200),period:text(b.period,100),taxpayers:text(b.taxpayers,300),action:text(b.action,1000),reviewer:text(b.reviewer,120)},url=b.url,official=b.official_url||'',consolidated=b.consolidated_url||'',published=b.published||null,applies=b.applies||null;
 h.ok(b.confirm===true&&https(url)&&Object.hasOwn(LAW_STATUS,b.status)&&Number.isInteger(b.version)&&b.version>=0,'Reîncarcă pagina și confirmă că ai citit sursa.');
 h.ok(v.title.length>=5&&v.title.length<=500&&v.act.length<=200&&v.gazette.length<=100&&v.article.length<=200&&v.period.length<=100&&v.reviewer.length<=120&&v.taxpayers.length>=3&&v.taxpayers.length<=300&&v.action.length>=3&&v.action.length<=1000,'Completează cine este vizat și ce este de făcut.');
 h.ok(!official||https(official,['monitoruloficial.ro','legislatie.just.ro']),'Linkul publicării trebuie să fie din Monitorul Oficial sau Portalul Legislativ.');
 h.ok(!consolidated||https(consolidated,['legislatie.just.ro']),'Forma consolidată se leagă din Portalul Legislativ.');
 h.ok((!published||validDueDate(published))&&(!applies||validDueDate(applies)),'Data nu este validă.');
 if(b.status==='published')h.ok(v.act&&v.gazette&&official&&v.article&&published&&applies,'Pentru „Publicat oficial” completează actul, Monitorul Oficial, linkul, articolul, data publicării și data aplicării.');
 else h.ok(!applies,'Numai un act publicat oficial poate avea dată de aplicare.');
 try{await env.DB.batch([h.sql(env,'INSERT INTO law_sheets(id,workspace_id,url,version,title,status,act,gazette,official_url,consolidated_url,article,published,applies,period,taxpayers,action,reviewer,author) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',h.uuid(),u.workspace_id,url,b.version+1,v.title,b.status,v.act,v.gazette,official,consolidated,v.article,published,applies,v.period,v.taxpayers,v.action,v.reviewer,u.id),h.audit(env,u,'law_sheet.saved',(await h.sha(url)).slice(0,32),LAW_STATUS[b.status]+' · versiunea '+(b.version+1))])}
 catch(e){if(/law_sheet_version|UNIQUE/.test(String(e.message)))throw h.err(409,'Fișa a fost modificată între timp. Reîncarcă pagina.');throw e}
 return h.json({version:b.version+1},201);
}
