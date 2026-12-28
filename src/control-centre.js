import {validPeriod,accountingDay} from './workflow.js';
import {documentDataValid} from './document-integrity.js';

export const CONTROL_CENTRE_LIMIT=500;
export const CONTROL_DEADLINE_LIMIT=15;
const uuid=v=>typeof v==='string'&&v.length===36&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(v);
// SQL-only internal helper. A malformed explicit intake falls back only to
// a valid document source date; without either, the month is unknown (NULL).
export function controlDocumentPeriod(alias='d'){
 if(!/^[a-z][a-z0-9_]*$/i.test(alias))throw Error('Invalid internal SQL alias');
 const intake=alias+'.intake_period',source="json_extract("+alias+".data,'$.date')";
 return "CASE WHEN "+intake+" GLOB '20[0-9][0-9]-[0-9][0-9]' AND date("+intake+"||'-01','+0 days')="+intake+"||'-01' THEN "+intake+
 " WHEN "+documentDataValid(alias)+" THEN CASE WHEN json_type("+alias+".data,'$.date')='text' AND "+source+" GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date("+source+",'+0 days')="+source+" THEN substr("+source+",1,7) END END";
}
// Every count and deadline comes from one native SQLite read snapshot.
// No document/task preview limits, amounts, note text or credentials.
const SQL=`WITH cfg AS (SELECT ? AS workspace,? AS client,? AS period,? AS today,? AS week,? AS user_id),
selected AS (
 SELECT c.id,c.workspace_id,substr(c.name,1,160) name,substr(c.cui,1,20) cui FROM clients c,cfg
 WHERE c.workspace_id=cfg.workspace AND (cfg.client='' OR c.id=cfg.client) ORDER BY c.name COLLATE NOCASE,c.id LIMIT 501
), bounded AS (SELECT * FROM selected WHERE (SELECT count(*) FROM selected)<=500),
month_tasks AS (
 SELECT t.id,t.workspace_id,t.client_id,t.period,t.status,t.kind FROM workflow_tasks t JOIN bounded c ON t.client_id=c.id AND t.workspace_id=c.workspace_id
 WHERE t.period=(SELECT period FROM cfg) AND t.status IN ('open','submitted','done')
), task_counts AS (
 SELECT client_id,count(*) tasks_total,sum(status='done') tasks_done,sum(status IN ('open','submitted')) tasks_open FROM month_tasks GROUP BY client_id
), doc_months AS (
 SELECT d.id,d.workspace_id,d.client_id,d.kind,d.status,d.source,d.anaf_id,${documentDataValid('d')} AS valid_data,${controlDocumentPeriod('d')} AS month
 FROM documents d JOIN bounded c ON d.client_id=c.id AND d.workspace_id=c.workspace_id
), doc_counts AS (
 SELECT client_id,sum(month=(SELECT period FROM cfg)) docs_total,
 sum(month=(SELECT period FROM cfg) AND status='review' AND valid_data=1) docs_review,
 sum(month=(SELECT period FROM cfg) AND status<>'rejected' AND valid_data=0) docs_invalid,
 sum(month=(SELECT period FROM cfg) AND status='rejected') docs_rejected,
 sum(month=(SELECT period FROM cfg) AND status IN ('approved','exported') AND valid_data=1) docs_verified,
 sum(month IS NULL) unassigned_docs,
 sum(month=(SELECT period FROM cfg) AND source='anaf' AND kind='invoice' AND anaf_id IS NOT NULL AND length(anaf_id)>0) anaf_docs,
 sum(month=(SELECT period FROM cfg) AND kind='z') z_docs,
 sum(month=(SELECT period FROM cfg) AND kind='z' AND (status NOT IN ('approved','exported') OR valid_data=0)) z_review,
 sum(month=(SELECT period FROM cfg) AND kind='bank') bank_docs,
 sum(month=(SELECT period FROM cfg) AND kind='bank' AND (status NOT IN ('approved','exported') OR valid_data=0)) bank_review
 FROM doc_months GROUP BY client_id
), request_links AS (
 SELECT t.id,count(d.id) evidence_count,sum(CASE WHEN d.id IS NOT NULL AND (d.status='rejected' OR d.valid_data=0) THEN 1 ELSE 0 END) problem_count
 FROM month_tasks t LEFT JOIN workflow_task_documents td ON td.task_id=t.id
 LEFT JOIN doc_months d ON d.id=td.document_id AND d.workspace_id=t.workspace_id AND d.client_id=t.client_id AND d.kind=t.kind AND d.month=t.period
 WHERE t.kind IS NOT NULL AND t.status IN ('open','submitted') GROUP BY t.id
), request_counts AS (
 SELECT t.client_id,sum(r.evidence_count=0 OR r.problem_count>0) requests_waiting,
 sum(r.evidence_count>0 AND r.problem_count=0) requests_received FROM request_links r JOIN month_tasks t ON t.id=r.id GROUP BY t.client_id
), declaration_rows AS (
 SELECT r.id,r.workspace_id,r.client_id,r.form_code,r.variant,r.state,
 CASE WHEN original.id IS NOT NULL THEN 1 ELSE 0 END original_ok,
 CASE WHEN receipt.id IS NOT NULL AND receipt.id<>original.id THEN 1 ELSE 0 END receipt_ok
 FROM declaration_work r JOIN bounded c ON r.client_id=c.id AND r.workspace_id=c.workspace_id
 LEFT JOIN documents original ON original.id=r.declaration_doc AND original.workspace_id=r.workspace_id AND original.client_id=r.client_id AND original.kind='other' AND original.status<>'rejected' AND ${documentDataValid('original')}=1
 LEFT JOIN documents receipt ON receipt.id=r.receipt_doc AND receipt.workspace_id=r.workspace_id AND receipt.client_id=r.client_id AND receipt.kind='other' AND receipt.status<>'rejected' AND ${documentDataValid('receipt')}=1
 WHERE r.work_month=(SELECT period FROM cfg)
), decl_classes AS (
 SELECT *,CASE WHEN state='not_required' THEN 'not_required'
 WHEN state='rejected' OR (state IN ('prepared','submitted','accepted') AND original_ok=0) OR (state='accepted' AND receipt_ok=0) THEN 'problem'
 WHEN state='accepted' THEN 'confirmed' WHEN state='submitted' THEN 'receipt'
 WHEN state IN ('planned','prepared') THEN 'open' ELSE 'problem' END bucket FROM declaration_rows
), decl_counts AS (
 SELECT client_id,count(*) decl_total,sum(bucket='open') decl_open,sum(bucket='receipt') decl_receipt,sum(bucket='problem') decl_problem,
 sum(bucket='confirmed') decl_confirmed,sum(bucket='not_required') decl_not_required,sum(form_code='D112') d112_records FROM decl_classes GROUP BY client_id
), profile_rows AS (
 SELECT p.client_id,p.form_code,p.applicability,
 EXISTS(SELECT 1 FROM declaration_rows r WHERE r.workspace_id=p.workspace_id AND r.client_id=p.client_id AND r.form_code=p.form_code AND r.variant=p.variant) with_record,
 EXISTS(SELECT 1 FROM declaration_profile_generated g JOIN declaration_rows r ON r.id=g.record_id AND r.workspace_id=p.workspace_id AND r.client_id=p.client_id AND r.form_code=p.form_code AND r.variant=p.variant WHERE g.profile_id=p.id AND g.profile_revision<>p.revision) stale,
 EXISTS(SELECT 1 FROM declaration_rows r WHERE r.workspace_id=p.workspace_id AND r.client_id=p.client_id AND r.form_code=p.form_code AND r.variant=p.variant AND ((p.applicability='required' AND r.state='not_required') OR (p.applicability='not_required' AND r.state<>'not_required'))) disagree
 FROM declaration_profiles p JOIN bounded c ON p.client_id=c.id AND p.workspace_id=c.workspace_id WHERE p.archived_at IS NULL
), profile_counts AS (
 SELECT client_id,count(*) profiles_total,sum(applicability='required') profiles_required,sum(applicability='undetermined') profiles_unknown,sum(applicability='not_required') profiles_not_required,
 sum(with_record) profiles_with_record,sum(stale) profiles_stale,sum(disagree) profiles_disagree,sum(applicability='required' AND with_record=0) profile_missing,sum(form_code='D112') d112_profiles FROM profile_rows GROUP BY client_id
), due_candidates AS (
 SELECT t.id,t.client_id,c.name client_name,'task' source,substr(t.title,1,160) title,t.period,t.due_date,t.status state
 FROM workflow_tasks t JOIN bounded c ON t.client_id=c.id AND t.workspace_id=c.workspace_id WHERE t.status IN ('open','submitted') AND (t.due_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(t.due_date,'+0 days')=t.due_date)
 UNION ALL SELECT r.id,r.client_id,c.name,'declaration',substr(r.form_code||' · '||r.title,1,160),r.work_month,r.due_date,r.state
 FROM declaration_work r JOIN bounded c ON r.client_id=c.id AND r.workspace_id=c.workspace_id WHERE r.state IN ('planned','prepared') AND (r.due_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(r.due_date,'+0 days')=r.due_date)
 UNION ALL SELECT o.id,o.client_id,c.name,'obligation',substr(o.title,1,160),o.period,o.due_date,o.state
 FROM hub_obligations o JOIN bounded c ON o.client_id=c.id AND o.workspace_id=c.workspace_id WHERE o.state='open' AND (o.due_date GLOB '20[0-9][0-9]-[0-9][0-9]-[0-9][0-9]' AND date(o.due_date,'+0 days')=o.due_date)
), due_rows AS (
 SELECT d.*,CASE WHEN d.due_date<cfg.today THEN 'overdue' WHEN d.due_date=cfg.today THEN 'today' ELSE 'week' END bucket FROM due_candidates d,cfg WHERE d.due_date<=cfg.week
), deadline_counts AS (
 SELECT client_id,sum(bucket='overdue') deadline_overdue,sum(bucket='today') deadline_today,sum(bucket='week') deadline_week FROM due_rows GROUP BY client_id
), deadline_page AS (
 SELECT * FROM due_rows ORDER BY due_date,client_name COLLATE NOCASE,client_id,source,id LIMIT 15
), message_counts AS (
 SELECT c.id client_id,count(m.seq) unread_messages FROM bounded c JOIN client_messages m ON m.workspace_id=c.workspace_id AND m.client_id=c.id AND m.author_role='client'
 LEFT JOIN client_message_reads r ON r.workspace_id=c.workspace_id AND r.client_id=c.id AND r.user_id=(SELECT user_id FROM cfg)
 WHERE m.seq>coalesce(r.last_seen_seq,0) GROUP BY c.id
), rows AS (
 SELECT c.id,c.name,c.cui,CASE WHEN p.status IN ('draft','submitted') THEN p.status ELSE 'missing' END packet_status,
 ic.state anaf_check_state,ic.checked_at anaf_checked_at,coalesce(t.tasks_total,0) AS tasks_total,coalesce(t.tasks_done,0) AS tasks_done,coalesce(t.tasks_open,0) AS tasks_open,coalesce(req.requests_waiting,0) AS requests_waiting,coalesce(req.requests_received,0) AS requests_received,coalesce(d.docs_total,0) AS docs_total,coalesce(d.docs_review,0) AS docs_review,coalesce(d.docs_invalid,0) AS docs_invalid,coalesce(d.docs_rejected,0) AS docs_rejected,coalesce(d.docs_verified,0) AS docs_verified,coalesce(d.unassigned_docs,0) AS unassigned_docs,coalesce(d.anaf_docs,0) AS anaf_docs,coalesce(d.z_docs,0) AS z_docs,coalesce(d.z_review,0) AS z_review,coalesce(d.bank_docs,0) AS bank_docs,coalesce(d.bank_review,0) AS bank_review,coalesce(r.decl_total,0) AS decl_total,coalesce(r.decl_open,0) AS decl_open,coalesce(r.decl_receipt,0) AS decl_receipt,coalesce(r.decl_problem,0) AS decl_problem,coalesce(r.decl_confirmed,0) AS decl_confirmed,coalesce(r.decl_not_required,0) AS decl_not_required,coalesce(r.d112_records,0) AS d112_records,coalesce(pr.profiles_total,0) AS profiles_total,coalesce(pr.profiles_required,0) AS profiles_required,coalesce(pr.profiles_unknown,0) AS profiles_unknown,coalesce(pr.profiles_not_required,0) AS profiles_not_required,coalesce(pr.profiles_with_record,0) AS profiles_with_record,coalesce(pr.profiles_stale,0) AS profiles_stale,coalesce(pr.profiles_disagree,0) AS profiles_disagree,coalesce(pr.profile_missing,0) AS profile_missing,coalesce(pr.d112_profiles,0) AS d112_profiles,coalesce(dl.deadline_overdue,0) AS deadline_overdue,coalesce(dl.deadline_today,0) AS deadline_today,coalesce(dl.deadline_week,0) AS deadline_week,coalesce(m.unread_messages,0) AS unread_messages
 FROM bounded c LEFT JOIN monthly_packets p ON p.workspace_id=c.workspace_id AND p.client_id=c.id AND p.period=(SELECT period FROM cfg)
 LEFT JOIN integration_checks ic ON ic.workspace_id=c.workspace_id AND ic.client_id=c.id AND ic.provider='anaf'
 LEFT JOIN task_counts t ON t.client_id=c.id LEFT JOIN request_counts req ON req.client_id=c.id LEFT JOIN doc_counts d ON d.client_id=c.id
 LEFT JOIN decl_counts r ON r.client_id=c.id LEFT JOIN profile_counts pr ON pr.client_id=c.id LEFT JOIN deadline_counts dl ON dl.client_id=c.id LEFT JOIN message_counts m ON m.client_id=c.id
 ORDER BY c.name COLLATE NOCASE,c.id
)
SELECT (SELECT count(*) FROM selected) scoped,
 (SELECT json_group_array(json_object('id',id,'name',name,'cui',cui,'packet_status',packet_status,'anaf_check_state',anaf_check_state,'anaf_checked_at',anaf_checked_at,'tasks_total',tasks_total,'tasks_done',tasks_done,'tasks_open',tasks_open,'requests_waiting',requests_waiting,'requests_received',requests_received,'docs_total',docs_total,'docs_review',docs_review,'docs_invalid',docs_invalid,'docs_rejected',docs_rejected,'docs_verified',docs_verified,'unassigned_docs',unassigned_docs,'anaf_docs',anaf_docs,'z_docs',z_docs,'z_review',z_review,'bank_docs',bank_docs,'bank_review',bank_review,'decl_total',decl_total,'decl_open',decl_open,'decl_receipt',decl_receipt,'decl_problem',decl_problem,'decl_confirmed',decl_confirmed,'decl_not_required',decl_not_required,'d112_records',d112_records,'profiles_total',profiles_total,'profiles_required',profiles_required,'profiles_unknown',profiles_unknown,'profiles_not_required',profiles_not_required,'profiles_with_record',profiles_with_record,'profiles_stale',profiles_stale,'profiles_disagree',profiles_disagree,'profile_missing',profile_missing,'d112_profiles',d112_profiles,'deadline_overdue',deadline_overdue,'deadline_today',deadline_today,'deadline_week',deadline_week,'unread_messages',unread_messages)) FROM rows) rows_json,
 (SELECT count(*) FROM due_rows WHERE bucket='overdue') overdue,
 (SELECT count(*) FROM due_rows WHERE bucket='today') today_count,
 (SELECT count(*) FROM due_rows WHERE bucket='week') week_count,
 (SELECT count(*) FROM due_rows) matched,
 (SELECT json_group_array(json_object('id',id,'client_id',client_id,'client_name',client_name,'source',source,'title',title,'period',CASE WHEN (period GLOB '20[0-9][0-9]-[0-9][0-9]' AND date(period||'-01','+0 days')=period||'-01') THEN period END,'due_date',due_date,'state',state)) FROM deadline_page) deadlines_json`;
export async function handleControlCentre(req,env,u,h){
 const url=new URL(req.url);if(url.pathname!=='/api/control-centre')return null;
 if(!u)throw h.err(401,'Autentificare necesară.');h.accountant(u);
 if(req.method!=='GET')throw h.err(405,'Metodă nepermisă.');
 const q=url.searchParams,period=q.get('period'),client=q.get('client')??'';
 h.ok([...q.keys()].every(k=>['period','client'].includes(k)&&q.getAll(k).length===1)&&validPeriod(period)&&(!q.has('client')||uuid(client)),'Alege o lună de lucru și, opțional, firma.');
 const today=accountingDay(),week=new Date(Date.parse(today+'T00:00:00Z')+7*86400000).toISOString().slice(0,10),limit=CONTROL_CENTRE_LIMIT;
 const result=await h.first(env,SQL,u.workspace_id,client,period,today,week,u.id);
 if(client&&result.scoped===0)throw h.err(404,'Firmă inexistentă.');
 if(result.scoped>limit)return h.json({period,today,week,over_limit:true,limit,rows:[],deadline_summary:null,deadlines:[]});
 return h.json({period,today,week,over_limit:false,limit,rows:JSON.parse(result.rows_json),deadline_summary:{overdue:result.overdue,today:result.today_count,week:result.week_count,matched:result.matched},deadlines:JSON.parse(result.deadlines_json)});
}
