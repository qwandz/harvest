import {readBoundedJSON} from './request-limits.js';
import {validPeriod,validDueDate,accountingDay} from './workflow.js';

const BASE='/api/journal-bulk-correction', MAX=20;
const uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const shape=(o,keys)=>o&&typeof o==='object'&&!Array.isArray(o)&&Object.keys(o).every(k=>keys.includes(k));
const periodOk=p=>validPeriod(p)&&p<=accountingDay().slice(0,7);
const clean=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&v.trim()===v&&!/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(v);
const owner="EXISTS(SELECT 1 FROM sessions s JOIN users o ON o.id=s.user_id WHERE s.hash=? AND s.user_id=? AND s.expires>unixepoch() AND o.workspace_id=? AND o.role='accountant' AND NOT EXISTS(SELECT 1 FROM team_members tm WHERE tm.user_id=o.id))";
const auth=async(req,u,h)=>[await h.sha(h.tokenFrom(req)),u.id,u.workspace_id];
async function live(req,env,u,h){h.accountant(u);if(!await h.first(env,'SELECT 1 AS ok WHERE '+owner,...await auth(req,u,h)))throw h.err(403,'Sesiunea proprietarului nu mai este activă.');}
const tuple=(l)=>JSON.stringify([l.account_id,l.account_revision]);
function ref(v){if(!shape(v,['id','revision'])||!uuid(v.id)||!uuid(v.revision))throw Error('Alege instantaneul exact al contului.');return {id:v.id,revision:v.revision};}
export function bulkJournalPreview(drafts,accounts,selection){
 const {period}=selection;if(!periodOk(period)||!Array.isArray(drafts)||drafts.length>50||!Array.isArray(accounts)||accounts.length>200||!Array.isArray(selection.drafts)||selection.drafts.length<1||selection.drafts.length>MAX)throw Error('Alege 1–20 ciorne active din aceeași lună.');
 const from=ref(selection.from),to=ref(selection.to);if(from.id===to.id&&from.revision===to.revision)throw Error('Contul destinație trebuie să difere de instantaneul sursă.');
 const selected=selection.drafts.map(ref).sort((a,b)=>a.id.localeCompare(b.id)),seen=new Set(selected.map(x=>x.id));if(seen.size!==selected.length)throw Error('Ciorne duplicate.');
 const byId=new Map(accounts.map(a=>[a.id,a])),dest=byId.get(to.id);if(!dest||dest.revision!==to.revision||dest.archived_at)throw Error('Contul destinație nu mai este activ și exact.');
 const edits=selected.map(s=>{
  const d=drafts.find(x=>x.id===s.id);if(!d||d.revision!==s.revision||d.archived_at||!validDueDate(d.entry_date)||!d.entry_date.startsWith(period+'-')||d.shape_ok!==1||!clean(d.description,180)||d.version_count>=20)throw Error('O ciornă nu mai are revizia, starea sau limita de lucru necesară.');
  let lines;try{lines=JSON.parse(d.lines)}catch{throw Error('Sursă ciornă deteriorată.')}
  if(!Array.isArray(lines)||lines.length<2||lines.length>20)throw Error('Sursă ciornă nevalidă.');
  let dr=0,cr=0,changes=0;
  const next=lines.map(l=>{
   if(!shape(l,['account_id','account_revision','code','name','side','amount'])||Object.keys(l).length!==6||!uuid(l.account_id)||!uuid(l.account_revision)||!clean(l.name,160)||!(/^[A-Z0-9][A-Z0-9._-]{0,31}$/.test(l.code))||!['debit','credit'].includes(l.side)||!Number.isSafeInteger(l.amount)||l.amount<1||l.amount>9999999999)throw Error('Poziție nevalidă în ciornă.');
   if(l.side==='debit')dr+=l.amount;else cr+=l.amount;
   let a=byId.get(l.account_id);if(l.account_id===from.id&&l.account_revision===from.revision){changes++;return {...l,account_id:dest.id,account_revision:dest.revision,code:dest.code,name:dest.name};}
   if(!a||a.archived_at||a.revision!==l.account_revision||a.code!==l.code||a.name!==l.name)throw Error('Un alt cont al ciornei nu mai este actual. Corectează separat înainte de operațiunea în masă.');
   return l;
  });
  if(dr!==cr||!changes)throw Error('Ciorna selectată trebuie să conțină instantaneul sursă și să rămână echilibrată.');
  return {id:d.id,revision:d.revision,entry_date:d.entry_date,description:d.description,before:lines,after:next,changes,debit:dr,credit:cr};
 });
 return {period,from,to:{...to,code:dest.code,name:dest.name},edits,changed_lines:edits.reduce((n,e)=>n+e.changes,0)};
}
async function read(env,h,s,p){
 const rows=await h.all(env,`SELECT d.id,d.entry_date,d.description,d.lines,d.revision,d.archived_at,
 (SELECT count(*) FROM journal_draft_versions v WHERE v.draft_id=d.id) AS version_count,
 CASE WHEN json_valid(d.lines) THEN CASE WHEN json_type(d.lines)='array' THEN CASE WHEN EXISTS(SELECT 1 FROM json_each(d.lines) j WHERE CASE WHEN j.type<>'object' THEN 1 ELSE json_type(j.value,'$.amount') IS NOT 'integer' OR (SELECT count(*) FROM json_each(j.value))<>6 END) THEN 0 ELSE 1 END ELSE 0 END ELSE 0 END AS shape_ok
 FROM journal_drafts_source_view d WHERE d.workspace_id=? AND d.client_id=? AND d.archived_at IS NULL AND d.source_state IN ('manual','current') AND substr(d.entry_date,1,7)=? ORDER BY d.entry_date,d.id LIMIT 51`,...s,p);
 const accounts=await h.all(env,'SELECT id,code,name,revision,archived_at FROM work_accounts WHERE workspace_id=? AND client_id=? ORDER BY code,id LIMIT 201',...s);
 if(rows.length>50||accounts.length>200)throw h.err(409,'Sursa depășește limita instrumentului. Nu se oferă selecție incompletă.');
 const seal=await h.first(env,'SELECT state FROM work_month_seals WHERE workspace_id=? AND client_id=? AND period=? ORDER BY version DESC LIMIT 1',...s,p);
 return {rows,accounts,sealed:seal?.state==='sealed'};
}
const getOptions=rows=>{
 const map=new Map;for(const d of rows){if(d.shape_ok!==1)continue;let lines;try{lines=JSON.parse(d.lines)}catch{continue}if(!Array.isArray(lines))continue;
  for(const l of lines){if(!uuid(l?.account_id)||!uuid(l?.account_revision)||typeof l?.code!=='string'||typeof l?.name!=='string')continue;const key=tuple(l),option=map.get(key)||{id:l.account_id,revision:l.account_revision,label:l.code+' · '+l.name,drafts:[]};if(!option.drafts.includes(d.id))option.drafts.push(d.id);map.set(key,option);}
 }return [...map.values()].sort((a,b)=>a.label.localeCompare(b.label,'ro'));
};
export async function handleJournalBulkCorrection(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!==BASE)return null;await live(req,env,u,h);
 if(req.method==='GET'){
  const q=url.searchParams,client=q.get('client'),period=q.get('period');h.ok([...q.keys()].length===2&&['client','period'].every(k=>q.getAll(k).length===1)&&uuid(client)&&periodOk(period),'Alege firma și luna.');
  await h.checkClient(env,u,client);const s=await read(env,h,[u.workspace_id,client],period);
  return h.json({sealed:s.sealed,drafts:s.rows.map(({id,entry_date,description,revision,version_count})=>({id,entry_date,description,revision,version_count})),from:getOptions(s.rows),to:s.accounts.filter(a=>!a.archived_at)});
 }
 if(req.method!=='POST'||url.search)throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'journal-bulk-'+u.workspace_id);const b=await readBoundedJSON(req,h.err,8192);
 h.ok(shape(b,['action','client','period','drafts','from','to','source_hash','confirm'])&&['preview','apply'].includes(b.action)&&uuid(b.client)&&periodOk(b.period),'Alege firma, luna și selecția.');
 await h.checkClient(env,u,b.client);const s=[u.workspace_id,b.client],source=await read(env,h,s,b.period);if(source.sealed)throw h.err(409,'Luna de lucru este sigilată. Redeschide-o privat înainte de a corecta ciorne.');
 let proposal;try{proposal=bulkJournalPreview(source.rows,source.accounts,b)}catch(e){throw h.err(409,e.message);}
 const digest=await h.sha(JSON.stringify([s,proposal]));
 if(b.action==='preview')return h.json({...proposal,source_hash:digest});
 h.ok(b.confirm===true&&hash(b.source_hash)&&b.source_hash===digest,'Confirmă previzualizarea exactă. Reîncarcă dacă s-a modificat.');
 const patches=proposal.edits.map(e=>({id:e.id,old_revision:e.revision,new_revision:h.uuid(),lines:JSON.stringify(e.after)})),raw=JSON.stringify(patches),count=patches.length,actor=await auth(req,u,h),target=h.uuid();
 // One UPDATE, not N independent UPDATEs: a materialized eligibility guard
 // checks the complete selected population before any row changes. The existing
 // triggers independently verify account revisions, journal balance, period seal
 // and version caps. Any failure rolls back every row and generated revision.
 const statement=`WITH patch AS MATERIALIZED (SELECT json_extract(value,'$.id') AS id,json_extract(value,'$.old_revision') AS old_rev,json_extract(value,'$.new_revision') AS new_rev,json_extract(value,'$.lines') AS new_lines FROM json_each(?)),
 allowed AS MATERIALIZED (SELECT count(*) AS n FROM journal_drafts d JOIN patch p ON p.id=d.id AND p.old_rev=d.revision WHERE d.workspace_id=? AND d.client_id=? AND d.archived_at IS NULL AND substr(d.entry_date,1,7)=? AND ${owner})
 UPDATE journal_drafts SET lines=(SELECT new_lines FROM patch WHERE id=journal_drafts.id),revision=(SELECT new_rev FROM patch WHERE id=journal_drafts.id),updated_at=CURRENT_TIMESTAMP
 WHERE workspace_id=? AND client_id=? AND id IN (SELECT id FROM patch) AND (SELECT n FROM allowed)=?`;
 try{await env.DB.batch([h.sql(env,statement,raw,...s,b.period,...actor,...s,count),h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,?,?,? WHERE changes()=?",target,u.workspace_id,u.id,'journal_draft.bulk_corrected',b.client,b.period+' · '+count+' ciorne',count)])}catch(e){if(/journal_/.test(String(e.message)))throw h.err(409,'O ciornă, un cont sau luna s-a modificat. Nicio corecție nu a fost aplicată.');throw e;}
 if(!await h.first(env,'SELECT id FROM audit WHERE id=? AND workspace_id=? AND user_id=?',target,u.workspace_id,u.id))throw h.err(409,'Selecția s-a modificat înainte de salvare. Nicio corecție nu a fost aplicată.');
 return h.json({ok:true,count,changed_lines:proposal.changed_lines,revisions:patches.map(p=>({id:p.id,revision:p.new_revision}))});
}
