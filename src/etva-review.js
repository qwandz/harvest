import {validPeriod} from './workflow.js';
import {readBoundedJSON} from './request-limits.js';
import {fiscalEvidenceMinor} from './fiscal-account-evidence.js';
const sources=['prefill','journal','d300'];
const fields=['client','period','row','measure','revision','owner','explanation','justified','confirm',...sources,...sources.map(k=>k+'_ref')];
const label=x=>typeof x==='string'&&/^[\p{L}\p{N}][\p{L}\p{N} ._/-]{0,79}$/u.test(x)&&!/[0-9]{13}/.test(x);
const safeNote=x=>typeof x==='string'&&x.length<=300&&!/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069@]|\d{13}|https?:|(?:cnp|parolă|token|secret)\s*[:=]/iu.test(x);
export function reviewInput(b){
 if(!b||typeof b!=='object'||Array.isArray(b)||Object.keys(b).length!==fields.length||!fields.every(k=>Object.hasOwn(b,k))||
 typeof b.client!=='string'||!b.client||!validPeriod(b.period)||typeof b.row!=='string'||!/^\d{1,3}(?:\.\d{1,2})?[A-Z]?$/.test(b.row)||
 !['base','vat'].includes(b.measure)||!Number.isSafeInteger(b.revision)||b.revision<0||b.confirm!==true||
 !label(b.owner)||!safeNote(b.explanation)||typeof b.justified!=='boolean')throw Error('Verifică rândul, responsabilul, perioada și confirmarea.');
 const values={},refs={};
 for(const k of sources){
  values[k]=fiscalEvidenceMinor(b[k]);
  refs[k]=b[k+'_ref'];
  if(values[k]===null?refs[k]!==null:!label(refs[k]))throw Error('Fiecare valoare necesită referința sursei. Lasă ambele câmpuri libere pentru date lipsă.');
 }
 const diff=k=>values[k]===null||values.d300===null?null:values[k]-values.d300;
 const prefill=diff('prefill'),journal=diff('journal');
 const state=prefill===null||journal===null?'missing':!prefill&&!journal?'equal':b.justified?'explained':'open';
 if(sources.every(k=>values[k]===null)||b.justified&&(state!=='explained'||!b.explanation.trim()))throw Error('Justificarea necesită trei valori, o diferență și o explicație.');
 return {values,refs,prefill,journal,state,owner:b.owner,explanation:b.explanation.trim()};
}

export async function handleEtvaReview(req,env,u,h){
 const url=new URL(req.url);
 if(url.pathname!=='/api/etva-reviews')return null;
 h.accountant(u);
 if(u.access_mode==='pilot')throw h.err(403,'Indisponibil în pilot.');
 if(!['GET','POST'].includes(req.method))throw h.err(405,'Metodă nepermisă.');
 const write=req.method==='POST',b=write?await readBoundedJSON(req,h.err,8192):Object.fromEntries(url.searchParams);
 h.ok(typeof b.client==='string'&&b.client&&validPeriod(b.period),'Alege firma și luna.');
 const c=await h.checkClient(env,u,b.client),scope=[u.workspace_id,c.id,b.period];
 if(!write){
  const offset=Number(b.offset||0);h.ok(Number.isSafeInteger(offset)&&offset>=0,'Pagină nevalidă.');
  const rows=await h.all(env,`SELECT row_code,measure,payload,revision,created_at FROM etva_row_reviews r
   WHERE workspace_id=? AND client_id=? AND period=? AND NOT EXISTS(SELECT 1 FROM etva_row_reviews n
    WHERE n.workspace_id=r.workspace_id AND n.client_id=r.client_id AND n.period=r.period AND n.row_code=r.row_code AND n.measure=r.measure AND n.revision>r.revision)
   ORDER BY CAST(row_code AS INTEGER),row_code,measure LIMIT 51 OFFSET ?`,...scope,offset);
  return h.json({items:rows.slice(0,50).map(({row_code,measure,revision,payload,created_at})=>({row:row_code,measure,revision,created_at,...JSON.parse(payload)})),next:rows.length>50?offset+50:null});
 }
 let data;try{data=reviewInput(b)}catch(e){throw h.err(400,e.message)}
 const id=h.uuid(),conflict=()=>h.err(409,'Rândul s-a modificat. Redeschide luna și verifică versiunea curentă.');
 const session=await h.sha(h.tokenFrom(req));
 try{
  const [insert]=await env.DB.batch([
   h.sql(env,`INSERT INTO etva_row_reviews(id,workspace_id,client_id,period,row_code,measure,revision,payload,created_by)
   SELECT ?,?,?,?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM sessions s JOIN users u ON u.id=s.user_id
    WHERE s.hash=? AND u.id=? AND s.expires>? AND u.workspace_id=? AND u.role='accountant'
    AND NOT EXISTS(SELECT 1 FROM team_members t WHERE t.user_id=u.id))`,
    id,...scope,b.row,b.measure,b.revision+1,JSON.stringify(data),u.id,session,u.id,h.now(),u.workspace_id),
   h.sql(env,"INSERT INTO audit(id,workspace_id,user_id,action,target,detail) SELECT ?,?,?,'etva.review',?,? WHERE changes()=1",h.uuid(),u.workspace_id,u.id,id,data.state)
  ]);
  if(!insert.meta.changes)throw h.err(403,'Sesiune expirată.');
 }catch(e){if(/etva_revision|UNIQUE constraint/.test(e.message))throw conflict();throw e}
 return h.json({revision:b.revision+1,state:data.state},201);
}
