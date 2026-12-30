import {validPeriod,validDueDate,accountingDay} from './workflow.js';
import {readBoundedJSON} from './request-limits.js';
export const RULES=Object.freeze({vat:{label:'Control TVA',forms:['D300','D394']},payroll:{label:'Control salarial',forms:['D112']}});
const official=['static.anaf.ro','www.anaf.ro','mfinante.gov.ro','www.mfinante.gov.ro','legislatie.just.ro','monitoruloficial.ro','www.monitoruloficial.ro'];
/** Months of a report period: month, quarter, half-year or year. Null when the form is unknown. */
export function reportMonths(p){
 if(/^20\d\d$/.test(p))return [p+'-01',p+'-12'];
 const m=/^(20\d\d)-(?:(\d\d)|[TQ]([1-4])|S([12]))$/.exec(p);if(!m)return null;
 if(m[2])return validPeriod(p)?[p,p]:null;
 const size=m[3]?3:6,n=Number(m[3]||m[4]),mm=x=>m[1]+'-'+String(x).padStart(2,'0');return [mm((n-1)*size+1),mm(n*size)];
}
export function ruleAffects(rule,row){
 if(!RULES[rule.rule].forms.includes(row.form_code)||row.state==='not_required')return false;
 const span=reportMonths(row.report_period);return !span||span[0]<=rule.last_period&&span[1]>=rule.first_period;
}
/** Withdrawn rules with every declaration of this cabinet that they touched. */
export async function ruleImpact(env,h,workspace){
 const rules=await h.all(env,'SELECT id,rule,act,article,first_period,last_period,withdrawn_at,reason FROM fiscal_rule_versions WHERE withdrawn_at IS NOT NULL ORDER BY withdrawn_at DESC,id');
 if(!rules.length)return [];
 const rows=await h.all(env,`SELECT d.client_id,c.name,d.form_code,d.report_period,d.work_month,d.state,
  (SELECT s.state FROM work_month_seals s WHERE s.workspace_id=d.workspace_id AND s.client_id=d.client_id AND s.period=d.work_month ORDER BY s.version DESC LIMIT 1) seal
  FROM declaration_work d JOIN clients c ON c.id=d.client_id AND c.workspace_id=d.workspace_id WHERE d.workspace_id=? AND d.form_code IN ('D300','D394','D112') ORDER BY c.name,d.report_period,d.form_code`,workspace);
 const asked=new Set((await h.all(env,"SELECT client_id,template_key FROM workflow_tasks WHERE workspace_id=? AND template_key LIKE 'rule:%'",workspace)).map(t=>t.client_id+'|'+t.template_key));
 return rules.map(rule=>({...rule,label:RULES[rule.rule].label,affected:rows.filter(r=>ruleAffects(rule,r)).map(({seal,...r})=>({...r,closed:seal==='sealed',requested:asked.has(r.client_id+'|'+taskKey(rule.id,r))}))}));
}
const taskKey=(id,r)=>'rule:'+id+':'+r.form_code+':'+r.report_period;
export async function activeRules(env,h){return h.all(env,'SELECT id,rule,first_period,last_period,withdrawn_at FROM fiscal_rule_versions ORDER BY created_at,id')}
export async function handleFiscalRules(req,env,u,h){
 const p=new URL(req.url).pathname;if(p!=='/api/fiscal-rules'&&p!=='/api/fiscal-rules/analysis')return null;
 h.accountant(u);
 if(p==='/api/fiscal-rules'){if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');return h.json({rules:await activeRules(env,h),impact:await ruleImpact(env,h,u.workspace_id)})}
 if(req.method!=='POST')throw h.err(405,'Metodă nepermisă.');
 const b=await readBoundedJSON(req,h.err,2048);h.ok(b?.confirm===true&&typeof b.id==='string','Confirmă cererile de analiză.');
 const rule=(await ruleImpact(env,h,u.workspace_id)).find(r=>r.id===b.id);if(!rule)throw h.err(404,'Regula nu este retrasă.');
 const todo=rule.affected.filter(r=>!r.requested),period=accountingDay().slice(0,7);
 for(let i=0;i<todo.length;i+=40)await env.DB.batch(todo.slice(i,i+40).map(r=>h.sql(env,"INSERT INTO workflow_tasks(id,workspace_id,client_id,period,title,note,template_key,created_by) SELECT ?,workspace_id,id,?,?,?,?,? FROM clients WHERE id=? AND workspace_id=? ON CONFLICT DO NOTHING",h.uuid(),period,'Analizează '+r.form_code+' · '+r.report_period+' după retragerea regulii',(r.closed?'Dosarul lunii este închis și își păstrează versiunea. ':'')+rule.reason.slice(0,300),taskKey(rule.id,r),u.id,r.client_id,u.workspace_id)));
 await h.audit(env,u,'fiscal_rule.analysis',rule.id,String(todo.length)).run();return h.json({created:todo.length},201);
}
export const platformRules=(env,h)=>h.all(env,'SELECT * FROM fiscal_rule_versions ORDER BY created_at DESC,id');
export async function changeFiscalRules(p,b,env,u,h){
 const text=(v,min,max)=>typeof v==='string'&&v.trim().length>=min&&v.trim().length<=max;
 if(p==='/api/platform/fiscal-rule'){
  let url;try{url=new URL(b.source_url)}catch{}
  h.ok(Object.hasOwn(RULES,b.rule)&&typeof b.id==='string'&&/^RO-[A-Z0-9-]{3,60}-v[1-9]\d?$/.test(b.id)&&text(b.act,3,160)&&text(b.article,1,160)&&url?.protocol==='https:'&&official.includes(url.hostname)
   &&validDueDate(b.published)&&validDueDate(b.effective)&&validPeriod(b.first_period)&&validPeriod(b.last_period)&&b.first_period>=b.effective.slice(0,7)&&b.last_period>=b.first_period&&b.first_period.slice(0,4)===b.last_period.slice(0,4)&&text(b.approver,3,100),
   'Completează actul, articolul, sursa oficială, publicarea, intrarea în vigoare, perioadele și aprobatorul. O versiune acoperă cel mult un an.');
  const r=await h.run(env,'INSERT INTO fiscal_rule_versions(id,rule,act,article,source_url,published,effective,first_period,last_period,approved_by) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING',b.id,b.rule,b.act.trim(),b.article.trim(),url.href,b.published,b.effective,b.first_period,b.last_period,b.approver.trim());
  if(!(r.meta?.changes??r.changes))throw h.err(409,'Versiunea există deja. Folosește un număr nou.');
  await h.audit(env,u,'fiscal_rule.registered',b.id).run();return h.json({ok:true},201);
 }
 if(p==='/api/platform/fiscal-rule-withdraw'){
  h.ok(typeof b.id==='string'&&text(b.reason,5,300),'Scrie motivul retragerii.');
  const r=await h.run(env,'UPDATE fiscal_rule_versions SET withdrawn_at=CURRENT_TIMESTAMP,withdrawn_by=?,reason=? WHERE id=? AND withdrawn_at IS NULL',u.id,b.reason.trim(),b.id);
  if(!(r.meta?.changes??r.changes))throw h.err(409,'Versiunea nu există sau a fost deja retrasă.');
  await h.audit(env,u,'fiscal_rule.withdrawn',b.id).run();return h.json({ok:true});
 }
 return null;
}
