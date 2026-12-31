import {annualResult,liveOwner} from './close-studio.js';
import {readBoundedJSON} from './request-limits.js';
const LIMIT=1500,uuid=v=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
export const minor=v=>{
 const t=v.replace(/[\s\u00a0]/g,'');if(t==='')return 0;
 const m=/^(-?)(\d{1,12}|\d{1,3}(?:\.\d{3})+(?=,))(?:[.,](\d{1,2}))?$/.exec(t);if(!m)throw Error('Sumă neclară: „'+v.trim().slice(0,30)+'”. Scrie 1.234,56 sau 1234,56.');
 const n=Number(m[2].replace(/\./g,''))*100+Number((m[3]||'').padEnd(2,'0'));if(!Number.isSafeInteger(n))throw Error('Sumă prea mare.');return m[1]&&n?-n:n;
};
/** Rows copied from a trial balance: account, debit balance, credit balance. */
export function parseBalances(text){
 if(typeof text!=='string'||!text.trim())throw Error('Lipește soldurile: cont, sold debitor, sold creditor.');
 const rows=text.replace(/^\uFEFF/,'').split(/\r?\n/).filter(l=>l.trim());if(rows.length&&!/^\s*"?\d/.test(rows[0]))rows.shift();
 if(!rows.length||rows.length>LIMIT)throw Error('Sunt necesare între 1 și '+LIMIT+' conturi.');
 const out=new Map();let debit=0,credit=0;
 rows.forEach((line,i)=>{
  const c=line.split(line.includes('\t')?'\t':';').map(x=>x.trim().replace(/^"(.*)"$/,'$1'));
  if(c.length!==3||!/^\d{3,}(?:\.\d+)*$/.test(c[0])||c[0].length>30)throw Error('Rândul '+(i+1)+': trebuie cont, sold debitor și sold creditor.');
  if(out.has(c[0]))throw Error('Contul '+c[0]+' apare de două ori.');
  const d=minor(c[1]),k=minor(c[2]);out.set(c[0],[d,k]);debit+=d;credit+=k;
 });
 if(!Number.isSafeInteger(debit)||!Number.isSafeInteger(credit))throw Error('Total prea mare.');
 return {rows:out,debit,credit};
}
const leaf=(map,a)=>map.get(a)||[0,0];
export function compareOpening(finalText,openingText){
 const f=parseBalances(finalText),o=parseBalances(openingText);
 if(f.debit!==f.credit)throw Error('Balanța finală nu este egală: debit și credit diferă.');
 if(o.debit!==o.credit)throw Error('Soldurile inițiale nu sunt egale: debit și credit diferă.');
 const accounts=[...new Set([...f.rows.keys(),...o.rows.keys()])].sort();
 const differences=accounts.filter(a=>{const x=leaf(f.rows,a),y=leaf(o.rows,a);return x[0]!==y[0]||x[1]!==y[1]}).map(a=>({account:a,final:leaf(f.rows,a),opening:leaf(o.rows,a)}));
 // Income and expense accounts are expected to be closed before the balances move on.
 const unclosed=[...f.rows].filter(([a,[d,c]])=>/^[67]/.test(a)&&(d||c)).map(([a])=>a);
 return {accounts:accounts.length,total:f.debit,opening_total:o.debit,differences,unclosed,final:[...f.rows],opening:[...o.rows]};
}
const shown=r=>r&&{id:r.id,version:r.version,state:r.state,reason:r.reason,created_at:r.created_at,dossier_id:r.dossier_id,...(({accounts,total,differences,unclosed})=>({accounts,total,differences,unclosed}))(JSON.parse(r.result))};
export async function handleYearOpening(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/year-opening')return null;await liveOwner(req,env,u,h);
 const read=async(client,year)=>{
  const s=[u.workspace_id,client],dossier=await annualResult(env,h,s,year),rows=await h.all(env,'SELECT * FROM year_openings WHERE workspace_id=? AND client_id=? AND year=? ORDER BY version DESC LIMIT 20',...s,year);
  const d=dossier.saved,ready=!!d&&d.state==='prepared'&&!dossier.stale,last=rows[0];
  return {dossier:d&&{id:d.id,version:d.version,source_hash:d.source_hash},ready,latest:shown(last)||null,history:rows.map(r=>({version:r.version,state:r.state,reason:r.reason,created_at:r.created_at})),stale:!!last&&(!ready||last.dossier_id!==d.id)};
 };
 const scope=(client,year)=>h.ok(uuid(client)&&typeof year==='string'&&/^20\d\d$/.test(year),'Alege firma și anul.');
 if(req.method==='GET'){const q=url.searchParams;scope(q.get('client'),q.get('year'));await h.checkClient(env,u,q.get('client'));return h.json(await read(q.get('client'),q.get('year')))}
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 await h.limit(req,env,'year-opening-'+u.workspace_id);
 const b=await readBoundedJSON(req,h.err,200_000);scope(b.client,b.year);await h.checkClient(env,u,b.client);
 let result;try{result=compareOpening(b.final,b.opening)}catch(e){throw h.err(400,e.message)}
 const exact=!result.differences.length&&!result.unclosed.length,now=await read(b.client,b.year);
 if(b.confirm!==true)return h.json({...result,final:undefined,opening:undefined,exact,ready:now.ready});
 if(!now.ready)throw h.err(409,'Pregătește întâi dosarul anual, cu dovezile neschimbate.');
 const reason=typeof b.reason==='string'?b.reason.trim():'';
 h.ok(b.dossier_id===now.dossier.id&&b.version===(now.latest?.version||0),'Dosarul sau reportul s-a schimbat. Reîncarcă.');
 h.ok(reason.length<=250&&(exact||reason.length>=5),'Există diferențe. Scrie motivul lor înainte de confirmare.');
 const id=h.uuid();
 try{await env.DB.batch([h.sql(env,'INSERT INTO year_openings(id,workspace_id,client_id,year,version,dossier_id,dossier_hash,state,result,reason,actor) VALUES(?,?,?,?,?,?,?,?,?,?,?)',id,u.workspace_id,b.client,b.year,b.version+1,now.dossier.id,now.dossier.source_hash,exact?'matched':'explained',JSON.stringify(result),reason,u.id),h.audit(env,u,'year_opening.saved',id,b.year)])}
 catch(e){if(/year_opening_guard|UNIQUE constraint/.test(String(e.message)))throw h.err(409,'Dosarul sau reportul s-a schimbat. Reîncarcă.');throw e}
 return h.json(await read(b.client,b.year),201);
}
