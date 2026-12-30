import {controlDocumentPeriod} from './control-centre.js';
import {documentDataValid} from './document-integrity.js';
import {validPeriod} from './workflow.js';

const state="CASE WHEN "+documentDataValid('d')+" THEN d.status ELSE 'invalid' END";
export const reviewCountsSQL="SELECT client_id,count(*) AS n FROM documents d WHERE workspace_id=? AND d.status='review' AND "+documentDataValid('d')+" GROUP BY client_id";
const data="CASE WHEN "+documentDataValid('d')+" THEN d.data ELSE '{}' END";
const source="json_extract("+data+",'$.date')";
const dates={
 work:controlDocumentPeriod('d'),
 received:'substr(d.created_at,1,7)',
 date:"CASE WHEN date("+source+",'+0 days')="+source+" THEN substr("+source+",1,7) END"
};
export function documentIndex(q,workspace){
 const mode=q.get('mode')||'work',period=q.get('period'),status=q.get('status'),text=(q.get('q')||'').trim();
 const fail=()=>{throw Error('Filtre de documente invalide.')};
 if(!Object.hasOwn(dates,mode)||text.length>160||period&&period!=='unknown'&&!validPeriod(period))fail();
 const archive=q.get('archive')||'active';
 if(!['active','archived'].includes(archive))fail();
 const args=[workspace],where=['d.workspace_id=?'];
 for(const [name,column,allowed] of [['client','d.client_id'],['kind','d.kind',['z','invoice','receipt','bank','other']]]){
  const v=q.get(name);if(!v)continue;
  if(v.length>100||allowed&&!allowed.includes(v))fail();
  where.push(column+'=?');args.push(v);
 }
 if(period){
  where.push('('+dates[mode]+')'+(period==='unknown'?' IS NULL':'=?'));
  if(period!=='unknown')args.push(period);
 }
 if(text){
  const fields=['d.name','c.name','c.cui',...['number','seller.name','seller.cui','buyer.name','buyer.cui'].map(k=>"json_extract("+data+",'$."+k+"')")];
  where.push("instr(lower("+fields.map(f=>"coalesce("+f+",'')").join("||char(10)||") +"),lower(?))>0");args.push(text);
 }
 const archived=archive==='archived';
 const from=' FROM '+(archived?'archived_documents':'documents')+' d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE ';
 const counts=['SELECT '+state+' AS bucket,count(*) AS n'+from+where.join(' AND ')+' GROUP BY bucket',...args];
 if(status){
  if(!['review','approved','rejected','exported','invalid'].includes(status))fail();
  where.push(state+'=?');args.push(status);
 }
 const before=q.get('before'),id=q.get('before_id');
 if(before||id){
  if(!before||!id||before.length>40||id.length>100)fail();
  where.push('(d.created_at,d.id)<(?,?)');args.push(before,id);
 }
 const rows=['SELECT d.id,d.client_id,d.name,d.source,d.kind,d.status,d.created_at,d.intake_period,d.note,d.data,'+(archived?'d.archive_revision,d.lifecycle_state,d.archived_at,':'')+'c.name AS client_name,'+dates.work+' AS work_period'+from+where.join(' AND ')+' ORDER BY d.created_at DESC,d.id DESC LIMIT 41',...args];
 return {counts,rows,archived};
}
