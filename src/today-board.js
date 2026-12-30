import {accountingDay} from './workflow.js';
import {openNoticesSQL} from './anaf-notices.js';
const filters={
 all:'1',correction:"state='rejected'",waiting:"state='submitted' AND kind='filing'",
 late:"due<:today AND state NOT IN ('rejected','submitted')",today:"due=:today AND state NOT IN ('rejected','submitted')",
 review:"kind='task' AND state='submitted'",undated:"due IS NULL AND state<>'submitted'"
};
export const boardSize=16;
export async function todayBoard(env,u,h,url){
 const page=url.searchParams.get('page')??'0',filter=url.searchParams.get('filter')??'all';
 h.ok(/^(0|[1-9]\d{0,5})$/.test(page)&&Object.hasOwn(filters,filter),'Filtru sau pagină nevalidă.');
 const today=accountingDay();
 const sql=`WITH params(w,today) AS (VALUES (?,?)), items AS (
  SELECT t.id,t.workspace_id,t.client_id,'task' kind,t.title,t.period,t.due_date due,t.status state,a.assignee_user_id assigned,NULL observed
  FROM workflow_tasks t JOIN params p ON p.w=t.workspace_id
  LEFT JOIN task_responsibilities a ON a.task_id=t.id AND a.workspace_id=t.workspace_id AND a.client_id=t.client_id
  WHERE t.status IN ('open','submitted')
  UNION ALL
  SELECT id,workspace_id,client_id,'obligation',title,period,due_date,state,NULL,NULL
  FROM hub_obligations JOIN params ON w=workspace_id WHERE state='open'
  UNION ALL
  SELECT r.id,r.workspace_id,r.client_id,'filing',r.form_code||' · '||r.report_period||' · '||r.variant,r.work_month,
   CASE WHEN r.state='submitted' THEN NULL ELSE coalesce(f.internal_due,r.due_date) END,r.state,f.actor,h.created_at
  FROM declaration_work r JOIN params p ON p.w=r.workspace_id
  LEFT JOIN declaration_followup f ON f.revision=r.revision AND f.record_id=r.id
  LEFT JOIN declaration_history h ON h.id=r.revision AND h.record_id=r.id
  WHERE r.state IN ('planned','prepared','submitted','rejected')
  UNION ALL
  SELECT n.id,n.workspace_id,n.client_id,n.kind,n.title,n.period,n.due,n.state,NULL,n.observed FROM (${openNoticesSQL}) n JOIN params ON w=n.workspace_id
 ), ranked AS (
  SELECT i.*,c.name,c.cui,p.today,fr.primary_user_id primary_id,
   CASE WHEN i.state='rejected' THEN 0 WHEN i.due<p.today AND i.state<>'submitted' THEN 1
    WHEN i.due=p.today AND i.state<>'submitted' THEN 2 WHEN i.state='submitted' THEN 3
    WHEN i.due IS NULL THEN 4 ELSE 5 END priority
  FROM items i JOIN clients c ON c.id=i.client_id AND c.workspace_id=i.workspace_id JOIN params p ON p.w=i.workspace_id
  LEFT JOIN firm_responsibilities fr ON fr.client_id=i.client_id AND fr.workspace_id=i.workspace_id
 ), totals AS (
  SELECT json_object(${Object.entries(filters).map(([k,v])=>"'"+k+"',count(CASE WHEN "+v+" THEN 1 END)").join(',')}) counts FROM ranked
 ), page AS (
  SELECT *,row_number() OVER(ORDER BY priority,coalesce(due,observed),name COLLATE NOCASE,kind,id) pos
  FROM ranked WHERE ${filters[filter]} ORDER BY pos LIMIT ${boardSize} OFFSET ?
 )
 SELECT counts,i.id,i.client_id,i.kind,i.title,i.period,i.due,i.state,i.name,i.cui,i.priority,
  CASE WHEN e.substitute IS NOT NULL THEN 'cover' WHEN i.assigned IS NOT NULL THEN 'direct' WHEN i.primary_id IS NOT NULL THEN 'firm' END assignment,
  CASE WHEN u.id IS NOT NULL AND ((u.role='accountant' AND m.user_id IS NULL) OR (m.active=1 AND g.user_id IS NOT NULL)) THEN u.name END responsible
 FROM totals LEFT JOIN page i ON 1
 LEFT JOIN eligible_task_cover e ON i.kind='task' AND e.task_id=i.id AND e.client_id=i.client_id AND e.workspace_id=i.workspace_id AND i.today BETWEEN e.starts AND e.ends
 LEFT JOIN users u ON u.id=coalesce(i.assigned,i.primary_id,e.substitute) AND u.workspace_id=i.workspace_id
 LEFT JOIN team_members m ON m.user_id=u.id AND m.workspace_id=i.workspace_id
 LEFT JOIN team_grants g ON g.user_id=m.user_id AND g.workspace_id=i.workspace_id AND g.client_id=i.client_id
 ORDER BY i.pos`.replaceAll(':today','today');
 const data=await h.all(env,sql,u.workspace_id,today,Number(page)*boardSize);
 return h.json({today,page:Number(page),size:boardSize,filter,counts:JSON.parse(data[0].counts),rows:data.filter(x=>x.id).map(({counts,...row})=>row)});
}
