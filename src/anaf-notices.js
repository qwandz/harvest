// Latest revision of each SPV notice that is still open, for the daily list and the alerts.
// Without a verified deadline the due date stays empty, so the notice waits under "Fără termen".
export const openNoticesSQL=`SELECT e.id,e.workspace_id,e.client_id,'notice' kind,'Notificare ANAF · '||e.reference title,substr(e.observed_date,1,7) period,
 json_extract(e.data_json,'$.tracking.deadline') due,CASE WHEN json_extract(e.data_json,'$.tracking.response') IS NULL THEN 'open' ELSE 'answered' END state,e.observed_date observed
 FROM fiscal_account_evidence e WHERE e.mode='notice' AND json_extract(e.data_json,'$.outcome')<>'closed'
 AND NOT EXISTS(SELECT 1 FROM fiscal_account_evidence n WHERE n.id=e.id AND n.revision>e.revision)`;
